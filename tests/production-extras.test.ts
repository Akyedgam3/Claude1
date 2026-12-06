// تكاليف إضافية على الإنتاج (كهربا، أجار) + البيان (طلب زبون حلويات)
import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, accountBalance, chartFor, defaultTaxes } from '../src/core';

function shop() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'حلويات', activity: 'perfumes', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('perfumes'), defaultTaxes());
  l.saveItem({ id: 'sug', code: '1', name: 'سكر', kind: 'stock', unit: 'كيلو', price: 0, priceCurrency: 'SYP' });
  l.saveItem({ id: 'jel', code: '2', name: 'جلي', kind: 'stock', unit: 'كيلو', price: 0, priceCurrency: 'SYP', recipe: [{ itemId: 'sug', qty: 0.5 }], recipeYield: 1 });
  l.adjustStock({ kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'sug', qty: 100, unitCost: 10_000 }] });
  return l;
}
const stockValue = (l: Ledger) => Object.values(l.state.stock).reduce((s, x) => s + x.value, 0);

describe('production extra costs', () => {
  it('adds electricity and rent to the product cost, keeps the inventory account = stock value', () => {
    const l = shop();
    const p = l.postProduction({ date: '2026-01-02', outputs: [{ itemId: 'jel', qty: 20 }], memo: 'جلي: تسخين + تبريد', extras: [{ accountId: '5209', amount: 20_000, memo: 'كهربا' }, { accountId: '1101', amount: 30_000, memo: 'أجور' }] });
    // 10 كيلو سكر × 10,000 + 50,000
    expect(p.outputs[0]!.cost).toBe(150_000);
    expect(p.memo).toBe('جلي: تسخين + تبريد');
    expect(p.extras).toHaveLength(2);
    expect(accountBalance(l.state, '1104').balance).toBe(stockValue(l));
    expect(accountBalance(l.state, '5209').balance).toBe(-20_000);
    const e = l.state.entries.find((x) => x.id === p.entryId)!;
    expect(e.source).toEqual({ type: 'production', id: p.id });
  });

  it('void and edit reverse the extra-cost entry', () => {
    const l = shop();
    const p = l.postProduction({ date: '2026-01-02', outputs: [{ itemId: 'jel', qty: 20 }], extras: [{ accountId: '5209', amount: 20_000 }] });
    const p2 = l.editProduction(p.id, { date: '2026-01-02', outputs: [{ itemId: 'jel', qty: 20 }], extras: [{ accountId: '5209', amount: 5_000 }] });
    expect(p2.outputs[0]!.cost).toBe(105_000);
    expect(accountBalance(l.state, '5209').balance).toBe(-5_000);
    expect(accountBalance(l.state, '1104').balance).toBe(stockValue(l));
    l.voidProduction(p2.id);
    expect(accountBalance(l.state, '5209').balance).toBe(0);
    expect(accountBalance(l.state, '1104').balance).toBe(stockValue(l));
  });

  it('refuses a group account or the inventory account itself', () => {
    const l = shop();
    expect(() => l.postProduction({ date: '2026-01-02', outputs: [{ itemId: 'jel', qty: 1 }], extras: [{ accountId: '1104', amount: 1000 }] })).toThrow();
    const group = Object.values(l.state.accounts).find((a) => a.isGroup)!;
    expect(() => l.postProduction({ date: '2026-01-02', outputs: [{ itemId: 'jel', qty: 1 }], extras: [{ accountId: group.id, amount: 1000 }] })).toThrow();
  });
});
