import { expect, it } from 'vitest';
import { Ledger, accountBalance, chartFor, defaultTaxes, healthCheck, invoiceProfit, startCurrencies, topupAccountId, topupInvoices, topupItems, topupSummary, trialBalance } from '../src/core';

// صاحب المشروع: «للشحن بدي قسم خاص: رصيد وبطاقات ألعاب وتطبيقات وتحويل عملة رقمية»
it('mobile demo has topup items and sales that read as topups', () => {
  for (const base of ['SYP', 'USD', 'TRY']) {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'موبايلات', activity: 'mobile', baseCurrency: base, fiscalYearStart: '01-01' }, startCurrencies(base), chartFor('mobile', base), defaultTaxes(base));
    l.loadDemoData();
    const tb = trialBalance(l.state);
    expect(tb.totalDebit).toBe(tb.totalCredit);
    expect(healthCheck(l.state).issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(topupItems(l.state).length).toBe(8);
    expect(topupItems(l.state, 'game').length).toBe(3);
    const all = topupInvoices(l.state);
    expect(all.length).toBe(7);
    expect(all.every((i) => i.notes === 'شحن' && i.lines[0]!.note)).toBe(true);
    // الرصيد الباقي = المشترى - المباع
    expect(l.state.stock['t-syr']!.totalQty).toBe(60000 - 15000);
    const today = all[0]!.date;
    const sum = topupSummary(l.state, today);
    expect(sum.count).toBe(4);
    expect(sum.profit).toBeGreaterThan(0);
  }
});

it('a topup sale through postInvoice shows in the list and void removes it', () => {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'رصيد', activity: 'mobile', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, startCurrencies('SYP'), chartFor('mobile', 'SYP'), defaultTaxes('SYP'));
  l.saveItem({ id: 'b', code: 'B', name: 'رصيد سيريتل', kind: 'stock', unit: 'ليرة رصيد', price: 105, priceCurrency: 'SYP', topup: 'balance' });
  l.saveItem({ id: 'x', code: 'X', name: 'شاحن', kind: 'stock', unit: 'قطعة', price: 5000, priceCurrency: 'SYP' });
  const d = '2026-12-01';
  l.postInvoice({ kind: 'purchase', date: d, lines: [{ itemId: 'b', qty: 1000, price: 97 }, { itemId: 'x', qty: 2, price: 3000 }] });
  const t = l.postInvoice({ kind: 'sale', date: d, notes: 'شحن', lines: [{ itemId: 'b', qty: 500, price: 105, note: 'رقم الخط: 0933' }] });
  l.postInvoice({ kind: 'sale', date: d, lines: [{ itemId: 'x', qty: 1, price: 5000 }] });
  expect(topupInvoices(l.state).map((i) => i.id)).toEqual([t.id]);
  expect(topupSummary(l.state, d)).toMatchObject({ count: 1, revenue: 52500, profit: 4000 });
  l.voidInvoice(t.id, d);
  expect(topupInvoices(l.state)).toEqual([]);
});

// زبون «جيجا تك»: «بدي ابيع 100 سوري متل سند، بضيف الراسمال يدوي وسعر البيع يدوي»
it('free topup: manual capital from the topup balance account, profit and void', () => {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'رصيد', activity: 'mobile', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, startCurrencies('SYP'), chartFor('mobile', 'SYP'), defaultTaxes('SYP'));
  const d = '2026-12-01';
  // شراء رصيد بالمبلغ: من الصندوق لـ«رصيد الشحن»
  l.postVoucher({ kind: 'payment', date: d, amount: 100000, accountId: 'topup', memo: 'شراء رصيد' });
  const acc = topupAccountId(l.state)!;
  expect(acc).toBeTruthy();
  expect(accountBalance(l.state, acc).balance).toBe(100000);
  const inv = l.postInvoice({ kind: 'sale', date: d, notes: 'شحن', lines: [{ itemId: null, description: 'شحن رصيد', qty: 1, price: 11000, outCost: 10000, outFrom: 'topup', note: 'رقم الخط: 0944' }] });
  expect(inv.lines[0]!.cost).toBe(10000);
  expect(accountBalance(l.state, acc).balance).toBe(90000);
  expect(topupInvoices(l.state).map((i) => i.id)).toEqual([inv.id]);
  expect(topupSummary(l.state, d)).toMatchObject({ count: 1, revenue: 11000, profit: 1000 });
  const tb = trialBalance(l.state);
  expect(tb.totalDebit).toBe(tb.totalCredit);
  expect(healthCheck(l.state).issues.filter((i) => i.level === 'error')).toEqual([]);
  // ما بيقبل رأس مال طالع من حساب غير صندوق أو رصيد الشحن
  expect(() => l.postInvoice({ kind: 'sale', date: d, lines: [{ itemId: null, description: 'x', qty: 1, price: 100, outCost: 50, outFrom: '1103' }] })).toThrow();
  l.voidInvoice(inv.id, d);
  expect(accountBalance(l.state, acc).balance).toBe(100000);
  expect(topupInvoices(l.state)).toEqual([]);
});

// «قطعة الصيانة اللي عم اشتريها ما بدي ضيفها كمادة: بضيف رسمالها وأجور التركيب وتدخل عالصندوق»
it('repair with an outside part: price into the box, capital out of it, profit = difference', () => {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'صيانة', activity: 'mobile', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, startCurrencies('SYP'), chartFor('mobile', 'SYP'), defaultTaxes('SYP'));
  const d = '2026-12-01';
  l.saveParty({ id: 'p', kind: 'customer', name: 'زبون' });
  l.saveVehicle({ id: 'v', kind: 'device', partyId: 'p', make: 'سامسونج', model: 'A52', plate: '' } as never);
  const r = l.saveRepair({ id: 'r', vehicleId: 'v', partyId: 'p', date: d, status: 'done', complaint: 'شاشة', currency: 'SYP', parts: [], labor: [{ description: 'قطعة: شاشة', amount: 30000, cost: 20000 }, { description: 'تركيب', amount: 5000 }] } as never);
  const before = accountBalance(l.state, '1101').balance;
  const inv = l.invoiceRepair((r as { id: string }).id, { date: d, paid: 35000, cashAccountId: '1101' });
  expect(accountBalance(l.state, '1101').balance - before).toBe(35000 - 20000);
  expect(invoiceProfit(l.state, inv).profit).toBe(15000);
  const tb = trialBalance(l.state);
  expect(tb.totalDebit).toBe(tb.totalCredit);
  expect(healthCheck(l.state).issues.filter((i) => i.level === 'error')).toEqual([]);
});
