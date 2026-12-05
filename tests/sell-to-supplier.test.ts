import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, partyBalance } from '../src/core';

// طلب زبون: بيع لمورد (أو شراء من زبون) بفاتورة بدون ما ينضاف للقائمة التانية، والحساب بيتصفّى مع رصيده
describe('sell to a supplier', () => {
  it('nets against what we owe him', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    l.saveParty({ id: 's', kind: 'supplier', name: 'مورد' });
    l.saveParty({ id: 'c', kind: 'customer', name: 'زبون' });
    l.saveItem({ id: 'a', code: 'A', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'USD' });
    l.postInvoice({ kind: 'purchase', date: '2026-11-01', partyId: 's', paid: 0, lines: [{ itemId: 'a', qty: 10, price: 500 }] });
    expect(partyBalance(l.state, 's').base).toBe(-5000);
    l.postInvoice({ kind: 'sale', date: '2026-11-02', partyId: 's', paid: 0, lines: [{ itemId: 'a', qty: 2, price: 1000 }] });
    expect(partyBalance(l.state, 's').base).toBe(-3000);
    expect(l.state.parties.s!.kind).toBe('supplier');
    // والعكس: شراء من زبون
    l.postInvoice({ kind: 'purchase', date: '2026-11-03', partyId: 'c', paid: 0, lines: [{ itemId: 'a', qty: 1, price: 400 }] });
    expect(partyBalance(l.state, 'c').base).toBe(-400);
  });
});
