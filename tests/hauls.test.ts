import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, accountBalance, chartFor, defaultTaxes, haulNet, haulSummary, haulTotals, haulList, incomeStatement, partyBalance } from '../src/core';

const P = (n: number) => Math.round(n * 100);
function company() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'نقليات', activity: 'hauling', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('hauling'), defaultTaxes());
  l.saveParty({ id: 'sup', kind: 'supplier', name: 'مقلع أبو أحمد' });
  l.saveParty({ id: 'cus', kind: 'customer', name: 'ورشة البناء' });
  l.saveParty({ id: 'drv', kind: 'supplier', name: 'السائق خالد' });
  l.saveItem({ id: 'sand', code: 'S1', name: 'رمل', kind: 'stock', unit: 'طن', price: 0, priceCurrency: 'SYP' });
  return l;
}

describe('hauls by weight (طلب زبون: أوزان سيارات بحمولة مع حسابات من المورد للعميل)', () => {
  it('net from the weighbridge', () => {
    expect(haulNet(42_300, 12_100, 'طن')).toBe(30.2);
    expect(haulNet(42_300, 12_100, 'كيلو')).toBe(30_200);
    expect(haulNet(10, 20, 'طن')).toBeNull();
  });

  it('a load: supplier and customer debts, freight on the driver, profit, stock back to zero', () => {
    const l = company();
    const h = l.postHaul({ date: '2026-12-20', itemId: 'sand', qty: 30, gross: 42_000, tare: 12_000, vehicle: '123456 إدلب', driver: 'خالد', ticket: '77', supplierId: 'sup', buyPrice: P(100), customerId: 'cus', sellPrice: P(130), customerPaid: P(1000), freight: P(500), freightPartyId: 'drv' });
    expect(h.number).toBe(1);
    expect(-partyBalance(l.state, 'sup').base).toBe(P(3000));
    expect(partyBalance(l.state, 'cus').base).toBe(P(3900 - 1000));
    expect(-partyBalance(l.state, 'drv').base).toBe(P(500));
    expect(l.state.stock['sand']?.totalQty ?? 0).toBe(0);
    expect(accountBalance(l.state, '1104').balance).toBe(0);
    expect(haulSummary(l.state, h)).toEqual({ buy: P(3000), sell: P(3900), freight: P(500), profit: P(400) });
    const is = incomeStatement(l.state, { from: '2026-12-01', to: '2026-12-31' });
    expect(is.netProfit).toBe(P(400));
    // تانية بدون مورد ولا عميل (نقدي) وأجرة من الصندوق
    l.postHaul({ date: '2026-12-21', itemId: 'sand', qty: 10, buyPrice: P(100), sellPrice: P(120), freight: P(50) });
    const t = haulTotals(l.state, haulList(l.state));
    expect(t.count).toBe(2);
    expect(t.byUnit).toEqual({ طن: 40 });
    expect(t.profit).toEqual({ SYP: P(400 + 150) });
  });

  it('edit keeps the number, cancel reverses everything', () => {
    const l = company();
    const h = l.postHaul({ date: '2026-12-20', itemId: 'sand', qty: 30, supplierId: 'sup', buyPrice: P(100), customerId: 'cus', sellPrice: P(130), freight: P(500) });
    const e = l.editHaul(h.id, { date: '2026-12-20', itemId: 'sand', qty: 28, supplierId: 'sup', buyPrice: P(100), customerId: 'cus', sellPrice: P(130), freight: P(500) });
    expect(e.id).toBe(h.id);
    expect(e.number).toBe(1);
    expect(haulList(l.state)).toHaveLength(1);
    expect(-partyBalance(l.state, 'sup').base).toBe(P(2800));
    expect(partyBalance(l.state, 'cus').base).toBe(P(3640));
    l.cancelHaul(h.id, '2026-12-22');
    expect(partyBalance(l.state, 'sup').base).toBe(0);
    expect(partyBalance(l.state, 'cus').base).toBe(0);
    expect(incomeStatement(l.state, { from: '2026-12-01', to: '2026-12-31' }).netProfit).toBe(0);
    expect(haulList(l.state)).toHaveLength(0);
    expect(haulList(l.state, { cancelled: true })).toHaveLength(1);
  });

  it('a failed edit changes nothing', () => {
    const l = company();
    const h = l.postHaul({ date: '2026-12-20', itemId: 'sand', qty: 30, supplierId: 'sup', buyPrice: P(100), customerId: 'cus', sellPrice: P(130) });
    expect(() => l.editHaul(h.id, { date: '2026-12-20', itemId: 'sand', qty: 30, supplierId: 'nobody', buyPrice: P(100), sellPrice: P(130) })).toThrow();
    expect(l.state.hauls![h.id]!.status).toBe('active');
    expect(-partyBalance(l.state, 'sup').base).toBe(P(3000));
  });
});
