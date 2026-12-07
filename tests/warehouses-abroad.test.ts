import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, TRANSIT_WAREHOUSE, chartFor, defaultTaxes, pendingShipments, trialBalance, warehouseLabel } from '../src/core';

function shop() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'تجارة', activity: 'general', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
  l.saveWarehouse({ id: 'ist', name: 'مستودع إسطنبول', country: 'تركيا' });
  l.saveParty({ id: 'sup', kind: 'supplier', name: 'مورد' });
  l.saveParty({ id: 'c', kind: 'customer', name: 'زبون' });
  l.saveItem({ id: 'x', code: '1', name: 'تابلت', kind: 'stock', unit: 'قطعة', price: 1_000_000, priceCurrency: 'SYP' });
  return l;
}

describe('stock abroad: warehouse in another country, shipping to the main warehouse', () => {
  it('buys into the abroad warehouse, ships (in transit), then arrives', () => {
    const l = shop();
    expect(warehouseLabel(l.state.warehouses.ist)).toBe('مستودع إسطنبول (تركيا)');
    l.postInvoice({ kind: 'purchase', date: '2026-02-01', partyId: 'sup', warehouseId: 'ist', lines: [{ itemId: 'x', qty: 10, price: 500_000 }], paid: 0 });
    // بيع مباشر من الخارج
    l.postInvoice({ kind: 'sale', date: '2026-02-02', partyId: 'c', warehouseId: 'ist', lines: [{ itemId: 'x', qty: 2, price: 1_000_000 }], paid: 0 });
    expect(l.state.stock.x!.qty.ist).toBe(8);
    const ship = l.shipStock({ date: '2026-02-03', from: 'ist', to: 'main', lines: [{ itemId: 'x', qty: 5 }] });
    expect(ship.to).toBe(TRANSIT_WAREHOUSE);
    expect(l.state.warehouses[TRANSIT_WAREHOUSE]?.transit).toBe(true);
    expect(pendingShipments(l.state).map((t) => t.id)).toEqual([ship.id]);
    expect(l.state.stock.x!.qty[TRANSIT_WAREHOUSE]).toBe(5);
    l.receiveShipment(ship.id, '2026-02-10');
    expect(pendingShipments(l.state)).toHaveLength(0);
    expect(l.state.stock.x!.qty.main).toBe(5);
    expect(l.state.stock.x!.qty.ist).toBe(3);
    expect(l.state.stock.x!.qty[TRANSIT_WAREHOUSE]).toBe(0);
    expect(() => l.receiveShipment(ship.id, '2026-02-11')).toThrow();
    const tb = trialBalance(l.state);
    expect(tb.totalDebit).toBe(tb.totalCredit);
  });

  it('arrived right away = plain transfer; voiding the arrival puts the shipment back on the road', () => {
    const l = shop();
    l.postInvoice({ kind: 'purchase', date: '2026-02-01', partyId: 'sup', warehouseId: 'ist', lines: [{ itemId: 'x', qty: 4, price: 500_000 }], paid: 0 });
    l.shipStock({ date: '2026-02-02', from: 'ist', to: 'main', arrived: true, lines: [{ itemId: 'x', qty: 1 }] });
    expect(l.state.stock.x!.qty.main).toBe(1);
    const ship = l.shipStock({ date: '2026-02-03', from: 'ist', to: 'main', lines: [{ itemId: 'x', qty: 2 }] });
    const arr = l.receiveShipment(ship.id, '2026-02-05');
    l.voidTransfer(arr.id, '2026-02-06');
    expect(pendingShipments(l.state)).toHaveLength(1);
    expect(l.state.stock.x!.qty[TRANSIT_WAREHOUSE]).toBe(2);
  });
});
