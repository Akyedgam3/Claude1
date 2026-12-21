import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, fullStatement } from '../src/core';

// «ما عم يتصفر الصندوق»: الكرت صفر والكشف -0.49 لأن إلغاء ما رجّع المبلغ بالظبط وانخفى مع مستندو
describe('box statement with an uneven void', () => {
  it('keeps the pair visible so the closing matches the real balance', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    const v = l.postVoucher({ kind: 'payment', date: '2026-11-02', amount: 1049, accountId: '5204', memo: 'مصروف' });
    const back = l.voidEntry(v.id, '2026-11-02');
    l.postVoucher({ kind: 'receipt', date: '2026-11-03', amount: 49, accountId: '4101', memo: 'زيادة' });
    // إلغاء ناقص (متل فرق التحويل): رجّع 10.00 بدل 10.49
    for (const ln of back.lines) {
      if (ln.debit) (ln.debit = 1000), (ln.baseDebit = 1000);
      if (ln.credit) (ln.credit = 1000), (ln.baseCredit = 1000);
    }
    const real = l.state.entries.flatMap((e) => e.lines).filter((x) => x.accountId === '1101').reduce((s, x) => s + x.debit - x.credit, 0);
    const st = fullStatement(l.state, { kind: 'account', id: '1101' }, {}, { currency: 'USD', hideVoided: true });
    expect(st.closing).toBe(real);
  });
});
