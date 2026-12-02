import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, incomeStatement, invoicePartyBalance, invoiceProfit, partyBalance, trialBalance, accountBalance, type Item } from '../src/core';
import { costPlan } from '../src/core/recost';

function shop() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'ماركت', activity: 'supermarket', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('supermarket'), defaultTaxes());
  l.saveParty({ id: 'sup', kind: 'supplier', name: 'المورد' });
  l.saveParty({ id: 'cus', kind: 'customer', name: 'أبو خالد' });
  const item: Item = { id: 'rice', code: '0001', name: 'رز', kind: 'stock', unit: 'كيس', price: 15_000, priceCurrency: 'SYP' };
  l.saveItem(item);
  l.postInvoice({ kind: 'purchase', date: '2026-03-01', partyId: 'sup', lines: [{ itemId: 'rice', qty: 10, price: 10_000 }], paid: 100_000 });
  return l;
}

describe('profits of credit invoices', () => {
  it('a credit sale counts in the profit exactly like a cash sale', () => {
    const l = shop();
    l.postInvoice({ kind: 'sale', date: '2026-03-02', lines: [{ itemId: 'rice', qty: 2, price: 15_000 }] });
    const credit = l.postInvoice({ kind: 'sale', date: '2026-03-02', partyId: 'cus', lines: [{ itemId: 'rice', qty: 2, price: 15_000 }], paid: 0 });
    expect(incomeStatement(l.state, { from: '2026-03-02', to: '2026-03-02' }).netProfit).toBe(20_000);
    expect(invoiceProfit(l.state, credit)).toEqual({ revenue: 30_000, cost: 20_000, profit: 10_000 });
  });
});

describe('delete an invoice made by mistake', () => {
  it('reverses it on its own date, returns the stock and hides it', () => {
    const l = shop();
    const inv = l.postInvoice({ kind: 'sale', date: '2026-03-02', partyId: 'cus', lines: [{ itemId: 'rice', qty: 3, price: 15_000 }], paid: 0 });
    l.deleteInvoice(inv.id, '2026-03-20');
    const after = l.state.invoices.find((i) => i.id === inv.id)!;
    expect(after.deleted).toBe(true);
    expect(after.voidEntryId).toBeTruthy();
    expect(l.state.entries.find((e) => e.id === after.voidEntryId)!.date).toBe('2026-03-02');
    expect(l.state.stock['rice']!.totalQty).toBe(10);
    expect(partyBalance(l.state, 'cus').base).toBe(0);
    expect(incomeStatement(l.state, { from: '2026-03-02', to: '2026-03-02' }).netProfit).toBe(0);
    expect(() => l.deleteInvoice(inv.id, '2026-03-20')).toThrow();
  });

  it('uses today when the invoice date is in a locked period', () => {
    const l = shop();
    const inv = l.postInvoice({ kind: 'sale', date: '2026-03-02', lines: [{ itemId: 'rice', qty: 1, price: 15_000 }] });
    l.lockPeriod('2026-03-10');
    l.deleteInvoice(inv.id, '2026-03-20');
    const voidEntry = l.state.entries.find((e) => e.id === l.state.invoices.find((i) => i.id === inv.id)!.voidEntryId)!;
    expect(voidEntry.date).toBe('2026-03-20');
  });
});

describe('delete an item', () => {
  it('deletes even with stock (stock stays in the books), hides it and frees its code', () => {
    const l = shop();
    const qty = l.state.stock['rice']!.totalQty;
    l.deleteItem('rice');
    expect(l.state.items['rice']!.archived).toBe(true);
    expect(l.state.stock['rice']!.totalQty).toBe(qty);
    l.saveItem({ id: 'oops', code: '0002', name: 'غلط', kind: 'stock', unit: 'قطعة', price: 1, priceCurrency: 'SYP', barcode: '123' });
    l.deleteItem('oops');
    expect(l.state.items['oops']!.archived).toBe(true);
    // الرمز والباركود صاروا متاحين لمادة جديدة
    l.saveItem({ id: 'new', code: '0002', name: 'صح', kind: 'stock', unit: 'قطعة', price: 1, priceCurrency: 'SYP', barcode: '123' });
    expect(l.state.items['new']!.code).toBe('0002');
  });

  it('refuses an item used in a recipe', () => {
    const l = shop();
    l.saveItem({ id: 'salt', code: '0003', name: 'ملح', kind: 'stock', unit: 'كيلو', price: 1, priceCurrency: 'SYP' });
    l.saveItem({ id: 'meal', code: '0004', name: 'وجبة', kind: 'composite', unit: 'صحن', price: 1, priceCurrency: 'SYP', recipe: [{ itemId: 'salt', qty: 0.01 }] });
    expect(() => l.deleteItem('salt')).toThrow(/وصفة/);
  });
});

