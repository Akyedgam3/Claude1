import { expect, it } from 'vitest';
import { Ledger, chartFor, defaultTaxes, healthCheck, startCurrencies, topupInvoices, topupItems, topupSummary, trialBalance } from '../src/core';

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
