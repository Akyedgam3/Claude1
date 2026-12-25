// نقل الحمولات بالوزن: كل حمولة = فاتورة شراء من المورد + فاتورة مبيع للعميل (+ أجرة نقل)
import { unitGrams } from './scale';
import type { CompanyState, Haul, Invoice } from './types';

/** الصافي بوحدة المادة من القائم والفارغ (بالكيلو)، أو null إذا ناقص أو الوحدة مش وزن. */
export function haulNet(gross: number | undefined, tare: number | undefined, unit: string | undefined): number | null {
  if (!(gross! > 0) || !(tare! >= 0) || gross! <= tare!) return null;
  const g = unitGrams(unit) ?? 1000; // وحدة مش وزن: منعتبرها كيلو
  return Math.round((((gross! - tare!) * 1000) / g) * 1000) / 1000;
}

const live = (state: CompanyState, id: string): Invoice | undefined => {
  const inv = state.invoices.find((i) => i.id === id);
  return inv && !inv.voidEntryId && !inv.deleted ? inv : undefined;
};

export interface HaulSummary {
  buy: number;
  sell: number;
  freight: number;
  /** الربح بعملة الحمولة = المبيع − الشراء − النقل */
  profit: number;
}

export function haulSummary(state: CompanyState, h: Haul): HaulSummary {
  const buy = live(state, h.purchaseId)?.total ?? 0;
  const sell = live(state, h.saleId)?.total ?? 0;
  const freight = h.freightEntryId && !state.voided[h.freightEntryId] ? (h.freight ?? 0) : 0;
  return { buy, sell, freight, profit: sell - buy - freight };
}

/** الحمولات (الأحدث أول)، والملغاة بس إذا طلبتها. */
export function haulList(state: CompanyState, opts: { cancelled?: boolean } = {}): Haul[] {
  return Object.values(state.hauls ?? {})
    .filter((h) => (opts.cancelled ? h.status === 'cancelled' : h.status !== 'cancelled'))
    .sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number);
}

export interface HaulTotals {
  count: number;
  /** الكميات حسب الوحدة: { طن: 120.5 } */
  byUnit: Record<string, number>;
  /** الأرباح حسب العملة */
  profit: Record<string, number>;
}

export function haulTotals(state: CompanyState, list: Haul[]): HaulTotals {
  const byUnit: Record<string, number> = {};
  const profit: Record<string, number> = {};
  for (const h of list) {
    const u = state.items[h.itemId]?.unit || 'طن';
    byUnit[u] = Math.round(((byUnit[u] ?? 0) + h.qty) * 1000) / 1000;
    profit[h.currency] = (profit[h.currency] ?? 0) + haulSummary(state, h).profit;
  }
  return { count: list.length, byUnit, profit };
}