describe('previous balance on the invoice', () => {
  it('shows what the customer owed before the invoice and after it', () => {
    const l = shop();
    l.postInvoice({ kind: 'sale', date: '2026-03-02', partyId: 'cus', lines: [{ itemId: 'rice', qty: 2, price: 15_000 }], paid: 0 });
    const second = l.postInvoice({ kind: 'sale', date: '2026-03-03', partyId: 'cus', lines: [{ itemId: 'rice', qty: 1, price: 15_000 }], paid: 10_000 });
    expect(invoicePartyBalance(l.state, second)).toEqual({ previous: 30_000, after: 35_000, extraPaid: 0, others: [] });
    // دفعة بعدين ما بتغيّر شي عالفاتورة القديمة
    l.postVoucher({ kind: 'receipt', date: '2026-03-04', partyId: 'cus', amount: 25_000, memo: 'دفعة' });
    expect(invoicePartyBalance(l.state, second)).toEqual({ previous: 30_000, after: 35_000, extraPaid: 0, others: [] });
  });
});

describe('edit the price of a purchase whose goods moved or sold', () => {
  it('reprices without moving stock: the remaining stock takes the difference, the sold part goes to cost of sales', () => {
    const l = shop(); // 10 رز بسعر 10,000 مدفوعة
    l.saveWarehouse({ id: 'b', name: 'مستودع 2' });
    l.saveParty({ id: 'sup2', kind: 'supplier', name: 'مورد' });
    const p = l.postInvoice({ kind: 'purchase', date: '2026-03-01', partyId: 'sup2', lines: [{ itemId: 'rice', qty: 10, price: 12_000 }] });
    l.transferStock({ date: '2026-03-02', from: 'main', to: 'b', lines: [{ itemId: 'rice', qty: 15 }] });
    l.postInvoice({ kind: 'sale', date: '2026-03-03', warehouseId: 'b', lines: [{ itemId: 'rice', qty: 12, price: 15_000 }] });
    const valueBefore = l.state.stock['rice']!.value;
    const re = l.replaceInvoice(p.id, { kind: 'purchase', date: '2026-03-01', partyId: 'sup2', lines: [{ itemId: 'rice', qty: 10, price: 11_000 }] });
    expect(re.total).toBe(110_000);
    expect(re.number).toBe(p.number);
    expect(l.state.invoices.find((i) => i.id === p.id)!.voidEntryId).toBeTruthy();
    expect(l.state.stock['rice']!.qty).toEqual({ main: 5, b: 3 });
    // السعر نزل: قيمة الباقي بالمخزون نزلت، وتكلفة اللي انباع انحسبت من جديد بالوسطي المرجّح (تصحيح تلقائي)
    expect(l.state.stock['rice']!.value).toBeLessThan(valueBefore);
    expect(costPlan(l.state).lines).toHaveLength(0);
    expect(accountBalance(l.state, '1104').balance).toBe(Object.values(l.state.stock).reduce((x, y) => x + y.value, 0));
    expect(partyBalance(l.state, 'sup2').base).toBe(-110_000);
    const tb = trialBalance(l.state);
    expect(tb.totalDebit).toBe(tb.totalCredit);
    expect(accountBalance(l.state, '1104').balance).toBe(l.state.stock['rice']!.value);
  });

  it('serial items moved to another warehouse can be repriced', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'موبايلات', activity: 'mobile', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('mobile'), defaultTaxes());
    l.saveWarehouse({ id: 'b', name: 'مستودع 2' });
    l.saveItem({ id: 'ph', code: 'P', name: 'موبايل', kind: 'stock', unit: 'قطعة', price: 1, priceCurrency: 'SYP', trackSerial: true });
    const p = l.postInvoice({ kind: 'purchase', date: '2026-03-01', lines: [{ itemId: 'ph', qty: 2, price: 50_000, serials: ['A1', 'A2'] }] });
    l.transferStock({ date: '2026-03-02', from: 'main', to: 'b', lines: [{ itemId: 'ph', qty: 1, serials: ['A1'] }] });
    l.replaceInvoice(p.id, { kind: 'purchase', date: '2026-03-01', lines: [{ itemId: 'ph', qty: 2, price: 45_000, serials: ['A2', 'A1'] }] });
    expect(l.state.stock['ph']!.serials).toEqual({ A1: 'b', A2: 'main' });
    expect(l.state.stock['ph']!.value).toBe(90_000);
  });
});

