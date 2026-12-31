import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, partyStatement } from '../src/core';

// زبون: كشف حساب العميل كان يبيّن «أرصدة افتتاحية» و«إلغاء: أرصدة افتتاحية» بعد ما عدّلها

describe('party statement hides voided pairs', () => {
  it('drops an entry and its void, keeps the balance', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    l.saveParty({ id: 'c', kind: 'customer', name: 'بشر' });
    const a = l.postDebt({ direction: 'owed', partyId: 'c', date: '2026-12-30', amount: 1558625, currency: 'USD', reason: 'old' });
    l.voidEntry(a.id, '2026-12-30');
    l.postDebt({ direction: 'owed', partyId: 'c', date: '2026-12-31', amount: 1558625, currency: 'USD', reason: 'old' });
    expect(partyStatement(l.state, 'c').rows.length).toBe(3);
    const st = partyStatement(l.state, 'c', {}, undefined, true);
    expect(st.rows.length).toBe(1);
    expect(st.closing).toBe(1558625);
    expect(st.rows[0]!.running).toBe(1558625);
  });
});
