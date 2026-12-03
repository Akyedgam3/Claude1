import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, SYSTEM_ACCOUNTS, accountBalance, chartFor, defaultTaxes, partyBalance, partyDebts, trialBalance } from '../src/core';

// التعديل بكل الأقسام: سند، دين، قيد يدوي، عملية مخزون — بيلغي القديم بتاريخه وبيسجّل الجديد، وما بيخرب شي إذا فشل

const D = '2026-11-10';
function shop() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.saveParty({ id: 'c', kind: 'customer', name: 'زبون' });
  l.saveParty({ id: 'd', kind: 'customer', name: 'زبون تاني' });
  l.saveItem({ id: 'a', code: 'A', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'USD' });
  return l;
}
const balanced = (l: Ledger) => {
  const tb = trialBalance(l.state);
  expect(tb.totalDebit).toBe(tb.totalCredit);
  expect(accountBalance(l.state, SYSTEM_ACCOUNTS.inventory).balance).toBe(Object.values(l.state.stock).reduce((s, x) => s + x.value, 0));
};

describe('edit everything', () => {
  it('voucher: amount and person change, the number stays', () => {
    const l = shop();
    const v = l.postVoucher({ kind: 'receipt', date: D, amount: 500, partyId: 'c', memo: 'دفعة' });
    const e = l.editVoucher(v.id, { kind: 'receipt', date: D, amount: 700, partyId: 'd', memo: 'دفعة مصحّحة' });
    expect(partyBalance(l.state, 'c').base).toBe(0);
    expect(partyBalance(l.state, 'd').base).toBe(-700);
    expect(e.memo).toMatch(/سند قبض رقم 1:/);
    expect(() => l.editVoucher(v.id, { kind: 'receipt', date: D, amount: 1, partyId: 'c', memo: 'x' })).toThrow(/ملغاة/);
    balanced(l);
  });

  it('a failed edit changes nothing', () => {
    const l = shop();
    const v = l.postVoucher({ kind: 'receipt', date: D, amount: 500, partyId: 'c', memo: 'دفعة' });
    const n = l.state.entries.length;
    expect(() => l.editVoucher(v.id, { kind: 'receipt', date: D, amount: 0, partyId: 'c', memo: 'x' })).toThrow();
    expect(l.state.entries.length).toBe(n);
    expect(l.state.voided[v.id]).toBeUndefined();
  });

  it('debt and manual entry', () => {
    const l = shop();
    const debt = l.postDebt({ direction: 'owed', partyId: 'c', date: D, amount: 300, reason: 'old' });
    l.editDebt(debt.id, { direction: 'owed', partyId: 'c', date: D, amount: 450, reason: 'old' });
    expect(partyBalance(l.state, 'c').base).toBe(450);
    const m = l.postEntry({ date: D, memo: 'قيد', lines: [{ accountId: '5209', debit: 100 }, { accountId: '1101', credit: 100 }], source: { type: 'manual', id: 'm1' } });
    l.editEntry(m.id, { date: D, memo: 'قيد مصحّح', lines: [{ accountId: '5209', debit: 120 }, { accountId: '1101', credit: 120 }] });
    expect(accountBalance(l.state, '5209').balance).toBe(120);
    balanced(l);
  });

  it('stock adjustment: opening quantity and cost corrected', () => {
    const l = shop();
    const a = l.adjustStock({ kind: 'opening', date: D, lines: [{ itemId: 'a', qty: 10, unitCost: 600 }] });
    l.editAdjustment(a.id, { kind: 'opening', date: D, lines: [{ itemId: 'a', qty: 12, unitCost: 500 }] });
    expect(l.state.stock['a']).toMatchObject({ totalQty: 12, value: 6000 });
    balanced(l);
  });

  // فيديو زبون: «بضاعة أول المدة» فيها زيت 800مل كمية 1 وانباع، وتعديل أي سطر تاني كان ينرفض «فات منها 1 وهلق موجود 0»
  it('editing an opening operation works when one of its items is sold out', () => {
    const l = shop();
    l.saveItem({ id: 'b', code: 'B', name: 'زيت نورا 800مل', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'USD' });
    const a = l.adjustStock({ kind: 'opening', date: D, lines: [{ itemId: 'a', qty: 10, unitCost: 600 }, { itemId: 'b', qty: 1, unitCost: 300 }] });
    l.postInvoice({ kind: 'sale', date: D, paid: 1000, lines: [{ itemId: 'b', qty: 1, price: 1000 }] });
    expect(l.state.stock['b']!.totalQty).toBe(0);
    // تعديل كمية وسعر المادة التانية: بيمشي
    l.editAdjustment(a.id, { kind: 'opening', date: D, lines: [{ itemId: 'a', qty: 12, unitCost: 550 }, { itemId: 'b', qty: 1, unitCost: 300 }] });
    expect(l.state.stock['a']).toMatchObject({ totalQty: 12, value: 6600 });
    expect(l.state.stock['b']!.totalQty).toBe(0);
    balanced(l);
    // تنقيص المادة اللي انباعت لتحت المباع: بينرفض برسالة واضحة، وما بيتغيّر شي
    const a2 = l.state.adjustments.filter((x) => !x.voidOf).at(-1)!;
    expect(() => l.editAdjustment(a2.id, { kind: 'opening', date: D, lines: [{ itemId: 'a', qty: 12, unitCost: 550 }] })).toThrow(/ما بيصير تنقّص «زيت نورا 800مل»/);
    expect(l.state.stock['a']!.totalQty).toBe(12);
    // زيادة المادة اللي انباعت: بيمشي
    l.editAdjustment(a2.id, { kind: 'opening', date: D, lines: [{ itemId: 'a', qty: 12, unitCost: 550 }, { itemId: 'b', qty: 3, unitCost: 300 }] });
    expect(l.state.stock['b']!.totalQty).toBe(2);
    balanced(l);
  });

  // تقرير 2.0.14 (P14): «قبض دفعة» من جوّا فاتورة 12 كانت تنحسب على فاتورة 10 الأقدم
  it('a payment taken from inside an invoice settles that invoice first', () => {
    const l = shop();
    l.adjustStock({ kind: 'opening', date: D, lines: [{ itemId: 'a', qty: 100, unitCost: 100 }] });
    const i10 = l.postInvoice({ kind: 'sale', date: D, partyId: 'c', paid: 0, lines: [{ itemId: 'a', qty: 15, price: 1000 }] });
    const i12 = l.postInvoice({ kind: 'sale', date: D, partyId: 'c', paid: 20000, lines: [{ itemId: 'a', qty: 64, price: 1000 }] });
    const rem = (id: string) => Math.abs(partyDebts(l.state, 'c')[0]!.movements.find((m) => m.entryId === id)!.remaining);
    l.settleDebt({ direction: 'in', partyId: 'c', date: D, amount: 10000, appliesTo: i12.entryId });
    expect(rem(i12.entryId)).toBe(34000);
    expect(rem(i10.entryId)).toBe(15000);
    // دفعة عادية (بدون فاتورة) بتروح عالأقدم متل قبل
    l.settleDebt({ direction: 'in', partyId: 'c', date: D, amount: 5000 });
    expect(rem(i10.entryId)).toBe(10000);
    expect(rem(i12.entryId)).toBe(34000);
    // دفعة أكبر من الفاتورة: الزيادة عالأقدم
    l.settleDebt({ direction: 'in', partyId: 'c', date: D, amount: 40000, appliesTo: i12.entryId });
    expect(rem(i12.entryId)).toBe(0);
    expect(rem(i10.entryId)).toBe(4000);
    balanced(l);
  });

  // تقرير 2.0.14 (P29): قفل اليوم كان يوقف البيع وما بينفك
  it('a locked period can be unlocked, but never before a year close', () => {
    const l = shop();
    l.adjustStock({ kind: 'opening', date: '2025-06-01', lines: [{ itemId: 'a', qty: 10, unitCost: 100 }] });
    l.lockPeriod(D);
    expect(() => l.postInvoice({ kind: 'sale', date: D, paid: 1000, lines: [{ itemId: 'a', qty: 1, price: 1000 }] })).toThrow(/مقفلة/);
    l.unlockPeriod();
    expect(l.state.info!.lockedUntil).toBeUndefined();
    l.postInvoice({ kind: 'sale', date: D, paid: 1000, lines: [{ itemId: 'a', qty: 1, price: 1000 }] });
    // بعد إقفال سنة (فيها مبيعات): الفك بيوقف عند تاريخ الإقفال
    l.postInvoice({ kind: 'sale', date: '2025-07-01', paid: 1000, lines: [{ itemId: 'a', qty: 1, price: 1000 }] });
    l.closeYear('2025-12-31');
    l.lockPeriod(D);
    l.unlockPeriod();
    expect(l.state.info!.lockedUntil).toBe('2025-12-31');
    expect(() => l.unlockPeriod('2025-06-01')).toThrow(/إقفال السنة|مقفول/);
    balanced(l);
  });
});

