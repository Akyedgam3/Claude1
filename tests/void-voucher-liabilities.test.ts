import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, balanceSheet, chartFor, defaultTaxes, partyBalance, trialBalance } from '../src/core';

const D = '2026-12-01';
describe('cancelled payment vouchers leave no residue', () => {
  it('supplier voucher cancelled: liabilities/cash back', () => {
    const l = new Ledger(() => undefined);
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    l.saveParty({ id: 's', kind: 'supplier', name: 'مورد' });
    l.saveItem({ id: 'a', code: 'A', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 300, priceCurrency: 'USD' });
    l.postInvoice({ kind: 'purchase', date: D, partyId: 's', paid: 0, lines: [{ itemId: 'a', qty: 10, price: 100 }] });
    const before = balanceSheet(l.state);
    const v1 = l.postVoucher({ kind: 'payment', date: D, amount: 30000, currency: 'USD', partyId: 's', memo: 'x' } as never);
    const v2 = l.postVoucher({ kind: 'payment', date: D, amount: 20000, currency: 'USD', partyId: 's', memo: 'y' } as never);
    l.voidEntry(v1.id, D);
    l.voidEntry(v2.id, D);
    const after = balanceSheet(l.state);
    expect(JSON.stringify(after)).toBe(JSON.stringify(before));
    expect(partyBalance(l.state, 's').byCurrency['USD']).toBe(-1000);
    const tb = trialBalance(l.state);
    expect(tb.totalDebit).toBe(tb.totalCredit);
  });
});
