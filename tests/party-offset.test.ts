import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, fullStatement, partyDebts } from '../src/core';

// زبون ومورد بنفس الوقت (طلب زبون): فاتورة شراء آجلة بتنقص من حسابه، وتعديل سند بيختار أي فواتير بيسكّر

function shop() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.saveParty({ id: 'r', kind: 'both', name: 'الراشد' });
  l.saveItem({ id: 'a', code: 'A', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'USD' });
  l.adjustStock({ kind: 'opening', date: '2026-10-01', lines: [{ itemId: 'a', qty: 100, unitCost: 500 }] });
  return l;
}
const sale = (date: string, price: number) => ({ kind: 'sale' as const, date, partyId: 'r', paid: 0, lines: [{ itemId: 'a', qty: 1, price }] });

describe('customer who is also a supplier', () => {
  it('credit purchase lowers the balance; cash purchase does not', () => {
    const l = shop();
    l.postInvoice(sale('2026-10-04', 18450));
    l.postInvoice({ kind: 'purchase', date: '2026-10-04', partyId: 'r', paid: 3840, lines: [{ itemId: 'a', qty: 1, price: 3840 }] });
    expect(fullStatement(l.state, { kind: 'party', id: 'r' }).closing).toBe(18450);
    l.postInvoice({ kind: 'purchase', date: '2026-10-05', partyId: 'r', paid: 0, lines: [{ itemId: 'a', qty: 1, price: 3840 }] });
    expect(fullStatement(l.state, { kind: 'party', id: 'r' }).closing).toBe(18450 - 3840);
    expect(partyDebts(l.state, 'r')[0]!.open[0]!.remaining).toBe(18450 - 3840);
  });

  it('editing a receipt can pick which invoices it settles', () => {
    const l = shop();
    const a = l.postInvoice(sale('2026-10-04', 1000));
    const b = l.postInvoice(sale('2026-10-05', 2000));
    const c = l.postInvoice(sale('2026-10-06', 3000));
    const v = l.postVoucher({ kind: 'receipt', date: '2026-10-20', partyId: 'r', amount: 3000, memo: 'قبض' });
    // بالأقدم: الأولى والتانية مسدّدين
    expect(partyDebts(l.state, 'r')[0]!.open.map((o) => o.entryId)).toEqual([c.entryId]);
    // بدون السند وبدون التوزيع عالأقدم: الكل مفتوح
    const without = { ...l.state, entries: l.state.entries.filter((e) => e.id !== v.id) };
    expect(partyDebts(without, 'r', { explicitOnly: true })[0]!.open.length).toBe(3);
    l.editVoucher(v.id, { kind: 'receipt', date: '2026-10-20', partyId: 'r', amount: 3000, memo: 'قبض', applies: [{ entryId: c.entryId, amount: 3000 }] });
    expect(partyDebts(l.state, 'r')[0]!.open.map((o) => o.entryId)).toEqual([a.entryId, b.entryId]);
    // مسح التوزيع ([]) بيرجّعه عالأقدم
    const v2 = l.state.entries.find((e) => e.source?.type === 'receipt' && !e.voidOf && !l.state.voided[e.id])!;
    l.editVoucher(v2.id, { kind: 'receipt', date: '2026-10-20', partyId: 'r', amount: 3000, memo: 'قبض', applies: [] });
    expect(partyDebts(l.state, 'r')[0]!.open.map((o) => o.entryId)).toEqual([c.entryId]);
  });
});
