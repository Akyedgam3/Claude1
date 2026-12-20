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

  it('حذف المعروضة: آلاف المواد دفعة وحدة (Excel غلط)', () => {
    const { ledger: l, events } = newLedger();
    const n = 19000;
    l.saveItems(Array.from({ length: n }, (_, i) => item(`x${i}`, `X${i}`)));
    l.postOpeningBalances({ date: '2026-12-01', stock: [{ itemId: 'x1', qty: 5, unitCost: 100 }] });
    l.saveItem({ ...item('k', 'K'), kind: 'composite', recipe: [{ itemId: 'x2', qty: 1 }] } as never);
    const before = JSON.stringify(trialBalance(l.state));
    const t = Date.now();
    const r = l.deleteItems(Array.from({ length: n }, (_, i) => `x${i}`));
    expect(Date.now() - t).toBeLessThan(5000);
    expect(r).toEqual({ purged: n - 2, hidden: 1, kept: 1 });
    expect(l.state.items.x0).toBeUndefined();
    expect(l.state.items.x1?.archived).toBe(true); // إلها رصيد: محذوفة ورصيدها بالحسابات
    expect(l.state.items.x2?.archived).toBeFalsy(); // بوصفة مادة باقية
    expect(JSON.stringify(trialBalance(l.state))).toBe(before);
    const re = emptyState();
    for (const e of events) applyEvent(re, structuredClone(e));
    expect(Object.keys(re.items).length).toBe(Object.keys(l.state.items).length);
  });
});
