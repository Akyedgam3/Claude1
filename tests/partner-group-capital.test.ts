import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes } from '../src/core';

// زبون: «السطر 2: لا يمكن الترحيل على حساب تجميعي (رأس المال)» لما رأس المال صار تجميعي وتحته حسابات
describe('partner move when capital is a group account', () => {
  it('posts to the partner sub-account, or creates one', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    const cap = l.state.accounts['3101']!;
    l.saveAccount({ ...cap, isGroup: true });
    l.saveAccount({ id: '310101', name: 'رأس مال سامر', type: cap.type, parentId: '3101', isGroup: false, currency: null });
    const s = l.savePartner({ id: 'ps', name: 'سامر' });
    const m = l.savePartner({ id: 'pm', name: 'عمي مصطفى' });
    const e1 = l.partnerMove({ partnerId: s.id, kind: 'capital_in', amount: 5000, date: '2026-12-06' });
    expect(e1.lines.some((x) => x.accountId === '310101' && x.credit === 5000)).toBe(true);
    const e2 = l.partnerMove({ partnerId: m.id, kind: 'capital_in', amount: 10000, date: '2026-12-06' });
    const acc = e2.lines.find((x) => x.credit === 10000)!.accountId;
    expect(l.state.accounts[acc]!.parentId).toBe('3101');
    expect(l.state.accounts[acc]!.name).toContain('عمي مصطفى');
    // المرة التانية نفس الحساب
    const e3 = l.partnerMove({ partnerId: m.id, kind: 'capital_out', amount: 1000, date: '2026-12-06' });
    expect(e3.lines.find((x) => x.debit === 1000)!.accountId).toBe(acc);
  });
});
