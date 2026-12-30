import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes } from '../src/core';

// زبون: مادة بلا سعر وبلا تكلفة بنقطة البيع طلّعت «القيد يحتاج سطرين على الأقل»؛ هلق رسالة بتقول شو الناقص

describe('zero invoice', () => {
  it('explains a sale whose total and cost are both zero', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    l.saveItem({ id: 's', code: 'S', name: 'خدمة بلا سعر', kind: 'service', unit: 'مرة', price: 0, priceCurrency: 'USD' });
    l.saveItem({ id: 'a', code: 'A', name: 'مادة جديدة', kind: 'stock', unit: 'قطعة', price: 0, priceCurrency: 'USD' });
    expect(() => l.postInvoice({ kind: 'sale', date: '2026-12-30', partyId: null, paid: 0, lines: [{ itemId: 's', qty: 1, price: 0 }] })).toThrow(/سعر المادة/);
    // مادة إلها تكلفة بتنباع ببلاش عادي (هدية): في قيد تكلفة
    l.adjustStock({ kind: 'opening', date: '2026-12-01', lines: [{ itemId: 'a', qty: 5, unitCost: 300 }] });
    expect(l.postInvoice({ kind: 'sale', date: '2026-12-30', partyId: null, paid: 0, lines: [{ itemId: 'a', qty: 1, price: 0 }] }).id).toBeTruthy();
  });
});
