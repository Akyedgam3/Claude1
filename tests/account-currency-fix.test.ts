import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes } from '../src/core';

describe('تثبيت عملة حساب عليه حركات', () => {
  it('بيقبل إذا كل الحركات بنفس العملة، وبيرفض إذا في عملة تانية', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'ت', activity: 'general', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    const day = new Date().toISOString().slice(0, 10);
    l.postEntry({ date: day, memo: 'إيداع', lines: [{ accountId: '1102', debit: 50000, credit: 0, currency: 'SYP' }, { accountId: '3101', debit: 0, credit: 50000, currency: 'SYP' }] } as never);
    const bank = l.state.accounts['1102']!;
    l.saveAccount({ ...bank, currency: 'SYP' });
    expect(l.state.accounts['1102']!.currency).toBe('SYP');
    expect(() => l.saveAccount({ ...bank, currency: 'USD' })).toThrow(/عملة تانية/);
    l.saveAccount({ ...bank, currency: undefined } as never);
    expect(l.state.accounts['1102']!.currency).toBeFalsy();
  });
});
