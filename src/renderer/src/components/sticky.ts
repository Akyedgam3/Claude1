// حالة شاشة بتضل محفوظة لما تطلع منها وترجع (بنفس الجلسة): مثلاً بكشف الحساب بتفتح فاتورة وبترجع
// فبتلاقي نفس الزبون والفترة، بدل ما ترجع تدوّر عليه. بالذاكرة بس، لكل شركة لحالها.
import { useEffect, useState } from 'react';

const mem = new Map<string, unknown>();
/** آخر تنقّل كان «رجوع» (زر الرجوع، Alt+←، زر الجوال)؟ */
let backNav = false;
export function setBackNav(v: boolean): void {
  backNav = v;
}
export const wasBackNav = (): boolean => backNav;
let scope = '';
/** بتتنادى لما تنفتح شركة: حالة كل شركة لحالها. */
export function setStickyScope(s: string): void {
  if (s !== scope) mem.clear();
  scope = s;
}

/** متل useState بس القيمة بتضل للمرة الجاية اللي بتنفتح فيها نفس الشاشة. override: قيمة مفروضة (من رابط). */
/** fresh: ما تاخد المحفوظ هالمرة (بس بتحفظ). */
export function useSticky<T>(id: string, initial: T | (() => T), override?: T, fresh = false, backOnly = false): [T, (v: T | ((p: T) => T)) => void] {
  const [v, setV] = useState<T>(() => (override !== undefined ? override : !fresh && (!backOnly || backNav) && mem.has(id) ? (mem.get(id) as T) : typeof initial === 'function' ? (initial as () => T)() : initial));
  useEffect(() => {
    mem.set(id, v);
  }, [id, v]);
  return [v, setV];
}

/**
 * شاشة انفتحت برابط (initial): أول مرة منلتزم بالرابط، وإذا رجعنا لنفس الرابط (زر الرجوع) منرجّع آخر اختيار.
 * بيرجّع true إذا هالفتحة «رجعة» لنفس الرابط.
 */
export function isReturnTo(id: string, param: string | undefined): boolean {
  const key = `${id}.__param`;
  const back = mem.get(key) === (param ?? '');
  mem.set(key, param ?? '');
  return back;
}

/**
 * فاتورة انفتحت من كشف حساب شخص أو الديون: «السابقة/التالية» بيمشوا على فواتيرو هو بس.
 * من أي مكان تاني (سجل الفواتير...) على كل الفواتير.
 */
let invoiceScope: 'party' | null = null;
const PARTY_SCREENS = new Set(['statement', 'debts', 'parties']);
export function noteInvoiceNav(from: string, to: string): void {
  if (to !== 'invoice' || from === 'invoice') return;
  invoiceScope = PARTY_SCREENS.has(from) ? 'party' : null;
}
export const invoiceBrowseScope = (): 'party' | null => invoiceScope;
export function setInvoiceBrowseScope(v: 'party' | null): void {
  invoiceScope = v;
}
