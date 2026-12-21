import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes, fullStatement } from '../src/core';

// زبون: «قسم خاص للأجهزة المستعملة: لما يشتري بينقص من الصندوق اللي بيحددو بس ما بينزل عالمواد»
describe('used devices', () => {
  it('buys from the chosen box as its own hidden item and sells with exact profit', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'محل', activity: 'mobile', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('mobile'), defaultTaxes());
    l.saveAccount({ id: '1190', code: '1190', name: 'شام كاش', type: 'asset', parentId: '11', currency: 'USD' } as never);
    const a = l.buyUsedDevice({ date: '2026-12-01', model: 'A52', serial: '351234', condition: 'نظيف', seller: 'أبو علي', cost: 10000, price: 15000, cashAccountId: '1190' });
    const b = l.buyUsedDevice({ date: '2026-12-01', model: 'A52', cost: 8000 });
    expect(a.item.used).toBe(true);
    expect(a.item.code).not.toBe(b.item.code);
    expect(a.item.attributes?.['الحالة']).toBe('نظيف');
    expect(l.state.stock[a.item.id]!.serials?.['351234']).toBeTruthy();
    expect(a.invoice.paid).toBe(10000);
    expect(a.invoice.cashAccountId ?? '').toBe('1190');
    const box = fullStatement(l.state, { kind: 'account', id: '1190' });
    expect(box.closing).toBe(-10000);
    const sale = l.postInvoice({ kind: 'sale', date: '2026-12-02', partyId: null, lines: [{ itemId: a.item.id, qty: 1, price: 15000, serials: ['351234'] }] });
    expect(sale.lines[0]!.cost).toBe(10000);
    expect(l.state.stock[a.item.id]!.totalQty).toBe(0);
    expect(() => l.buyUsedDevice({ date: '2026-12-01', model: '', cost: 1 })).toThrow();
  });
});
