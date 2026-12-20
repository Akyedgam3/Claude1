import { describe, expect, it } from 'vitest';
import { applyEvent, emptyState, trialBalance } from '../src/core';
import { newLedger } from './helpers';

const item = (id: string, code: string) => ({ id, code, name: 'مادة ' + code, kind: 'stock' as const, unit: 'قطعة', price: 1000, priceCurrency: 'SYP' });

describe('حذف نهائي للمواد', () => {
  it('بيمسح المادة اللي ما إلها حركات بس، وإعادة البناء بتطابق', () => {
    const { ledger: l, events } = newLedger();
    l.saveItem(item('a', 'A'));
    l.saveItem(item('b', 'B'));
    l.saveItem({ ...item('c', 'C'), kind: 'composite', recipe: [{ itemId: 'b', qty: 1 }] } as never);
    l.saveItem(item('d', 'D'));
    l.postInvoice({ kind: 'purchase', date: '2026-12-01', paid: 500, lines: [{ itemId: 'a', qty: 1, price: 500 }] });
    l.postInvoice({ kind: 'sale', date: '2026-12-01', paid: 1000, lines: [{ itemId: 'a', qty: 1, price: 1000 }] });
    const before = JSON.stringify(trialBalance(l.state));
    l.deleteItem('d');
    const r = l.purgeUnusedItems(['a', 'b', 'd']);
    expect(r).toEqual({ deleted: 1, kept: 2 });
    expect(l.state.items.d).toBeUndefined();
    expect(l.state.items.a && l.state.items.b).toBeTruthy();
    expect(JSON.stringify(trialBalance(l.state))).toBe(before);
    l.saveItem(item('e', 'D')); // الرمز صار حر
    const re = emptyState();
    for (const e of events) applyEvent(re, structuredClone(e));
    expect(Object.keys(re.items).sort()).toEqual(Object.keys(l.state.items).sort());
  });
});
