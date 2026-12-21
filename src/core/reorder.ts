// «طلبية النواقص»: المواد اللي تحت الحد الأدنى (أو خلصت)، مقسومة حسب آخر مورّد اشترينا منو،
// مع كمية مقترحة: لحد ضعف الحد الأدنى، أو قد مبيعات آخر 30 يوم إذا أكتر. قراءة بس.
import type { CompanyState, Item } from './types';
import { stockReport } from './reports';

export interface ReorderLine {
  item: Item;
  /** الرصيد هلق (بالوحدة الأساسية) */
  qty: number;
  min: number;
  /** المبيع آخر 30 يوم (بالوحدة الأساسية) */
  sold30: number;
  /** الكمية المقترحة للطلب (بالوحدة الأساسية، عدد صحيح لفوق) */
  suggest: number;
}
export interface ReorderGroup {
  /** آخر مورّد اشترينا منو هالمواد (null = ما في فاتورة شراء) */
  partyId: string | null;
  name: string;
  phone?: string;
  lines: ReorderLine[];
}

const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** المبيع الصافي لكل مادة من تاريخ (ضمناً)، بالوحدة الأساسية. */
export function soldSince(state: CompanyState, from: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const inv of state.invoices) {
    if (inv.voidEntryId || inv.date < from || (inv.kind !== 'sale' && inv.kind !== 'sale_return')) continue;
    const sign = inv.kind === 'sale' ? 1 : -1;
    for (const l of inv.lines) if (l.itemId) out.set(l.itemId, (out.get(l.itemId) ?? 0) + sign * l.qty * (l.factor ?? 1));
  }
  return out;
}

/** آخر مورّد لكل مادة (من آخر فاتورة شراء مش ملغاة فيها مورّد). */
export function lastSuppliers(state: CompanyState): Map<string, string> {
  const out = new Map<string, string>();
  const buys = state.invoices.filter((i) => i.kind === 'purchase' && !i.voidEntryId && i.partyId);
  buys.sort((a, b) => (a.date === b.date ? a.number - b.number : a.date < b.date ? -1 : 1));
  for (const inv of buys) for (const l of inv.lines) if (l.itemId) out.set(l.itemId, inv.partyId!);
  return out;
}

export function reorderPlan(state: CompanyState, today: string): ReorderGroup[] {
  const sold = soldSince(state, addDays(today, -29));
  const supplier = lastSuppliers(state);
  const groups = new Map<string, ReorderGroup>();
  for (const r of stockReport(state)) {
    const item = r.item;
    if (item.archived || item.used || item.dealerId || item.minStock === undefined || r.qty > item.minStock + 1e-9) continue;
    const min = item.minStock;
    const sold30 = Math.max(0, Math.round((sold.get(item.id) ?? 0) * 1000) / 1000);
    const target = Math.max(min * 2, sold30, min + 1);
    const suggest = Math.max(1, Math.ceil(target - Math.max(0, r.qty) - 1e-9));
    const pid = supplier.get(item.id) ?? null;
    const party = pid ? state.parties[pid] : undefined;
    const key = party ? party.id : '';
    let g = groups.get(key);
    if (!g) {
      g = { partyId: party ? party.id : null, name: party?.name ?? 'بدون مورّد', ...(party?.phone ? { phone: party.phone } : {}), lines: [] };
      groups.set(key, g);
    }
    g.lines.push({ item, qty: r.qty, min, sold30, suggest });
  }
  // المورّدين بالأول (الأكتر مواد)، و«بدون مورّد» بالآخر
  return [...groups.values()].sort((a, b) => (!a.partyId !== !b.partyId ? (a.partyId ? -1 : 1) : b.lines.length - a.lines.length));
}

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);

/** نص الطلبية للمورّد (واتساب): المواد والكميات بس، بدون أسعار. */
export function reorderText(g: ReorderGroup, company: string, lines: { item: Item; qty: number }[]): string {
  return [
    `مرحبا${g.partyId ? ` ${g.name}` : ''}،`,
    `بدنا طلبية${company ? ` لـ ${company}` : ''}:`,
    ...lines.map((l, i) => `${i + 1}. ${l.item.name}: ${fmt(l.qty)} ${l.item.unit}`),
    'وشكراً.',
  ].join('\n');
}
