// «اطبع الفاتورة بعملة تانية» (طلب زبون: بيبيع بالدولار وبدو يعطي الزبون فاتورة بالليرة السورية).
// عرض بس: الفاتورة وحساباتها بتضل بعملتها، والمطبوع بيتحوّل بسعر صرف الفاتورة (للعملة الأساسية) أو سعر يومها.
// الاختيار محفوظ على الجهاز لكل عملة فاتورة (فواتير الدولار ← بالليرة)، وبيمشي عالطباعة من الفاتورة ونقطة البيع والمطعم.
import { useEffect, useState } from 'react';
import { findRate, type CompanyState, type Invoice } from '../../../core';

const KEY = 'wazn.printAs';
const EVENT = 'wazn:print-as';

function readAll(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** العملة اللي بتنطبع فيها فواتير هالعملة ('' = بعملتها). */
export function printAsFor(from: string): string {
  return readAll()[from] ?? '';
}

export function setPrintAs(from: string, to: string): void {
  const all = readAll();
  if (!to || to === from) delete all[from];
  else all[from] = to;
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* بدون تخزين: بيرجع لعملة الفاتورة */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function usePrintAs(from: string): string {
  const [v, setV] = useState(() => printAsFor(from));
  useEffect(() => {
    setV(printAsFor(from));
    const on = () => setV(printAsFor(from));
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [from]);
  return v;
}

export interface PrintConv {
  /** العملة اللي بينطبع فيها */
  cur: string;
  /** مبلغ بأصغر وحدة من عملة الفاتورة ← أصغر وحدة من عملة الطباعة */
  cv: (v: number) => number;
  /** عم نحوّل فعلاً؟ */
  on: boolean;
}

/** المحوّل للطباعة. إذا ما في سعر صرف للعملة المطلوبة بيرجع لعملة الفاتورة. */
export function printConv(state: CompanyState, inv: Invoice, to: string): PrintConv {
  const same: PrintConv = { cur: inv.currency, cv: (v) => v, on: false };
  if (!to || to === inv.currency || !state.currencies[to]) return same;
  const target = findRate(state, to, inv.date);
  if (!target || !(inv.rate > 0)) return same;
  const d1 = state.currencies[inv.currency]?.decimals ?? 2;
  const d2 = state.currencies[to]?.decimals ?? 2;
  const f = (inv.rate / target) * 10 ** (d2 - d1);
  return { cur: to, cv: (v) => Math.round(v * f), on: true };
}
