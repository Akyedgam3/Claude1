import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, METHOD_PERMISSIONS, alertsFor, chartFor, collectionList, defaultTaxes, dueForReminder, remindedWithin } from '../src/core';

// المطالبة الجماعية عالواتساب (طلب زبون): مين متأخر، ومين انطالب قريب

function shop() {
  const events: unknown[] = [];
  const l = new Ledger((e) => events.push(e));
  l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.saveParty({ id: 'late', kind: 'customer', name: 'متأخر بموعد', phone: '0933111222', debtDue: '2026-11-15' });
  l.saveParty({ id: 'inv', kind: 'customer', name: 'فاتورة مستحقة', phone: '0933111333', payDays: 5 });
  l.saveParty({ id: 'ok', kind: 'customer', name: 'لسا بوقتو', phone: '0933111444' });
  l.saveParty({ id: 'nophone', kind: 'customer', name: 'بلا رقم', debtDue: '2026-11-15' });
  l.saveParty({ id: 'paid', kind: 'customer', name: 'مسدّد', phone: '0933111555', debtDue: '2026-11-15' });
  l.saveItem({ id: 'a', code: 'A', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'USD' });
  l.adjustStock({ kind: 'opening', date: '2026-11-01', lines: [{ itemId: 'a', qty: 100, unitCost: 500 }] });
  for (const p of ['late', 'inv', 'ok', 'nophone']) l.postInvoice({ kind: 'sale', date: '2026-11-10', partyId: p, paid: 0, lines: [{ itemId: 'a', qty: p === 'ok' ? 3 : 1, price: 1000 }] });
  l.postInvoice({ kind: 'sale', date: '2026-11-10', partyId: 'paid', paid: 1000, lines: [{ itemId: 'a', qty: 1, price: 1000 }] });
  return { l, events };
}

describe('bulk WhatsApp collection', () => {
  it('lists debtors, late ones first, with why they are late', () => {
    const { l } = shop();
    const rows = collectionList(l.state, '2026-11-20');
    expect(rows.map((r) => r.party.id)).toEqual(['late', 'inv', 'nophone', 'ok']);
    const by = Object.fromEntries(rows.map((r) => [r.party.id, r]));
    expect(by['late']!.lateSince).toBe('2026-11-15');
    expect(by['inv']!.lateSince).toBe('2026-11-15'); // 10/11 + مهلة 5 أيام
    expect(by['ok']!.late).toBe(false);
    expect(by['nophone']!.hasPhone).toBe(false);
    expect(by['paid']).toBeUndefined();
    expect(by['ok']!.amounts).toEqual([['USD', 3000]]);
  });

  it('remembers who was reminded, for a week', () => {
    const { l, events } = shop();
    expect(dueForReminder(l.state, '2026-11-20').map((r) => r.party.id).sort()).toEqual(['inv', 'late']);
    l.markReminded('late', '2026-11-20T09:00:00.000Z');
    expect(events.at(-1)).toMatchObject({ type: 'party.reminded', partyId: 'late' });
    expect(l.state.reminded?.['late']?.at).toBe('2026-11-20T09:00:00.000Z');
    expect(dueForReminder(l.state, '2026-11-20').map((r) => r.party.id)).toEqual(['inv']);
    const row = collectionList(l.state, '2026-11-26').find((r) => r.party.id === 'late')!;
    expect(remindedWithin(row, '2026-11-26')).toBe(true);
    expect(remindedWithin(row, '2026-11-27')).toBe(false);
    expect(dueForReminder(l.state, '2026-11-27').map((r) => r.party.id).sort()).toEqual(['inv', 'late']);
    expect(() => l.markReminded('nobody', '2026-11-20T09:00:00.000Z')).toThrow();
    expect(() => l.markReminded('late', 'yesterday')).toThrow();
  });

  it('alerts when it is time, and anyone who sees debts can mark', () => {
    const { l } = shop();
    const a = alertsFor(l.state, '2026-11-20').find((x) => x.id === 'debts-remind');
    expect(a).toMatchObject({ screen: 'debts', param: 'collect', perm: 'balances.view' });
    expect(a!.title).toContain('2');
    l.markReminded('late', '2026-11-20T09:00:00.000Z');
    l.markReminded('inv', '2026-11-20T09:00:00.000Z');
    expect(alertsFor(l.state, '2026-11-20').find((x) => x.id === 'debts-remind')).toBeUndefined();
    expect(METHOD_PERMISSIONS['markReminded']).toBe('balances.view');
  });
});
