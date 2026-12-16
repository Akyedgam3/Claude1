import { expect, it } from 'vitest';
import { Ledger, accountBalance, chartFor, dailyProfit, defaultTaxes, healthCheck, startCurrencies, trialBalance } from '../src/core';

// زبون: «الخصم النهائي لازم يروح عالمربح، أما الخصم فوق (على السطر) لازم ينخصم من المواد»
function company() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, startCurrencies('USD'), chartFor('general', 'USD'), defaultTaxes('USD'));
  l.saveItem({ id: 'a', code: 'A', name: 'مادة أ', kind: 'stock', unit: 'قطعة', price: 2000, priceCurrency: 'USD' });
  l.saveItem({ id: 'b', code: 'B', name: 'مادة ب', kind: 'stock', unit: 'قطعة', price: 2000, priceCurrency: 'USD' });
  return l;
}
const d = '2026-12-10';
const earnedOf = (l: Ledger, id: string) => { const b = accountBalance(l.state, id); return b.credit - b.debit; };
// 137.50 = 10 × 10 + 5 × 8 - خصم سطر 2.50، وخصم آخر الفاتورة 27.50
const draft = { kind: 'purchase' as const, date: d, lines: [{ itemId: 'a', qty: 10, price: 1000 }, { itemId: 'b', qty: 5, price: 800, discount: 250 }], discount: 2750 };

it('off (default): the invoice discount lowers the item costs', () => {
  const l = company();
  const inv = l.postInvoice(draft);
  expect(inv.discountTo).toBeUndefined();
  expect(l.state.stock['a']!.value + l.state.stock['b']!.value).toBe(11000);
});

it('on: the invoice discount is earned income, line discounts stay on the item', () => {
  const l = company();
  l.updateCompany({ print: { ...(l.state.info!.print ?? {}), purchaseDiscountIncome: true } });
  const inv = l.postInvoice(draft);
  expect(inv.total).toBe(11000);
  const acc = l.state.accounts[inv.discountTo!]!;
  expect(acc.name).toBe('الخصم المكتسب');
  expect(acc.type).toBe('revenue');
  // المواد بكلفتها قبل خصم آخر الفاتورة (خصم السطر نازل من «ب»)
  expect(l.state.stock['a']!.value).toBe(10000);
  expect(l.state.stock['b']!.value).toBe(3750);
  expect(earnedOf(l, acc.id)).toBe(2750);
  expect(dailyProfit(l.state, d, d)[0]!.net).toBe(2750);
  const tb = trialBalance(l.state);
  expect(tb.totalDebit).toBe(tb.totalCredit);
  expect(healthCheck(l.state).issues.filter((i) => i.level === 'error')).toEqual([]);
  // التعديل بيضل على نفس الحساب، والإلغاء بيرجّع كل شي
  const edited = l.replaceInvoice(inv.id, { ...draft, discount: 1000 });
  expect(edited.discountTo).toBe(acc.id);
  expect(earnedOf(l, acc.id)).toBe(1000);
  l.voidInvoice(edited.id, d);
  expect(earnedOf(l, acc.id)).toBe(0);
  expect(l.state.stock['a']!.value + l.state.stock['b']!.value).toBe(0);
});

it('a sale cannot use earned discount', () => {
  const l = company();
  l.postInvoice(draft);
  expect(() => l.postInvoice({ kind: 'sale', date: d, lines: [{ itemId: 'a', qty: 1, price: 2000 }], discount: 100, discountTo: '4103' })).toThrow();
});
