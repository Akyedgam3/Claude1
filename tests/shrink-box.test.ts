import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, trialBalance } from '../src/core';

// «عدّيت الدرج» وطلع أقل من البرنامج: الصندوق بينزل للمبلغ اللي بالدرج (رأس المال أو فروقات الصناديق)
const T = '2027-01-02';
const bal = (l: Ledger, id: string, cur?: string) => l.state.entries.flatMap((e) => e.lines).filter((x) => x.accountId === id && (!cur || x.currency === cur)).reduce((t, x) => t + x.debit - x.credit, 0);

describe('shrinkBox', () => {
  it('lowers a box to the counted cash onto capital or box differences', () => {
    const l = new Ledger(() => undefined);
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    l.setRate({ date: T, currency: 'USD', kind: 'market', rate: 130 });
    l.postEntry({ date: T, memo: 'رأس مال', lines: [{ accountId: '1108', debit: 110835, currency: 'USD' }, { accountId: '3101', credit: 110835, currency: 'USD' }] });
    l.shrinkBox({ date: T, from: '1108', amount: 100000, to: 'capital', currency: 'USD' });
    expect(bal(l, '1108', 'USD')).toBe(10835);
    l.shrinkBox({ date: T, from: '1108', amount: 9535, to: 'diff', currency: 'USD' });
    expect(bal(l, '1108', 'USD')).toBe(1300);
    expect(Object.values(l.state.accounts).some((a) => a.name === 'فروقات الصناديق' && a.type === 'expense')).toBe(true);
    const tb = trialBalance(l.state);
    expect(tb.totalDebit).toBe(tb.totalCredit);
    expect(() => l.shrinkBox({ date: T, from: '1108', amount: 0, to: 'diff' })).toThrow();
  });
});
