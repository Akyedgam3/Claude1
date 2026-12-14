import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes } from '../src/core';

describe('صورة المادة', () => {
  const mk = () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'ت', activity: 'general', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    return l;
  };

  it('بتنحفظ صورة مضغوطة صغيرة على المادة', () => {
    const l = mk();
    const img = 'data:image/jpeg;base64,' + 'A'.repeat(1000);
    l.saveItem({ id: 'i1', code: '1', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP', image: img });
    expect(l.state.items['i1']!.image).toBe(img);
  });

  it('بيرفض الصورة الكبيرة', () => {
    const l = mk();
    const big = 'data:image/jpeg;base64,' + 'A'.repeat(250_000);
    expect(() => l.saveItem({ id: 'i2', code: '2', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP', image: big })).toThrow(/كبيرة/);
  });

  it('شيل الصورة بيتحفظ (المادة بدون صورة)', () => {
    const l = mk();
    l.saveItem({ id: 'i3', code: '3', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP', image: 'data:image/jpeg;base64,AAAA' });
    l.saveItem({ id: 'i3', code: '3', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP' });
    expect(l.state.items['i3']!.image).toBeUndefined();
  });
});
