import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes } from '../src/core';

// «منع الرصيد السالب للصناديق»: البرنامج بيرفض أي عملية بتطلّع من الصندوق كاش أكتر من الموجود.
const T = '2026-12-14';
function shop() {
  const l = new Ledger(() => undefined);
  l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.setRate({ date: T, currency: 'USD', kind: 'market', rate: 130 });
  l.postEntry({ date: T, memo: 'رأس مال', lines: [{ accountId: '1101', debit: 100_000 }, { accountId: '3101', credit: 100_000 }] }); // 1,000 ل.س بالصندوق
  return l;
}
const bal = (l: Ledger, id: string, cur?: string) => l.state.entries.flatMap((e) => e.lines).filter((x) => x.accountId === id && (!cur || x.currency === cur)).reduce((t, x) => t + x.debit - x.credit, 0);

describe('منع الرصيد السالب للصناديق', () => {
  it('الوضع مطفي (الافتراضي): بيسمح الصندوق يصير سالب', () => {
    const l = shop();
    l.postVoucher({ kind: 'payment', date: T, amount: 300_000, accountId: '5201', memo: 'مصروف' }); // 3,000 ل.س دفع من صندوق فيه 1,000
    expect(bal(l, '1101')).toBe(-200_000);
  });

  it('الوضع شغّال: بيرفض الدفع اللي بيخلّي الصندوق سالب', () => {
    const l = shop();
    l.updateCompany({ noNegativeCash: true });
    expect(() => l.postVoucher({ kind: 'payment', date: T, amount: 300_000, accountId: '5201', memo: 'مصروف' })).toThrow(/ما في كفاية/);
    expect(bal(l, '1101')).toBe(100_000); // ما تغيّر
  });

  it('الوضع شغّال: بيرفض صرف عملة أكتر من الموجود', () => {
    const l = shop();
    l.updateCompany({ noNegativeCash: true });
    expect(() => l.exchangeBoxes({ date: T, from: '1101', to: '1108', fromCurrency: 'SYP', amount: 650_000, toCurrency: 'USD', toAmount: 5_000 })).toThrow(/ما في كفاية/);
  });

  it('الوضع شغّال: بيسمح بالدفع اللي الصندوق بيكفيه، وبيسمح بالقبض (داخل)', () => {
    const l = shop();
    l.updateCompany({ noNegativeCash: true });
    expect(() => l.postVoucher({ kind: 'receipt', date: T, amount: 500_000, accountId: '4201', memo: 'قبض' })).not.toThrow(); // قبض = داخل
    expect(() => l.postVoucher({ kind: 'payment', date: T, amount: 400_000, accountId: '5201', memo: 'مصروف ضمن الموجود' })).not.toThrow();
    expect(bal(l, '1101')).toBe(100_000 + 500_000 - 400_000);
  });

  it('الوضع شغّال: بيسمح بإلغاء عملية حتى لو خلّى الصندوق سالب (الإلغاء ما بينمنع)', () => {
    const l = shop();
    // قبض كبير ثم دفعنا منه، وبعدين ألغينا القبض: الإلغاء لازم يمرق حتى لو صار الصندوق سالب
    const receipt = l.postVoucher({ kind: 'receipt', date: T, amount: 500_000, accountId: '4201', memo: 'قبض' });
    l.updateCompany({ noNegativeCash: true });
    l.postVoucher({ kind: 'payment', date: T, amount: 550_000, accountId: '5201', memo: 'مصروف' }); // الصندوق 1,000+5,000-5,500 = 500 موجب لسا
    expect(() => l.voidEntry(receipt.id, T)).not.toThrow(); // إلغاء القبض بيخلّيه سالب بس مسموح
    expect(bal(l, '1101')).toBe(100_000 - 550_000);
  });
});
