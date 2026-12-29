import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, SYSTEM_ACCOUNTS, accountBalance, chartFor, dailyProfit, defaultTaxes, employeeMoves, healthCheck, incomeStatement, invoiceProfit, partyBalance, trialBalance } from '../src/core';
import { costPlan } from '../src/core/recost';

// طلب زبون (حلويات): شراء عدد وآلات أو سيارة على الأصول الثابتة، شحن البضاعة للمحافظات على فاتورة المبيع
// مصروف بينطرح من ربحها، وتعديل راتب مدفوع لموظف.
const D = '2026-12-29';
function shop() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'معمل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.saveParty({ id: 's', kind: 'supplier', name: 'المورد' });
  l.saveParty({ id: 'ship', kind: 'supplier', name: 'شركة الشحن' });
  l.saveParty({ id: 'c', kind: 'customer', name: 'زبون حلب' });
  l.saveItem({ id: 'a', code: 'A', name: 'علبة حلو', kind: 'stock', unit: 'علبة', price: 1000, priceCurrency: 'USD' });
  l.postInvoice({ kind: 'purchase', date: D, partyId: 's', lines: [{ itemId: 'a', qty: 100, price: 400 }] });
  return l;
}
const ok = (l: Ledger) => {
  const tb = trialBalance(l.state);
  expect(tb.totalDebit).toBe(tb.totalCredit);
  expect(costPlan(l.state).lines).toHaveLength(0);
  expect(healthCheck(l.state).issues.filter((i) => i.level === 'error')).toEqual([]);
};

describe('purchase line on a fixed asset account', () => {
  it('tools for the factory go to 1202, a car to 1203, the rest stays misc expenses', () => {
    const l = shop();
    const inv = l.postInvoice({ kind: 'purchase', date: D, partyId: 's', lines: [
      { description: 'عدد وآلات للمعمل', qty: 122, price: 250, accountId: '1202' },
      { description: 'سيارة توزيع', qty: 1, price: 500000, accountId: '1203' },
      { description: 'ضيافة', qty: 1, price: 1000 },
    ] });
    expect(inv.lines.map((x) => x.accountId)).toEqual(['1202', '1203', undefined]);
    expect(accountBalance(l.state, '1202').balance).toBe(30500);
    expect(accountBalance(l.state, '1203').balance).toBe(500000);
    expect(accountBalance(l.state, SYSTEM_ACCOUNTS.miscExpenses).balance).toBe(1000);
    expect(partyBalance(l.state, 's').base).toBe(-(40000 + 30500 + 500000 + 1000));
    ok(l);
  });
  it('rejects cash boxes, groups and revenue accounts, and stock items', () => {
    const l = shop();
    for (const acc of ['1101', '12', '4101', '2101'])
      expect(() => l.postInvoice({ kind: 'purchase', date: D, partyId: 's', lines: [{ description: 'x', qty: 1, price: 100, accountId: acc }] })).toThrow();
    expect(() => l.postInvoice({ kind: 'purchase', date: D, partyId: 's', lines: [{ itemId: 'a', qty: 1, price: 100, accountId: '1202' }] })).toThrow();
    expect(() => l.postInvoice({ kind: 'sale', date: D, partyId: 'c', lines: [{ description: 'x', qty: 1, price: 100, accountId: '1202' }] })).toThrow();
  });
});

describe('extra costs on a sale invoice', () => {
  it('shipping to another city: expense on its account, out of the box or owed to the shipper, off the invoice profit', () => {
    const l = shop();
    const sale = l.postInvoice({ kind: 'sale', date: D, partyId: 'c', lines: [{ itemId: 'a', qty: 10, price: 1000 }], extras: [
      { amount: 700, split: 'value', pay: 'cash', cashAccountId: '1101', accountId: '5206', memo: 'شحن لحلب' },
      { amount: 300, split: 'value', pay: 'party', partyId: 'ship', accountId: '5206' },
    ] });
    expect(partyBalance(l.state, 'c').base).toBe(10000); // الزبون عليه البضاعة بس
    expect(partyBalance(l.state, 'ship').base).toBe(-300);
    expect(accountBalance(l.state, '5206').balance).toBe(1000);
    expect(accountBalance(l.state, '1101').balance).toBe(-700);
    expect(sale.lines[0]!.cost).toBe(4000); // تكلفة البضاعة ما تغيّرت
    expect(invoiceProfit(l.state, sale)).toMatchObject({ revenue: 10000, cost: 5000, profit: 5000 });
    expect(incomeStatement(l.state, { from: D, to: D }).netProfit).toBe(5000);
    expect(dailyProfit(l.state, D, D)[0]!.net).toBe(5000);
    expect(sale.extras![0]).toMatchObject({ accountId: '5206' });
    ok(l);
    // تعديل الفاتورة بيحافظ عليها، وإلغاؤها بيلغيها
    l.voidInvoice(sale.id, D);
    expect(accountBalance(l.state, '5206').balance).toBe(0);
    ok(l);
  });
  it('needs an expense account and never the supplier option', () => {
    const l = shop();
    expect(() => l.postInvoice({ kind: 'sale', date: D, partyId: 'c', lines: [{ itemId: 'a', qty: 1, price: 1000 }], extras: [{ amount: 100, split: 'value', pay: 'cash', cashAccountId: '1101' }] })).toThrow();
    expect(() => l.postInvoice({ kind: 'sale', date: D, partyId: 'c', lines: [{ itemId: 'a', qty: 1, price: 1000 }], extras: [{ amount: 100, split: 'value', pay: 'supplier', accountId: '5206' }] })).toThrow();
    expect(() => l.postInvoice({ kind: 'sale', date: D, partyId: 'c', lines: [{ itemId: 'a', qty: 1, price: 1000 }], extras: [{ amount: 100, split: 'value', pay: 'cash', cashAccountId: '1101', accountId: '5101' }] })).toThrow();
  });
});

describe('edit an employee move', () => {
  it('a paid salary changes amount and date, same box, the old one voided', () => {
    const l = shop();
    l.saveEmployee({ id: 'e', name: 'براء', salary: 20000, payPeriod: 'monthly', active: true } as never);
    const pay = l.employeeMove({ employeeId: 'e', kind: 'payment', amount: 1500, date: '2026-12-24', cashAccountId: '1101' });
    const box0 = accountBalance(l.state, '1101').balance;
    l.editEmployeeMove(pay.id, { amount: 2500, date: '2026-12-25', memo: 'دفعة' });
    expect(accountBalance(l.state, '1101').balance).toBe(box0 - 1000);
    const moves = employeeMoves(l.state, 'e');
    expect(moves.filter((m) => !m.voided).map((m) => [m.kind, m.amount, m.date])).toEqual([['payment', 2500, '2026-12-25']]);
    expect(() => l.editEmployeeMove(pay.id, { amount: 100, date: D })).toThrow();
    ok(l);
  });
});
