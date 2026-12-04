import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, applyEvent, chartFor, defaultTaxes, emptyState } from '../src/core';

// زبون: «حاطط راس مالو 8 دولار، هلق صار 7.79» — التكلفة بالليرة وبتبيّن بالدولار بسعر اليوم.
// آخر سعر شراء لازم ينحفظ بعملته الأصلية.
function shop() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.setRate({ date: '2026-01-01', currency: 'USD', kind: 'market', rate: 120 });
  l.saveParty({ id: 's', kind: 'supplier', name: 'مورد' });
  l.saveItem({ id: 'a', code: '1', name: 'بنطال', kind: 'stock', unit: 'قطعة', price: 1200, priceCurrency: 'USD' });
  return l;
}

describe('last purchase price keeps its currency', () => {
  it('from the item card (revalue)', () => {
    const l = shop();
    l.revalueItem({ date: '2026-01-02', itemId: 'a', unitCost: 96000, unitPrice: { amount: 800, currency: 'USD' }, applyToStock: false });
    l.setRate({ date: '2026-01-03', currency: 'USD', kind: 'market', rate: 123.2 });
    expect(l.state.stock.a!.lastPrice).toEqual({ amount: 800, currency: 'USD' });
    expect(l.state.stock.a!.lastCost).toBe(96000);
  });
  it('from a purchase invoice in dollars, and a lira one replaces it', () => {
    const l = shop();
    l.postInvoice({ kind: 'purchase', date: '2026-01-02', partyId: 's', currency: 'USD', lines: [{ itemId: 'a', qty: 10, price: 800 }] });
    expect(l.state.stock.a!.lastPrice).toEqual({ amount: 800, currency: 'USD' });
    l.postInvoice({ kind: 'purchase', date: '2026-01-02', partyId: 's', lines: [{ itemId: 'a', qty: 2, price: 100000 }] });
    expect(l.state.stock.a!.lastPrice).toEqual({ amount: 100000, currency: 'SYP' });
  });
  it('survives a rebuild from events', () => {
    const events: unknown[] = [];
    const l = new Ledger((e) => events.push(e));
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    l.setRate({ date: '2026-01-01', currency: 'USD', kind: 'market', rate: 120 });
    l.saveItem({ id: 'a', code: '1', name: 'بنطال', kind: 'stock', unit: 'قطعة', price: 1200, priceCurrency: 'USD' });
    l.revalueItem({ date: '2026-01-02', itemId: 'a', unitCost: 96000, unitPrice: { amount: 800, currency: 'USD' }, applyToStock: false });
    const r = emptyState();
    for (const e of events) applyEvent(r, structuredClone(e) as never);
    expect(r.stock.a!.lastPrice).toEqual({ amount: 800, currency: 'USD' });
  });
});
