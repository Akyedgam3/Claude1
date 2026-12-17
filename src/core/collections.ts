// «المطالبة الجماعية» بقسم الديون: مين لازم نطالبو بالدين عالواتساب، ومين انطالب قريب.
// قراءة بس من الحالة؛ تسجيل المطالبة نفسه = `markReminded` بـ ledger.ts (حدث party.reminded).
import { dueInvoices, partyBalance } from './reports';
import type { CompanyState, Party } from './types';

export type CollectFilter = 'late' | 'all';

export interface CollectRow {
  party: Party;
  /** الديون اللي إلنا عليه بكل عملة (موجبة) */
  amounts: [string, number][];
  /** بالعملة الأساسية، للترتيب */
  base: number;
  /** فات موعد السداد المتفق عليه أو تاريخ استحقاق فاتورة */
  late: boolean;
  /** أقدم موعد فات */
  lateSince?: string;
  /** آخر مطالبة (ISO) */
  remindedAt?: string;
  hasPhone: boolean;
}

/** كم يوم لازم يمرق قبل ما الزبون يرجع يطلع بالتنبيه «صار وقت مطالبتو» */
export const REMIND_EVERY_DAYS = 7;

const DAY = 86_400_000;

export function collectionList(state: CompanyState, today: string): CollectRow[] {
  const lateInv = new Map<string, string>();
  for (const d of dueInvoices(state, today)) {
    const id = d.invoice.partyId;
    if (d.late <= 0 || d.invoice.kind !== 'sale' || !id) continue;
    const prev = lateInv.get(id);
    if (!prev || d.invoice.dueDate! < prev) lateInv.set(id, d.invoice.dueDate!);
  }
  const rows: CollectRow[] = [];
  for (const p of Object.values(state.parties)) {
    if (p.archived) continue;
    const b = partyBalance(state, p.id);
    const amounts = Object.entries(b.byCurrency).filter(([, v]) => v > 0);
    if (b.base <= 0 || amounts.length === 0) continue;
    const dues = [p.debtDue && p.debtDue < today ? p.debtDue : undefined, lateInv.get(p.id)].filter((x): x is string => !!x).sort();
    const r = state.reminded?.[p.id];
    rows.push({
      party: p,
      amounts,
      base: b.base,
      late: dues.length > 0,
      ...(dues[0] ? { lateSince: dues[0] } : {}),
      ...(r ? { remindedAt: r.at } : {}),
      hasPhone: !!p.phone?.replace(/\D/g, ''),
    });
  }
  // المتأخر أول، بعدين الأكبر
  return rows.sort((a, b) => Number(b.late) - Number(a.late) || b.base - a.base);
}

/** انطالب خلال آخر `days` يوم؟ */
export function remindedWithin(row: CollectRow, today: string, days = REMIND_EVERY_DAYS): boolean {
  if (!row.remindedAt) return false;
  return Date.parse(`${today}T23:59:59Z`) - Date.parse(row.remindedAt) < days * DAY;
}

/** المتأخرين اللي إلهن رقم وما انطالبوا من أسبوع: «صار وقت مطالبتهن». */
export function dueForReminder(state: CompanyState, today: string): CollectRow[] {
  return collectionList(state, today).filter((r) => r.late && r.hasPhone && !remindedWithin(r, today));
}
