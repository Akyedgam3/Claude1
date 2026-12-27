import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes } from '../src/core';
import { partyBalance } from '../src/core/reports';

function shop() {
  const events: unknown[] = [];
  const l = new Ledger((e) => events.push(e));
  l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.setRate({ date: '2026-01-01', currency: 'USD', kind: 'market', rate: 120 });
  return l;
}
const d = '2026-12-27';
const find = (l: Ledger, name: string) => Object.values(l.state.parties).find((p) => p.name === name)!;

describe('importParties', () => {
  it('adds new names with an old debt and updates existing ones without touching their balance', () => {
    const l = shop();
    l.saveParty({ id: 'p1', kind: 'customer', name: 'أبو خالد' });
    const r = l.importParties(
      [
        { name: 'أبو خالد', phone: '0933', kind: 'supplier', balance: 50000 },
        { name: 'محمد', phone: '0944', balance: 120000 },
        { name: 'مستودع الشام', kind: 'supplier', balance: -300000 },
        { name: 'سامر', balance: 1500, currency: 'USD' },
      ],
      d,
    );
    expect(r).toEqual({ added: 3, updated: 1, balances: 3 });
    expect(l.state.parties.p1).toMatchObject({ phone: '0933', kind: 'both' });
    expect(partyBalance(l.state, 'p1').base).toBe(0);
    expect(partyBalance(l.state, find(l, 'محمد').id).base).toBe(120000);
    expect(partyBalance(l.state, find(l, 'مستودع الشام').id).base).toBe(-300000);
    expect(partyBalance(l.state, find(l, 'سامر').id).byCurrency.USD).toBe(1500);
    // نفس الملف مرة تانية: ما في ديون مكرّرة
    expect(l.importParties([{ name: 'محمد', balance: 120000 }], d)).toEqual({ added: 0, updated: 1, balances: 0 });
    expect(partyBalance(l.state, find(l, 'محمد').id).base).toBe(120000);
  });

  it('is all or nothing', () => {
    const l = shop();
    expect(() => l.importParties([{ name: 'أ', balance: 100 }, { name: 'ب', balance: 5, currency: 'XXX' }], d)).toThrow(/XXX/);
    expect(Object.keys(l.state.parties)).toHaveLength(0);
    expect(l.state.entries).toHaveLength(0);
  });
});

describe('setInvoiceStart', () => {
  it('next sale number starts where the shop wants, never below the last one', () => {
    const l = shop();
    l.saveItem({ id: 's', code: '1', name: 'خدمة', kind: 'service', unit: 'مرة', price: 100, priceCurrency: 'SYP' });
    l.setInvoiceStart('sale', 1000);
    expect(l.postInvoice({ kind: 'sale', date: d, lines: [{ itemId: 's', qty: 1, price: 100 }] }).number).toBe(1000);
    expect(l.postInvoice({ kind: 'sale', date: d, lines: [{ itemId: 's', qty: 1, price: 100 }] }).number).toBe(1001);
    expect(() => l.setInvoiceStart('sale', 1001)).toThrow(/1001/);
    expect(l.postInvoice({ kind: 'purchase', date: d, lines: [{ itemId: 's', qty: 1, price: 100 }] }).number).toBe(1);
  });
});
