import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, dueInvoices, openInvoiceAmounts } from '../src/core';

// تاريخ الاستحقاق (طلب زبون): مهلة دفع لكل زبون/مورد، وكل فاتورة آجلة بتاخد تاريخ = تاريخها + المهلة

function shop() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.saveParty({ id: 'c', kind: 'customer', name: 'زبون', payDays: 7 });
  l.saveParty({ id: 'n', kind: 'customer', name: 'بلا مهلة' });
  l.saveParty({ id: 's', kind: 'supplier', name: 'مورد', payDays: 15 });
  l.saveItem({ id: 'a', code: 'A', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'USD' });
  l.adjustStock({ kind: 'opening', date: '2026-11-01', lines: [{ itemId: 'a', qty: 100, unitCost: 500 }] });
  return l;
}
const sale = (partyId: string, paid: number, extra: object = {}) => ({ kind: 'sale' as const, date: '2026-11-10', partyId, paid, lines: [{ itemId: 'a', qty: 1, price: 1000 }], ...extra });

describe('invoice due date', () => {
  it('comes from the party terms, only for unpaid credit invoices', () => {
    const l = shop();
    expect(l.postInvoice(sale('c', 0)).dueDate).toBe('2026-11-17');
    expect(l.postInvoice(sale('c', 1000)).dueDate).toBeUndefined();
    expect(l.postInvoice(sale('n', 0)).dueDate).toBeUndefined();
    expect(l.postInvoice({ kind: 'purchase', date: '2026-11-25', partyId: 's', paid: 0, lines: [{ itemId: 'a', qty: 1, price: 400 }] }).dueDate).toBe('2026-12-10');
    // مكتوب بالفاتورة بيغلب، و'' = بدون
    expect(l.postInvoice(sale('n', 0, { dueDate: '2026-12-01' })).dueDate).toBe('2026-12-01');
    expect(l.postInvoice(sale('c', 0, { dueDate: '' })).dueDate).toBeUndefined();
    expect(() => l.postInvoice(sale('c', 0, { dueDate: '2026-11-01' }))).toThrow(/قبل/);
  });

  it('overdue list follows payments', () => {
    const l = shop();
    const a = l.postInvoice(sale('c', 0));
    const b = l.postInvoice(sale('c', 400));
    expect(openInvoiceAmounts(l.state).get(b.id)?.remaining).toBe(600);
    expect(dueInvoices(l.state, '2026-11-16').length).toBe(0);
    expect(dueInvoices(l.state, '2026-11-16', 3).length).toBe(2);
    const late = dueInvoices(l.state, '2026-11-20');
    expect(late.map((d) => [d.invoice.id, d.remaining, d.late])).toEqual([[a.id, 1000, 3], [b.id, 600, 3]]);
    // دفعة بتسدّ الأقدم أول
    l.postVoucher({ kind: 'receipt', date: '2026-11-21', amount: 1200, partyId: 'c', memo: 'دفعة' });
    expect(dueInvoices(l.state, '2026-11-22').map((d) => [d.invoice.id, d.remaining])).toEqual([[b.id, 400]]);
    // تعديل الفاتورة بيحافظ على الاستحقاق إذا انبعت
    const e = l.replaceInvoice(b.id, { ...sale('c', 400), dueDate: b.dueDate! });
    expect(e.dueDate).toBe('2026-11-17');
  });
});