describe('overpaying an invoice', () => {
  it('the invoice "remaining" counts the extra payment posted with it', () => {
    const l = shop();
    // دين قديم للمورد 50,000 (فاتورة بدون دفع)
    l.postInvoice({ kind: 'purchase', date: '2026-03-02', partyId: 'sup', lines: [{ itemId: 'rice', qty: 5, price: 10_000 }], paid: 0 });
    const inv = l.postInvoice({ kind: 'purchase', date: '2026-03-03', partyId: 'sup', lines: [{ itemId: 'rice', qty: 1, price: 10_000 }], paid: 10_000 });
    l.postVoucher({ kind: 'payment', date: '2026-03-03', amount: 20_000, partyId: 'sup', memo: `دفعة على الحساب مع فاتورة شراء رقم ${inv.number}` });
    const b = invoicePartyBalance(l.state, inv)!;
    expect(-b.previous).toBe(50_000);
    expect(-b.after).toBe(30_000);
    expect(b.extraPaid).toBe(20_000); // دفع 30,000 مع فاتورة 10,000: المدفوع اللي بيبين عالفاتورة 30,000
    expect(-partyBalance(l.state, 'sup').base).toBe(30_000);
  });
});

describe('item options on invoice lines (colour, size, weight)', () => {
  it('a line takes the item card options unless the sale sets its own, and empty values are dropped', async () => {
    const { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, attributesText } = await import('../src/core');
    const l = new Ledger(() => {});
    l.createCompany({ name: 'سوبرماركت', activity: 'supermarket', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('supermarket'), defaultTaxes());
    l.saveItem({ id: 'j', code: 'J', name: 'عصير', kind: 'service', unit: 'قطعة', price: 1000, priceCurrency: 'SYP', attributes: { الحجم: 'وسط', النكهة: 'فريز' } });
    const a = l.postInvoice({ kind: 'sale', date: '2026-11-13', currency: 'SYP', lines: [{ itemId: 'j', qty: 1, price: 1000 }], paid: 1000 });
    expect(a.lines[0]!.attributes).toEqual({ الحجم: 'وسط', النكهة: 'فريز' });
    const b = l.postInvoice({ kind: 'sale', date: '2026-11-13', currency: 'SYP', lines: [{ itemId: 'j', qty: 2, price: 1500, attributes: { الحجم: 'كبير', النكهة: '', اللون: ' أحمر ' } }], paid: 3000 });
    expect(b.lines[0]!.attributes).toEqual({ الحجم: 'كبير', اللون: 'أحمر' });
    expect(attributesText(b.lines[0]!.attributes)).toBe('الحجم: كبير · اللون: أحمر');
  });
});

// زبون: فاتورة شراء سكر انباع جزء منها، وبدو يصلّح الكمية («الكمية المتوفرة 20 كيلو فقط»)
describe('edit the quantity of a purchase that was partly sold', () => {
  it('allows any quantity that keeps the stock from going negative', () => {
    const l = shop();
    l.saveItem({ id: 'sugar', code: '0002', name: 'سكر', kind: 'stock', unit: 'كيلو', price: 200, priceCurrency: 'SYP' });
    const p = l.postInvoice({ kind: 'purchase', date: '2026-03-01', partyId: 'sup', lines: [{ itemId: 'sugar', qty: 100, price: 100 }, { itemId: 'rice', qty: 2, price: 10_000 }], paid: 0 });
    l.postInvoice({ kind: 'sale', date: '2026-03-02', lines: [{ itemId: 'sugar', qty: 80, price: 200 }] });
    expect(l.state.stock['sugar']!.totalQty).toBe(20);
    // تنقيص (كان 100 والصح 90): بيمشي
    const re = l.replaceInvoice(p.id, { kind: 'purchase', date: '2026-03-01', partyId: 'sup', lines: [{ itemId: 'sugar', qty: 90, price: 100 }, { itemId: 'rice', qty: 2, price: 10_000 }], paid: 0 });
    expect(re.number).toBe(p.number);
    expect(l.state.stock['sugar']!.totalQty).toBe(10);
    expect(l.state.info!.allowNegativeStock).toBeUndefined();
    // زيادة: بيمشي
    const re2 = l.replaceInvoice(re.id, { kind: 'purchase', date: '2026-03-01', partyId: 'sup', lines: [{ itemId: 'sugar', qty: 120, price: 100 }, { itemId: 'rice', qty: 2, price: 10_000 }], paid: 0 });
    expect(l.state.stock['sugar']!.totalQty).toBe(40);
    // تحت المباع: بينرفض وما بيتغيّر شي
    expect(() => l.replaceInvoice(re2.id, { kind: 'purchase', date: '2026-03-01', partyId: 'sup', lines: [{ itemId: 'sugar', qty: 50, price: 100 }, { itemId: 'rice', qty: 2, price: 10_000 }], paid: 0 })).toThrow(/أكتر من الكمية الجديدة/);
    expect(l.state.stock['sugar']!.totalQty).toBe(40);
    expect(l.state.info!.allowNegativeStock).toBeUndefined();
  });
  it('works when the goods went into production', () => {
    const l = shop();
    l.saveItem({ id: 'sugar', code: '0002', name: 'سكر', kind: 'stock', unit: 'كيلو', price: 200, priceCurrency: 'SYP' });
    l.saveItem({ id: 'jelly', code: '0003', name: 'جيلي', kind: 'stock', unit: 'علبة', price: 500, priceCurrency: 'SYP', recipe: [{ itemId: 'sugar', qty: 2 }] });
    const p = l.postInvoice({ kind: 'purchase', date: '2026-03-01', partyId: 'sup', lines: [{ itemId: 'sugar', qty: 413, price: 100 }], paid: 0 });
    l.postProduction({ date: '2026-03-02', outputs: [{ itemId: 'jelly', qty: 100 }] });
    expect(l.state.stock['sugar']!.totalQty).toBe(213);
    l.replaceInvoice(p.id, { kind: 'purchase', date: '2026-03-01', partyId: 'sup', lines: [{ itemId: 'sugar', qty: 300, price: 100 }], paid: 0 });
    expect(l.state.stock['sugar']!.totalQty).toBe(100);
    expect(() => l.replaceInvoice(l.state.invoices.at(-1)!.id, { kind: 'purchase', date: '2026-03-01', partyId: 'sup', lines: [{ itemId: 'sugar', qty: 150, price: 100 }], paid: 0 })).toThrow(/بيع أو إنتاج/);
  });
  it('edits another item of the invoice while one item was used up (gas, not sugar)', () => {
    const l = shop();
    l.saveItem({ id: 'sugar', code: '0002', name: 'سكر', kind: 'stock', unit: 'كيلو', price: 200, priceCurrency: 'SYP' });
    l.saveItem({ id: 'gas', code: '0004', name: 'غاز', kind: 'stock', unit: 'كيلو', price: 2000, priceCurrency: 'SYP' });
    const p = l.postInvoice({ kind: 'purchase', date: '2026-03-01', partyId: 'sup', lines: [{ itemId: 'sugar', qty: 70, price: 100 }, { itemId: 'gas', qty: 10, price: 1600 }], paid: 0 });
    l.postInvoice({ kind: 'sale', date: '2026-03-02', lines: [{ itemId: 'sugar', qty: 50, price: 200 }] });
    l.replaceInvoice(p.id, { kind: 'purchase', date: '2026-03-01', partyId: 'sup', lines: [{ itemId: 'sugar', qty: 70, price: 100 }, { itemId: 'gas', qty: 1, price: 1600 }], paid: 0 });
    expect(l.state.stock['sugar']!.totalQty).toBe(20);
    expect(l.state.stock['gas']!.totalQty).toBe(1);
  });
});

