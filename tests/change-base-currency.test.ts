import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, applyEvent, chartFor, defaultTaxes, emptyState, healthCheck, incomeStatement, trialBalance, type CompanyEvent } from '../src/core';
import { findRate } from '../src/core/ledger';

// زبون: «كيف بدّل العملة الأساسية من سوري لدولار؟» — من الإعدادات، والتاريخ كلو بيتحوّل بسعر يومه
const D1 = '2026-11-01';
const D2 = '2026-11-10';
const T = '2026-12-19';
function shop() {
  const events: CompanyEvent[] = [];
  const l = new Ledger((e) => void events.push(structuredClone(e)));
  l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.setRate({ date: D1, currency: 'USD', kind: 'market', rate: 100 }); // 100 ل.س جديدة = 1$
  l.setRate({ date: D2, currency: 'USD', kind: 'market', rate: 125 });
  l.saveParty({ id: 's1', kind: 'supplier', name: 'مورد' } as never);
  l.saveParty({ id: 'c1', kind: 'customer', name: 'زبون', creditLimit: 1_300_000 } as never);
  l.saveItem({ id: 'a', code: 'A', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 15_000, priceCurrency: 'SYP' });
  return { l, events };
}
const bal = (l: Ledger, id: string, cur?: string) => l.state.entries.flatMap((e) => e.lines).filter((x) => x.accountId === id && (!cur || x.currency === cur)).reduce((t, x) => t + x.debit - x.credit, 0);
const baseBal = (l: Ledger, id: string) => l.state.entries.flatMap((e) => e.lines).filter((x) => x.accountId === id).reduce((t, x) => t + x.baseDebit - x.baseCredit, 0);

describe('changing the base currency from Settings', () => {
  it('lira → dollar: history at each day’s rate, dollar amounts exact, profit in real dollars', () => {
    const { l, events } = shop();
    // شراء بالدولار: 10 قطع × 10$ = 100$ (= 10,000 ل.س بسعر 100)
    l.postInvoice({ kind: 'purchase', date: D1, partyId: 's1', currency: 'USD', lines: [{ itemId: 'a', qty: 10, price: 1_000 }] });
    // بيع بالليرة بعد ما صار الدولار 125: 5 قطع × 150 ل.س = 750 ل.س = 6$ ، نقدي
    l.postInvoice({ kind: 'sale', date: D2, partyId: null, lines: [{ itemId: 'a', qty: 5, price: 15_000 }], paid: 75_000 });
    expect(baseBal(l, '1104')).toBe(500_000); // 5,000 ل.س باقي بالمخزون

    l.changeBaseCurrency('USD', 130, T);
    const s = l.state;
    expect(s.info!.baseCurrency).toBe('USD');
    // المورد: 100$ بالظبط
    expect(bal(l, '2101', 'USD')).toBe(-10_000);
    expect(baseBal(l, '2101')).toBe(-10_000);
    // الصندوق فيه الليرات نفسها، وصار صندوق الليرة؛ بالأساسية = 750 ÷ 125 = 6$
    expect(bal(l, '1101', 'SYP')).toBe(75_000);
    expect(baseBal(l, '1101')).toBe(600);
    expect(s.accounts['1101']!.currency).toBe('SYP');
    // المخزون: 5 قطع × 10$ = 50$ ، والمباع: إيراد 6$ وكلفة 50$ (بالدولار الحقيقي)
    expect(baseBal(l, '1104')).toBe(5_000);
    expect(s.stock.a!.value).toBe(5_000);
    const inc = incomeStatement(s);
    expect(inc.netProfit).toBe(600 - 5_000);
    // أسعار الصرف: الليرة صارت عملة بسعر 1 ÷ سعر الدولار
    expect(findRate(s, 'USD', T)).toBe(1);
    expect(findRate(s, 'SYP', T)).toBeCloseTo(1 / 130, 10);
    expect(findRate(s, 'SYP', D1)).toBeCloseTo(1 / 100, 10);
    // سقف الدين بسعر اليوم: 13,000 ل.س = 100$
    expect(s.parties.c1!.creditLimit).toBe(10_000);
    const tb = trialBalance(s);
    expect(tb.totalDebit).toBe(tb.totalCredit);
    expect(healthCheck(s).issues.filter((i) => i.level !== 'info')).toEqual([]);
    expect(l.recalculateCosts()).toBe(0);

    // الشغل بعدها بالدولار: بيعة دولار بتنزل بصندوق الدولار، وبيعة ليرة بصندوق الليرة
    l.postInvoice({ kind: 'sale', date: T, partyId: null, currency: 'USD', lines: [{ itemId: 'a', qty: 1, price: 2_000 }], paid: 2_000, cashAccountId: '1108' });
    l.postInvoice({ kind: 'sale', date: T, partyId: null, currency: 'SYP', lines: [{ itemId: 'a', qty: 1, price: 26_000 }], paid: 26_000 });
    expect(bal(l, '1108', 'USD')).toBe(2_000);
    expect(bal(l, '1101', 'SYP')).toBe(101_000);
    expect(baseBal(l, '1101')).toBe(600 + 200); // 260 ل.س = 2$
    expect(s.stock.a!.value).toBe(3_000);
    expect(healthCheck(l.state).issues.filter((i) => i.level !== 'info')).toEqual([]);

    // إعادة البناء من الأحداث بتعطي نفس الشي
    const replay = emptyState();
    for (const e of events) applyEvent(replay, structuredClone(e));
    expect(trialBalance(replay)).toEqual(trialBalance(l.state));
    expect(replay.stock).toEqual(l.state.stock);
  });

  it('refuses the same currency, an unknown one, or no rate', () => {
    const { l } = shop();
    expect(() => l.changeBaseCurrency('SYP', 1, T)).toThrow();
    expect(() => l.changeBaseCurrency('XXX', 1, T)).toThrow();
    expect(() => l.changeBaseCurrency('USD', 0, T)).toThrow();
  });

  it('a new box is made for the new currency when there is none', () => {
    const { l } = shop();
    l.saveCurrency({ code: 'EUR', nameAr: 'يورو', symbol: '€', decimals: 2 } as never);
    l.changeBaseCurrency('EUR', 140, T);
    const box = Object.values(l.state.accounts).find((a) => a.currency === 'EUR' && a.id.startsWith('11'));
    expect(box).toBeTruthy();
    expect(l.currencyBox('EUR')).toBe(box!.id);
    expect(l.currencyBox('SYP')).toBe('1101');
  });
});
