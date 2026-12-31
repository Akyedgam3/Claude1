import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, partyBalance, trialBalance } from '../src/core';

// زبون: «أرصدة افتتاحية» قيد واحد فيه كل العملاء، وما في طريقة تعدّل رصيد واحد بلا ما تلغي الكل

describe('edit one party in the opening balances', () => {
  it('changes only that party and keeps the entry balanced', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    l.saveParty({ id: 'a', kind: 'customer', name: 'بشر' });
    l.saveParty({ id: 'b', kind: 'customer', name: 'سامر' });
    l.saveParty({ id: 's', kind: 'supplier', name: 'مورد' });
    const { entry } = l.postOpeningBalances({ date: '2026-12-31', parties: [{ partyId: 'a', amount: 1558625 }, { partyId: 'b', amount: 5000 }, { partyId: 's', amount: -20000 }] });
    const next = l.editOpeningParty(entry!.id, 'a', 1200000)!;
    expect(partyBalance(l.state, 'a').base).toBe(1200000);
    expect(partyBalance(l.state, 'b').base).toBe(5000);
    expect(partyBalance(l.state, 's').base).toBe(-20000);
    expect(next.source?.type).toBe('opening');
    expect(next.date).toBe('2026-12-31');
    // له علينا، وبعدين صفر = ما إلو رصيد
    l.editOpeningParty(next.id, 'a', -300);
    expect(partyBalance(l.state, 'a').base).toBe(-300);
    const last = l.state.entries.at(-1)!;
    l.editOpeningParty(last.id, 'a', 0);
    expect(partyBalance(l.state, 'a').base).toBe(0);
    expect(partyBalance(l.state, 'b').base).toBe(5000);
    const tb = trialBalance(l.state);
    expect(tb.totalDebit).toBe(tb.totalCredit);
  });
});
