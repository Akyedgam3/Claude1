import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, fullStatement } from '../src/core';

// زبون: «في أشخاص ما عم يبانوا بكشف الحساب» = اللي اشتروا كاش كامل (ما إلهن سطر على حسابهن)
describe('statement shows fully-paid invoices', () => {
  it('lists a cash sale with equal debit/credit and keeps the balance', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    l.saveParty({ id: 'c', kind: 'customer', name: 'زبون' });
    l.saveItem({ id: 'a', code: 'A', name: 'مادة', kind: 'service', unit: 'قطعة', price: 1000, priceCurrency: 'USD' });
    l.postInvoice({ kind: 'sale', date: '2026-11-02', partyId: 'c', paid: 2000, lines: [{ itemId: 'a', qty: 2, price: 1000 }] });
    l.postInvoice({ kind: 'sale', date: '2026-11-03', partyId: 'c', paid: 0, lines: [{ itemId: 'a', qty: 1, price: 1000 }] });
    const st = fullStatement(l.state, { kind: 'party', id: 'c' });
    expect(st.rows.length).toBe(2);
    expect(st.rows[0]!.debit).toBe(2000);
    expect(st.rows[0]!.credit).toBe(2000);
    expect(st.rows[0]!.invoiceId).toBeTruthy();
    expect(st.closing).toBe(1000);
    // قبل تاريخ البداية ما بتأثر على أول المدة
    const later = fullStatement(l.state, { kind: 'party', id: 'c' }, { from: '2026-11-03' });
    expect(later.opening).toBe(0);
    expect(later.rows.length).toBe(1);
  });

  it('uses the invoice note as the statement description', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    l.saveParty({ id: 'c', kind: 'customer', name: 'زبون' });
    l.saveItem({ id: 'a', code: 'A', name: 'مادة', kind: 'service', unit: 'قطعة', price: 1000, priceCurrency: 'USD' });
    l.postInvoice({ kind: 'sale', date: '2026-11-02', partyId: 'c', paid: 0, notes: 'دفعة شاشات', lines: [{ itemId: 'a', qty: 1, price: 1000 }] });
    l.postInvoice({ kind: 'sale', date: '2026-11-03', partyId: 'c', paid: 0, lines: [{ itemId: 'a', qty: 1, price: 1000 }] });
    const st = fullStatement(l.state, { kind: 'party', id: 'c' });
    expect(st.rows[0]!.memo).toBe('دفعة شاشات');
    expect(st.rows[1]!.memo).toContain('رقم');
  });
});
