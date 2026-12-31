// تعديل عملية إنتاج انباع جزء من منتجها (زبون جيلي هاوس: أنتج 10 + 6، باع 12، بدو ينزّل الـ10 لـ6 ليصير الرصيد صفر)
import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, accountBalance, chartFor, defaultTaxes } from '../src/core';

function shop() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'جيلي', activity: 'perfumes', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('perfumes'), defaultTaxes());
  l.saveItem({ id: 'bag', code: '1', name: 'سكرة كيس', kind: 'stock', unit: 'كيس', price: 0, priceCurrency: 'SYP' });
  l.saveItem({ id: 'box', code: '2', name: 'طرد سكرة', kind: 'stock', unit: 'كرتونة', price: 200_000, priceCurrency: 'SYP', recipe: [{ itemId: 'bag', qty: 10 }], recipeYield: 1 });
  l.adjustStock({ kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'bag', qty: 300, unitCost: 1_000 }] });
  return l;
}
const qty = (l: Ledger, id: string) => Object.values(l.state.stock[id]?.qty ?? {}).reduce((s, x) => s + x, 0);
const stockValue = (l: Ledger) => Object.values(l.state.stock).reduce((s, x) => s + x.value, 0);

describe('edit a production whose product was partly sold', () => {
  it('lowers 10 to 6 when 4 are left, so the balance becomes zero', () => {
    const l = shop();
    const p1 = l.postProduction({ date: '2026-01-02', outputs: [{ itemId: 'box', qty: 10 }] });
    l.postProduction({ date: '2026-01-02', outputs: [{ itemId: 'box', qty: 6 }] });
    l.postInvoice({ kind: 'sale', date: '2026-01-03', currency: 'SYP', lines: [{ itemId: 'box', qty: 12, price: 200_000 }], paid: 2_400_000 } as never);
    expect(qty(l, 'box')).toBe(4);
    const p2 = l.editProduction(p1.id, { date: '2026-01-02', outputs: [{ itemId: 'box', qty: 6 }] });
    expect(p2.number).toBe(p1.number);
    expect(qty(l, 'box')).toBe(0);
    expect(qty(l, 'bag')).toBe(300 - 120);
    expect(accountBalance(l.state, '1104').balance).toBe(stockValue(l));
  });

  it('still refuses when the new quantity would leave the product negative', () => {
    const l = shop();
    const p1 = l.postProduction({ date: '2026-01-02', outputs: [{ itemId: 'box', qty: 10 }] });
    l.postProduction({ date: '2026-01-02', outputs: [{ itemId: 'box', qty: 6 }] });
    l.postInvoice({ kind: 'sale', date: '2026-01-03', currency: 'SYP', lines: [{ itemId: 'box', qty: 12, price: 200_000 }], paid: 2_400_000 } as never);
    expect(() => l.editProduction(p1.id, { date: '2026-01-02', outputs: [{ itemId: 'box', qty: 5 }] })).toThrow(/6 أو أكتر/);
    expect(qty(l, 'box')).toBe(4);
  });
});
