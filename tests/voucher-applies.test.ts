import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, partyDebts } from '../src/core';

// سند قبض بيسدّ كذا فاتورة بمبالغ محددة (كلي أو جزئي)، والباقي على الأقدم

function shop() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.saveParty({ id: 'c', kind: 'customer', name: 'زبون' });
  l.saveParty({ id: 'o', kind: 'customer', name: 'تاني' });
  l.saveItem({ id: 'a', code: 'A', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'USD' });
  l.adjustStock({ kind: 'opening', date: '2026-11-01', lines: [{ itemId: 'a', qty: 100, unitCost: 500 }] });
  return l;
}
const sale = (l: Ledger, partyId: string, price: number, date: string) => l.postInvoice({ kind: 'sale', date, partyId, paid: 0, lines: [{ itemId: 'a', qty: 1, price }] });
const rem = (l: Ledger, id: string) => {
  const inv = l.state.invoices.find((i) => i.id === id)!;
  const d = partyDebts(l.state, inv.partyId!)[0]!;
  return Math.abs(d.open.find((o) => o.entryId === inv.entryId)?.remaining ?? 0);
};

describe('voucher applies to chosen invoices', () => {
  it('pays the newest invoice fully and part of the middle one, skipping the oldest', () => {
    const l = shop();
    const a = sale(l, 'c', 1000, '2026-11-01');
    const b = sale(l, 'c', 2000, '2026-11-05');
    const c = sale(l, 'c', 3000, '2026-11-10');
    l.postVoucher({ kind: 'receipt', date: '2026-11-12', amount: 3500, currency: 'USD', partyId: 'c', memo: 'قبض', applies: [{ entryId: c.entryId, amount: 3000 }, { entryId: b.entryId, amount: 500 }] });
    expect(rem(l, c.id)).toBe(0);
    expect(rem(l, b.id)).toBe(1500);
    expect(rem(l, a.id)).toBe(1000);
  });

  it('leftover goes to the oldest; invalid or over-allocated lines are rejected', () => {
    const l = shop();
    const a = sale(l, 'c', 1000, '2026-11-01');
    const b = sale(l, 'c', 2000, '2026-11-05');
    const other = sale(l, 'o', 500, '2026-11-06');
    l.postVoucher({ kind: 'receipt', date: '2026-11-12', amount: 1500, currency: 'USD', partyId: 'c', memo: 'قبض', applies: [{ entryId: b.entryId, amount: 500 }, { entryId: other.entryId, amount: 900 }] });
    // 500 على b، فاتورة الطرف التاني بتنتجاهل، والـ1000 الباقيين على الأقدم a
    expect(rem(l, b.id)).toBe(1500);
    expect(rem(l, a.id)).toBe(0);
    expect(rem(l, other.id)).toBe(500);
    expect(() => l.postVoucher({ kind: 'receipt', date: '2026-11-13', amount: 100, currency: 'USD', partyId: 'c', memo: 'x', applies: [{ entryId: b.entryId, amount: 200 }] })).toThrow(/أكبر/);
  });

  // «سند قبض من الفاتورة» بيوزّع على فواتير محددة كمان (نفس قائمة الفواتير غير المسددة)
  it('settleDebt distributes across chosen invoices like a voucher', () => {
    const l = shop();
    const a = sale(l, 'c', 1000, '2026-11-01');
    const b = sale(l, 'c', 2000, '2026-11-05');
    const c = sale(l, 'c', 3000, '2026-11-10');
    l.settleDebt({ direction: 'in', partyId: 'c', date: '2026-11-12', amount: 3500, currency: 'USD', applies: [{ entryId: c.entryId, amount: 3000 }, { entryId: b.entryId, amount: 500 }] });
    expect(rem(l, c.id)).toBe(0);
    expect(rem(l, b.id)).toBe(1500);
    expect(rem(l, a.id)).toBe(1000);
  });

  it('settleDebt with appliesTo (single invoice) still settles that invoice first', () => {
    const l = shop();
    const a = sale(l, 'c', 1000, '2026-11-01');
    const b = sale(l, 'c', 2000, '2026-11-05');
    // قبض 2000 موجّه عالفاتورة b: بتتسدّد كاملة رغم إنو a أقدم
    l.settleDebt({ direction: 'in', partyId: 'c', date: '2026-11-12', amount: 2000, currency: 'USD', appliesTo: b.entryId });
    expect(rem(l, b.id)).toBe(0);
    expect(rem(l, a.id)).toBe(1000);
  });
});
