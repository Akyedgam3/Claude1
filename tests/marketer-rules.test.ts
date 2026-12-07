import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, applyEvent, chartFor, defaultTaxes, emptyState, partyBalance, trialBalance } from '../src/core';
import type { CompanyEvent as LedgerEvent } from '../src/core/types';
import { METHOD_PERMISSIONS } from '../src/core/permissions';

// طلب زبون: «ندفع عمولة عن فواتير محددة، أو عن المدفوعة بس، أو نوقف العمولة عن زباين معينين حتى لو مدفوعة»
let events: LedgerEvent[] = [];
function shop() {
  events = [];
  const l = new Ledger((e) => events.push(structuredClone(e)));
  l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.saveParty({ id: 'ahmad', kind: 'supplier', name: 'أحمد', marketerRate: 10, commissionMode: 'total' });
  l.saveParty({ id: 'mhmd', kind: 'customer', name: 'محمد' });
  l.saveParty({ id: 'ali', kind: 'customer', name: 'علي' });
  return l;
}
const sale = (l: Ledger, partyId: string, date: string, total: number, paid: number) =>
  l.postInvoice({ kind: 'sale', date, partyId, currency: 'USD', lines: [{ itemId: null, description: 'خدمة', qty: 1, price: total }], paid, marketerId: 'ahmad' });
const owed = (l: Ledger) => 0 - partyBalance(l.state, 'ahmad').base || 0;

describe('marketer commission rules', () => {
  it('turns the commission off and back on for one invoice', () => {
    const l = shop();
    const a = sale(l, 'mhmd', '2026-11-01', 10000, 10000);
    sale(l, 'mhmd', '2026-11-02', 20000, 20000);
    expect(owed(l)).toBe(3000);
    expect(l.setInvoiceCommission(a.id, false, '2026-11-05')).toBe(1);
    expect(owed(l)).toBe(2000);
    expect(l.state.commissionOff?.[a.id]).toBe(true);
    expect(l.setInvoiceCommission(a.id, false, '2026-11-05')).toBe(0);
    // تعديل الفاتورة بيحافظ على «بدون عمولة»
    const ed = l.replaceInvoice(a.id, { kind: 'sale', date: '2026-11-01', partyId: 'mhmd', currency: 'USD', lines: [{ itemId: null, description: 'خدمة', qty: 2, price: 10000 }], paid: 20000, marketerId: 'ahmad' });
    expect(l.state.commissionOff?.[ed.id]).toBe(true);
    expect(owed(l)).toBe(2000);
    l.setInvoiceCommission(ed.id, true, '2026-11-06');
    expect(owed(l)).toBe(4000);
    // إعادة البناء من الأحداث بتعطي نفس الحالة
    const replay = emptyState();
    for (const e of events) applyEvent(replay, structuredClone(e));
    expect(replay.commissionOff).toEqual(l.state.commissionOff);
    expect(trialBalance(replay).totalDebit).toBe(trialBalance(l.state).totalDebit);
  });

  it('stops commission for a customer from a date, even on paid invoices', () => {
    const l = shop();
    sale(l, 'ali', '2026-11-01', 10000, 10000);
    l.saveParty({ ...l.state.parties.ahmad!, commissionStops: { ali: '2026-11-03' } });
    sale(l, 'ali', '2026-11-04', 10000, 10000);
    sale(l, 'mhmd', '2026-11-04', 10000, 10000);
    expect(owed(l)).toBe(2000); // القديمة لعلي + محمد
    // التاريخ لورا: القديمة كمان بتنشال
    l.saveParty({ ...l.state.parties.ahmad!, commissionStops: { ali: '2026-10-01' } });
    expect(l.resyncMarketer('ahmad', '2026-11-05', ['ali'])).toBe(1);
    expect(owed(l)).toBe(1000);
    l.saveParty({ ...l.state.parties.ahmad!, commissionStops: undefined });
    expect(l.resyncMarketer('ahmad', '2026-11-05')).toBe(2);
    expect(owed(l)).toBe(3000);
  });

  it('commission only on what the customer paid, following vouchers and their voiding', () => {
    const l = shop();
    l.saveParty({ ...l.state.parties.ahmad!, commissionOnPaid: true });
    const inv = sale(l, 'mhmd', '2026-11-01', 10000, 0);
    l.syncPaidCommissions();
    expect(owed(l)).toBe(0);
    const v = l.postVoucher({ kind: 'receipt', date: '2026-11-02', amount: 4000, partyId: 'mhmd', memo: 'دفعة' });
    l.syncPaidCommissions();
    expect(owed(l)).toBe(400);
    l.postVoucher({ kind: 'receipt', date: '2026-11-03', amount: 6000, partyId: 'mhmd', memo: 'دفعة' });
    l.syncPaidCommissions();
    expect(owed(l)).toBe(1000);
    l.voidEntry(v.id, '2026-11-04');
    l.syncPaidCommissions();
    expect(owed(l)).toBe(600);
    // نقدي كامل = عمولة كاملة فوراً
    sale(l, 'ali', '2026-11-05', 5000, 5000);
    l.syncPaidCommissions();
    expect(owed(l)).toBe(1100);
    l.deleteInvoice(inv.id, '2026-11-06');
    l.syncPaidCommissions();
    expect(owed(l)).toBe(500);
  });

  it('new methods need the vouchers permission', () => {
    for (const m of ['setInvoiceCommission', 'resyncMarketer', 'syncPaidCommissions']) expect(METHOD_PERMISSIONS[m]).toBe('vouchers.create');
  });
});
