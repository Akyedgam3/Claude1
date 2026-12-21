import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, healthCheck, trialBalance } from '../src/core';

// «تصفير الصناديق» بالإعدادات: الرصيد بيتصفّر نهائياً على «فروقات الصناديق» وما بيروح لصندوق تاني
const T = '2026-12-21';
const bal = (l: Ledger, id: string, cur?: string) => l.state.entries.flatMap((e) => e.lines).filter((x) => x.accountId === id && (!cur || x.currency === cur)).reduce((t, x) => t + x.debit - x.credit, 0);

describe('zero boxes (تصفير الصناديق)', () => {
  it('zeroes positive and negative balances in every currency onto the box-difference account', () => {
    const l = new Ledger(() => undefined);
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    l.setRate({ date: T, currency: 'USD', kind: 'market', rate: 130 });
    l.postEntry({ date: T, memo: 'رأس مال', lines: [{ accountId: '1101', debit: 1_000_000 }, { accountId: '3101', credit: 1_000_000 }] });
    l.postEntry({ date: T, memo: 'كسر', lines: [{ accountId: '1108', credit: 49, currency: 'USD' }, { accountId: '5209', debit: 49, currency: 'USD' }] });
    const e = l.zeroBoxes({ date: T, ids: ['1101', '1108'] });
    expect(bal(l, '1101')).toBe(0);
    expect(bal(l, '1108', 'USD')).toBe(0);
    const diff = e.lines.find((x) => x.accountId !== '1101' && x.accountId !== '1108')!;
    expect(l.state.accounts[diff.accountId]!.name).toBe('فروقات الصناديق');
    const tb = trialBalance(l.state);
    expect(tb.totalDebit).toBe(tb.totalCredit);
    expect(healthCheck(l.state).issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(() => l.zeroBoxes({ date: T, ids: ['1101'] })).toThrow(/صفر/);
    // بينلغى متل أي تحويل صندوق
    l.voidEntry(e.id, T);
    expect(bal(l, '1101')).toBe(1_000_000);
  });
});
