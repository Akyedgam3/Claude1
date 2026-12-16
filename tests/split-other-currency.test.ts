import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, healthCheck, trialBalance } from '../src/core';

// زبون (Giga Tech): شام كاش صندوق بالدولار، والبيع والصيانة بالليرة: القبض عليه بيتحوّل بسعر اليوم
const T = '2026-12-16';
function shop() {
  const l = new Ledger(() => undefined);
  l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.setRate({ date: T, currency: 'USD', kind: 'market', rate: 130 });
  l.saveAccount({ id: '1110', name: 'شام كاش', type: 'asset', parentId: '11', currency: 'USD', isGroup: false });
  l.saveItem({ id: 's1', code: 'S1', name: 'صيانة', kind: 'service', unit: 'خدمة', price: 0, priceCurrency: 'SYP' });
  return l;
}
const bal = (l: Ledger, id: string) => l.state.entries.flatMap((e) => e.lines).filter((x) => x.accountId === id).reduce((t, x) => t + x.debit - x.credit, 0);

describe('paying part of an invoice into a box of another currency', () => {
  it('lira sale paid fully into a dollar box', () => {
    const l = shop();
    const inv = l.postInvoice({ kind: 'sale', date: T, partyId: null, lines: [{ itemId: 's1', qty: 1, price: 650_000 }], split: [{ cashAccountId: '1110', amount: 650_000 }] }); // 6,500 ل.س = 50$
    expect(bal(l, '1110')).toBe(5_000);
    expect(bal(l, '1101')).toBe(0);
    expect(inv.split?.[0]).toMatchObject({ cashAccountId: '1110', amount: 650_000, boxCurrency: 'USD', boxAmount: 5_000 });
    const tb = trialBalance(l.state);
    expect(tb.totalDebit).toBe(tb.totalCredit);
    expect(healthCheck(l.state).issues.filter((i) => i.level === 'error')).toEqual([]);
  });

  it('rounding difference goes to exchange gain/loss and the entry balances', () => {
    const l = shop();
    l.postInvoice({ kind: 'sale', date: T, partyId: null, lines: [{ itemId: 's1', qty: 1, price: 100_000 }], split: [{ cashAccountId: '1110', amount: 60_000 }] }); // 600 ل.س = 4.615$
    expect(bal(l, '1101')).toBe(40_000);
    expect(bal(l, '1110')).toBe(462);
    const tb = trialBalance(l.state);
    expect(tb.totalDebit).toBe(tb.totalCredit);
    // 4.62$ × 130 = 600.6 ل.س: ربح فرق صرف صغير
    expect(bal(l, '4301') + bal(l, '5301')).not.toBe(0);
  });

  it('refuses when there is no rate for the box currency', () => {
    const l = shop();
    expect(() => l.postInvoice({ kind: 'sale', date: '2020-01-01', partyId: null, lines: [{ itemId: 's1', qty: 1, price: 100 }], split: [{ cashAccountId: '1110', amount: 100 }] })).toThrow();
  });
});
