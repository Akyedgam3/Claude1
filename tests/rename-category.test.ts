import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes } from '../src/core';

function shop() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'موبايلات', activity: 'mobile', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('mobile'), defaultTaxes());
  l.saveItem({ id: 'a', code: '1', name: 'شاحن', kind: 'stock', unit: 'قطعة', price: 100, priceCurrency: 'USD', category: 'اكسسوارات' });
  l.saveItem({ id: 'b', code: '2', name: 'كفر', kind: 'stock', unit: 'قطعة', price: 100, priceCurrency: 'USD', category: 'اكسسوارات' });
  l.saveItem({ id: 'c', code: '3', name: 'جوال', kind: 'stock', unit: 'قطعة', price: 100, priceCurrency: 'USD', category: 'HONOR' });
  return l;
}

describe('renameCategory', () => {
  it('renames on every item and in the list', () => {
    const l = shop();
    expect(l.renameCategory('اكسسوارات', 'إكسسوارات')).toBe(2);
    expect(l.state.items.a!.category).toBe('إكسسوارات');
    expect(l.state.items.b!.category).toBe('إكسسوارات');
    expect(l.state.items.c!.category).toBe('HONOR');
    const list = l.state.info!.customize!.categories!;
    expect(list).toContain('إكسسوارات');
    expect(list).not.toContain('اكسسوارات');
  });
  it('delete leaves items without a category', () => {
    const l = shop();
    l.updateCompany({ customize: { categories: ['HONOR', 'اكسسوارات'] } });
    expect(l.renameCategory('اكسسوارات', '')).toBe(2);
    expect(l.state.items.a!.category).toBeUndefined();
    expect(l.state.items.a!.name).toBe('شاحن');
    expect(l.state.info!.customize!.categories).toEqual(['HONOR']);
  });
  it('merging into an existing name keeps one entry', () => {
    const l = shop();
    l.updateCompany({ customize: { categories: ['HONOR', 'اكسسوارات'] } });
    l.renameCategory('اكسسوارات', 'HONOR');
    expect(l.state.info!.customize!.categories).toEqual(['HONOR']);
    expect(l.state.items.a!.category).toBe('HONOR');
  });
});
