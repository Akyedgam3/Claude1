import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes } from '../src/core';

describe('بيع كامل من صندوق تاني (البنك)', () => {
  it('كل المبلغ بيدخل البنك وما بيدخل الصندوق شي', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'ت', activity: 'general', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    l.saveItem({ id: 'a', code: '1', name: 'شاحن', kind: 'service', unit: 'قطعة', price: 70000, priceCurrency: 'SYP' });
    const day = new Date().toISOString().slice(0, 10);
    const inv = l.postInvoice({ kind: 'sale', date: day, partyId: null, lines: [{ itemId: 'a', qty: 1, price: 70000 }], paid: 70000, split: [{ cashAccountId: '1102', amount: 70000 }] } as never);
    const lines = l.state.entries.filter((e) => e.source?.id === inv.id || e.source?.id?.startsWith?.(inv.id)).flatMap((e) => e.lines);
    const sum = (acc: string) => lines.filter((x) => x.accountId === acc).reduce((t, x) => t + x.debit - x.credit, 0);
    expect(sum('1102')).toBe(70000);
    expect(sum('1101')).toBe(0);
  });
});
