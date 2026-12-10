import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes } from '../src/core';

// تقسيم الدفع: جزء كاش وجزء شام كاش (صندوق تاني) بنفس الفاتورة

function shop() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.saveAccount({ id: '1111', name: 'شام كاش', type: 'asset', parentId: '11', isGroup: false, currency: 'USD' });
  l.saveItem({ id: 'a', code: 'A', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'USD' });
  l.adjustStock({ kind: 'opening', date: '2026-11-01', lines: [{ itemId: 'a', qty: 100, unitCost: 500 }] });
  return l;
}
const sale = (extra: object = {}) => ({ kind: 'sale' as const, date: '2026-11-10', lines: [{ itemId: 'a', qty: 1, price: 1000 }], ...extra });

describe('split payment', () => {
  it('cash + second box: both boxes receive their part', () => {
    const l = shop();
    const inv = l.postInvoice(sale({ cashAccountId: '1108', split: [{ cashAccountId: '1111', amount: 400 }] }));
    expect(inv.paid).toBe(1000);
    expect(inv.split).toEqual([{ cashAccountId: '1111', amount: 400 }]);
    const e = l.state.entries.find((x) => x.id === inv.entryId)!;
    const dr = (acc: string) => e.lines.filter((x) => x.accountId === acc).reduce((t, x) => t + (x.debit ?? 0), 0);
    expect(dr('1108')).toBe(600);
    expect(dr('1111')).toBe(400);
    expect(e.lines.reduce((t, x) => t + (x.debit ?? 0), 0)).toBe(e.lines.reduce((t, x) => t + (x.credit ?? 0), 0));
  });

  it('rejects bad splits', () => {
    const l = shop();
    expect(() => l.postInvoice(sale({ cashAccountId: '1108', split: [{ cashAccountId: '1111', amount: 1500 }] }))).toThrow(/أكبر/);
    expect(() => l.postInvoice(sale({ cashAccountId: '1108', split: [{ cashAccountId: '1108', amount: 100 }] }))).toThrow(/مكرر/);
    expect(() => l.postInvoice(sale({ cashAccountId: '1108', split: [{ cashAccountId: '9999', amount: 100 }] }))).toThrow(/الصندوق/);
  });

  it('editing keeps the split and voiding reverses both boxes', () => {
    const l = shop();
    const inv = l.postInvoice(sale({ cashAccountId: '1108', split: [{ cashAccountId: '1111', amount: 300 }] }));
    const re = l.replaceInvoice(inv.id, sale({ cashAccountId: '1108', split: [{ cashAccountId: '1111', amount: 700 }] }));
    expect(re.split?.[0]?.amount).toBe(700);
    l.voidInvoice(re.id, '2026-11-11');
    const bal = (id: string) => l.state.entries.flatMap((e) => e.lines).filter((x) => x.accountId === id).reduce((t, x) => t + (x.debit ?? 0) - (x.credit ?? 0), 0);
    expect(bal('1111')).toBe(0);
    expect(bal('1108')).toBe(0);
  });
});
