import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, reorderPlan, reorderText } from '../src/core';

const T = '2026-12-21';
function shop() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.saveParty({ id: 's1', kind: 'supplier', name: 'مورد الرز', phone: '0944000000' });
  l.saveParty({ id: 's2', kind: 'supplier', name: 'مورد السكر' });
  l.saveParty({ id: 'c', kind: 'customer', name: 'زبون' });
  l.saveItem({ id: 'a', code: 'A', name: 'رز', kind: 'stock', unit: 'كيس', price: 1000, priceCurrency: 'SYP', minStock: 10 });
  l.saveItem({ id: 'b', code: 'B', name: 'سكر', kind: 'stock', unit: 'كيس', price: 1000, priceCurrency: 'SYP', minStock: 5 });
  l.saveItem({ id: 'd', code: 'D', name: 'شاي', kind: 'stock', unit: 'علبة', price: 1000, priceCurrency: 'SYP', minStock: 3 });
  l.saveItem({ id: 'e', code: 'E', name: 'ملح', kind: 'stock', unit: 'كيس', price: 500, priceCurrency: 'SYP' });
  return l;
}

describe('reorder plan (طلبية النواقص)', () => {
  it('groups shortages by last supplier with suggested quantities', () => {
    const l = shop();
    l.postInvoice({ kind: 'purchase', date: '2026-11-01', partyId: 's2', lines: [{ itemId: 'a', qty: 20, price: 800 }] });
    // آخر مورّد للرز صار s1
    l.postInvoice({ kind: 'purchase', date: '2026-12-01', partyId: 's1', lines: [{ itemId: 'a', qty: 30, price: 800 }, { itemId: 'e', qty: 5, price: 300 }] });
    l.postInvoice({ kind: 'purchase', date: '2026-12-02', partyId: 's2', lines: [{ itemId: 'b', qty: 6, price: 900 }] });
    // مبيع آخر 30 يوم: رز 45 (رصيد 5)، سكر 4 (رصيد 2)
    l.postInvoice({ kind: 'sale', date: '2026-12-10', partyId: 'c', lines: [{ itemId: 'a', qty: 45, price: 1000 }, { itemId: 'b', qty: 4, price: 1000 }] });
    // مبيع قديم ما بينحسب
    l.postInvoice({ kind: 'sale', date: '2026-11-05', partyId: 'c', lines: [{ itemId: 'e', qty: 1, price: 500 }] });
    const plan = reorderPlan(l.state, T);
    expect(plan.map((g) => [g.name, g.lines.map((x) => [x.item.name, x.qty, x.sold30, x.suggest])])).toEqual([
      ['مورد الرز', [['رز', 5, 45, 40]]],
      ['مورد السكر', [['سكر', 2, 4, 8]]],
      ['بدون مورّد', [['شاي', 0, 0, 6]]],
    ]);
    expect(plan[0]!.phone).toBe('0944000000');
    // الملح ما إلو حد أدنى، فما بيطلع
    expect(plan.flatMap((g) => g.lines).some((x) => x.item.id === 'e')).toBe(false);
    const text = reorderText(plan[0]!, 'محل', [{ item: plan[0]!.lines[0]!.item, qty: 40 }]);
    expect(text).toContain('رز: 40 كيس');
    expect(text).not.toMatch(/\d+\s*(ل\.س|\$)/);
  });

  it('ignores voided invoices and archived items', () => {
    const l = shop();
    const inv = l.postInvoice({ kind: 'purchase', date: '2026-12-01', partyId: 's1', lines: [{ itemId: 'b', qty: 2, price: 900 }] });
    l.voidInvoice(inv.id, T);
    l.deleteItem('d');
    const plan = reorderPlan(l.state, T);
    const sugar = plan.flatMap((g) => g.lines.map((x) => [g.name, x.item.name])).find(([, n]) => n === 'سكر');
    expect(sugar?.[0]).toBe('بدون مورّد');
    expect(plan.flatMap((g) => g.lines).some((x) => x.item.id === 'd')).toBe(false);
  });
});