// دليل الحسابات: حذف حساب ما انستعمل، والمستعمل بيضل بالأرشفة
const SYS_ACC = SYSTEM_ACCOUNTS;
describe('chart of accounts: delete an unused account', () => {
  it('deletes a new unused account, refuses system, parents and used ones', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    const parent = Object.values(l.state.accounts).find((a) => a.isGroup && a.type === 'expense')!;
    l.saveAccount({ id: '59991', name: 'مصروف غلط', type: 'expense', parentId: parent.id, isGroup: false, currency: null });
    l.deleteAccount('59991');
    expect(l.state.accounts['59991']).toBeUndefined();
    expect(() => l.deleteAccount(SYS_ACC.cash)).toThrow(/أساسي/);
    expect(() => l.deleteAccount(parent.id)).toThrow(/فرعية|أساسي/);
    l.saveAccount({ id: '59992', name: 'إيجار', type: 'expense', parentId: parent.id, isGroup: false, currency: null });
    l.postVoucher({ kind: 'payment', date: '2026-11-01', amount: 1000, currency: 'SYP', accountId: '59992', cashAccountId: SYS_ACC.cash, memo: 'إيجار' } as never);
    expect(() => l.deleteAccount('59992')).toThrow(/انستعمل/);
  });

  it('production: void puts raw materials back, edit = void + new, sold output blocks it', () => {
    const l = shop();
    const W = Object.keys(l.state.warehouses)[0]!;
    l.saveItem({ id: 'raw', code: 'R', name: 'طحين', kind: 'stock', unit: 'كيلو', price: 0, priceCurrency: 'USD' });
    l.saveItem({ id: 'bread', code: 'B', name: 'خبز', kind: 'stock', unit: 'ربطة', price: 300, priceCurrency: 'USD', recipe: [{ itemId: 'raw', qty: 2 }] });
    l.adjustStock({ kind: 'opening', date: D, warehouseId: W, lines: [{ itemId: 'raw', qty: 20, unitCost: 100 }] });
    const p = l.postProduction({ date: D, outputs: [{ itemId: 'bread', qty: 5 }] });
    expect(l.state.stock['raw']!.totalQty).toBe(10);
    expect(l.state.stock['bread']!.totalQty).toBe(5);
    const p2 = l.editProduction(p.id, { date: D, outputs: [{ itemId: 'bread', qty: 3 }] });
    expect(p2.number).toBe(p.number);
    expect(p2.replaces).toBe(p.id);
    expect(l.state.productions.find((x) => x.id === p.id)!.voided).toBeTruthy();
    expect(l.state.stock['raw']!.totalQty).toBe(14);
    expect(l.state.stock['bread']!.totalQty).toBe(3);
    balanced(l);
    l.postInvoice({ kind: 'sale', date: D, partyId: 'c', currency: 'USD', paid: 0, lines: [{ itemId: 'bread', qty: 2, price: 300 }] } as never);
    expect(() => l.voidProduction(p2.id)).toThrow();
    expect(() => l.voidProduction(p.id)).toThrow(/ملغاة/);
    expect(l.recalculateCosts()).toBe(0);
    balanced(l);
  });

  // زبون (حلويات): فاتورة شراء فيها سكر بصلاحية انصرف منه بالإنتاج، وتعديل كمية الغاز كان ينرفض «الكمية المتوفرة من سكر»
  it('purchase edit: a batch item used in production does not block changing another line', () => {
    const l = shop();
    l.saveParty({ id: 's', kind: 'supplier', name: 'الرشيد' });
    l.saveItem({ id: 'sugar', code: 'S', name: 'سكر', kind: 'stock', unit: 'كيلو', price: 0, priceCurrency: 'USD', trackExpiry: true });
    l.saveItem({ id: 'gas', code: 'G', name: 'غاز', kind: 'stock', unit: 'كيلو', price: 0, priceCurrency: 'USD' });
    l.saveItem({ id: 'jelly', code: 'J', name: 'جليبون', kind: 'stock', unit: 'قطعة', price: 500, priceCurrency: 'USD', recipe: [{ itemId: 'sugar', qty: 2 }, { itemId: 'gas', qty: 0.1 }] });
    const line = (gas: number, sugar = 50) => [{ itemId: 'sugar', qty: sugar, price: 100, expiry: '2027-06-01' }, { itemId: 'gas', qty: gas, price: 1600 }];
    const inv = l.postInvoice({ kind: 'purchase', date: D, partyId: 's', paid: 0, lines: line(1) } as never);
    l.postProduction({ date: D, outputs: [{ itemId: 'jelly', qty: 5 }] });
    const r = l.replaceInvoice(inv.id, { kind: 'purchase', date: D, partyId: 's', paid: 0, lines: line(3) } as never);
    expect(r.number).toBe(inv.number);
    expect(l.state.stock['gas']!.totalQty).toBeCloseTo(2.5);
    expect(l.state.stock['sugar']!.totalQty).toBe(40);
    expect(Object.values(l.state.stock['sugar']!.batches!).map((b) => b.qty)).toEqual([40]);
    expect(l.recalculateCosts()).toBe(0);
    balanced(l);
    // تنقيص السكر نفسه (مادة بدفعات) لسا بدو مرتجع شراء
    expect(() => l.replaceInvoice(r.id, { kind: 'purchase', date: D, partyId: 's', paid: 0, lines: line(3, 5) } as never)).toThrow(/سكر/);
    expect(l.state.stock['sugar']!.totalQty).toBe(40);
  });

  it('records: unused employee/partner/warehouse/user delete, used ones refuse', () => {
    const l = shop();
    l.saveEmployee({ id: 'e1', name: 'موظف غلط', salary: 0, payPeriod: 'monthly' } as never);
    l.deleteEmployee('e1');
    expect(l.state.employees?.['e1']).toBeUndefined();
    l.saveWarehouse({ id: 'w2', name: 'مستودع تاني' } as never);
    l.deleteWarehouse('w2');
    expect(l.state.warehouses['w2']).toBeUndefined();
    expect(() => l.deleteWarehouse(Object.keys(l.state.warehouses)[0]!)).toThrow(/واحد/);
    l.saveUser({ id: 'u1', username: 'admin', displayName: 'المالك', role: 'owner', active: true });
    l.saveUser({ id: 'u2', username: 'samer', displayName: 'سامر', role: 'cashier', active: true });
    l.deleteUser('u2');
    expect(l.state.users['u2']).toBeUndefined();
    const owner = Object.values(l.state.users).find((u) => u.role === 'owner');
    if (owner) expect(() => l.deleteUser(owner.id)).toThrow(/المالك/);
    l.saveEmployee({ id: 'e2', name: 'موظف', salary: 1000, payPeriod: 'monthly' } as never);
    l.employeeMove({ employeeId: 'e2', kind: 'advance', date: D, amount: 100 } as never);
    expect(() => l.deleteEmployee('e2')).toThrow(/حركات/);
  });
});
