import { describe, expect, it } from 'vitest';
import { applyEvent, emptyState, trialBalance } from '../src/core';
import { newLedger } from './helpers';

const item = (id: string, code: string) => ({ id, code, name: 'مادة ' + code, kind: 'stock' as const, unit: 'قطعة', price: 1000, priceCurrency: 'SYP' });

// «بدنا يطلعلو الملفات اللي استوردها من Excel ويحذف ملف معيّن، مش كلهن»
describe('حذف ملف Excel مستورد', () => {
  it('بيحذف الملف الغلط بس (كمياتو وموادو)، والملف التاني بيضل', () => {
    const { ledger: l, events } = newLedger();
    const good = l.importItems({ name: 'بضاعتي.xlsx', date: '2026-12-01', items: [item('g1', 'G1'), item('g2', 'G2')], stock: [{ itemId: 'g1', qty: 4, unitCost: 500 }] });
    const before = JSON.stringify(trialBalance(l.state));
    const n = 19000;
    const bad = l.importItems({
      name: 'غلط.xlsx',
      date: '2026-12-02',
      items: Array.from({ length: n }, (_, i) => item(`b${i}`, `B${i}`)),
      stock: Array.from({ length: n }, (_, i) => ({ itemId: `b${i}`, qty: 2, unitCost: 100 })),
    });
    expect(l.state.adjustments.find((a) => a.id === bad.adjustmentId)?.memo).toBe('استيراد: غلط.xlsx');
    const t = Date.now();
    const r = l.undoImport(bad.id, '2026-12-03');
    expect(Date.now() - t).toBeLessThan(10000);
    expect(r).toEqual({ removed: n, kept: 0 });
    expect(l.state.items.b0?.archived).toBe(true);
    expect(l.state.stock.b0?.totalQty ?? 0).toBe(0);
    expect(l.state.imports?.[bad.id]?.undone?.removed).toBe(n);
    // الملف المنيح ما تأثر، والحسابات رجعت متل قبل الملف الغلط
    expect(l.state.items.g1?.archived).toBeFalsy();
    expect(l.state.stock.g1?.totalQty).toBe(4);
    expect(l.state.imports?.[good.id]?.undone).toBeUndefined();
    expect(JSON.stringify(trialBalance(l.state))).toBe(before);
    expect(() => l.undoImport(bad.id, '2026-12-03')).toThrow('انحذف من قبل');
    const re = emptyState();
    for (const e of events) applyEvent(re, structuredClone(e));
    expect(re.imports?.[bad.id]?.undone).toBeTruthy();
    expect(Object.keys(re.items).length).toBe(Object.keys(l.state.items).length);
  });

  it('ملف بلا كميات: موادو بتنمسح نهائياً، والمادة اللي انشغل عليها بتضل', () => {
    const { ledger: l } = newLedger();
    const imp = l.importItems({ name: 'اسعار.xlsx', date: '2026-12-01', items: [item('a', 'A'), item('b', 'B')] });
    l.postInvoice({ kind: 'purchase', date: '2026-12-02', paid: 500, lines: [{ itemId: 'b', qty: 1, price: 500 }] });
    expect(l.undoImport(imp.id, '2026-12-03')).toEqual({ removed: 1, kept: 1 });
    expect(l.state.items.a).toBeUndefined();
    expect(l.state.items.b?.archived).toBeFalsy();
  });

  it('ما بينحذف إذا كميات منو انباعت', () => {
    const { ledger: l } = newLedger();
    const imp = l.importItems({ name: 'x.xlsx', date: '2026-12-01', items: [item('a', 'A')], stock: [{ itemId: 'a', qty: 1, unitCost: 500 }] });
    l.postInvoice({ kind: 'sale', date: '2026-12-02', paid: 1000, lines: [{ itemId: 'a', qty: 1, price: 1000 }] });
    expect(() => l.undoImport(imp.id, '2026-12-03')).toThrow('ما بينحذف');
    expect(l.state.items.a?.archived).toBeFalsy();
  });

  it('استيراد قديم (قبل حفظ الملفات): من سجل الجرد على عملية بضاعة أول المدة', () => {
    const { ledger: l } = newLedger();
    l.saveItems([item('old', 'O'), item('n1', 'N1'), item('n2', 'N2')]);
    l.postInvoice({ kind: 'purchase', date: '2026-11-01', paid: 500, lines: [{ itemId: 'old', qty: 1, price: 500 }] });
    l.postInvoice({ kind: 'sale', date: '2026-11-02', paid: 900, lines: [{ itemId: 'old', qty: 1, price: 900 }] });
    const adj = l.postOpeningBalances({ date: '2026-12-01', stock: [{ itemId: 'old', qty: 3, unitCost: 500 }, { itemId: 'n1', qty: 2, unitCost: 100 }, { itemId: 'n2', qty: 2, unitCost: 100 }] }).adjustment!;
    expect(l.undoOpening(adj.id, '2026-12-02')).toEqual({ removed: 2, kept: 1 });
    expect(l.state.items.old?.archived).toBeFalsy(); // مادة إلها شغل قبل: بتضل، بس كميتها انلغت
    expect(l.state.stock.old?.totalQty).toBe(0);
    expect(l.state.items.n1?.archived).toBe(true);
  });
});
