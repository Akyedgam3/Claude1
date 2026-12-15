// قسم «الشحن» (محلات الموبايلات والرصيد): مواد عليها `topup` بتنباع من شاشة سريعة.
// كل عملية شحن = فاتورة مبيع عادية (المخزون والصندوق والربح متل أي بيع)، والرقم/الـID بيتسجّل ملاحظة عالسطر.
import { invoiceProfit } from './reports';
import type { CompanyState, Invoice, Item, TopupKind } from './types';

export const TOPUP_KINDS: Record<TopupKind, { name: string; target: string; byAmount: boolean; hint: string }> = {
  balance: { name: 'رصيد', target: 'رقم الخط', byAmount: true, hint: 'تحويل رصيد بالمبلغ (سيريتل، MTN...). المخزون = الرصيد الموجود بالشريحة' },
  game: { name: 'ألعاب', target: 'ID اللاعب', byAmount: false, hint: 'شدّات وجواهر وباقات ألعاب (ببجي، فري فاير...) بسعر ثابت لكل باقة' },
  app: { name: 'تطبيقات', target: 'الإيميل / الحساب', byAmount: false, hint: 'بطاقات Google Play وiTunes واشتراكات التطبيقات' },
  crypto: { name: 'عملات رقمية', target: 'عنوان المحفظة / المعرّف', byAmount: true, hint: 'USDT وغيرها بالكمية، والسعر لكل وحدة' },
};
export const TOPUP_KIND_LIST = Object.keys(TOPUP_KINDS) as TopupKind[];

/** مواد الشحن من نوع معيّن (أو كلها)، بدون المحذوفة واللي مش للبيع. */
export function topupItems(state: CompanyState, kind?: TopupKind): Item[] {
  return Object.values(state.items)
    .filter((i) => i.topup && (!kind || i.topup === kind) && !i.archived && !i.noSale)
    .sort((a, b) => (a.category ?? '').localeCompare(b.category ?? '', 'ar') || a.name.localeCompare(b.name, 'ar'));
}

/** حساب «رصيد الشحن» (إذا انعمل): المصاري اللي عند الموزّعين. */
export function topupAccountId(state: CompanyState): string | undefined {
  return Object.values(state.accounts).find((a) => (a.topup || a.name.startsWith('رصيد الشحن')) && !a.archived && !a.isGroup)?.id;
}

/** شحنة بمبلغ حر: سطر خدمة برأس مال يدوي طالع من «رصيد الشحن». */
export function isFreeTopupLine(state: CompanyState, l: Invoice['lines'][number]): boolean {
  return !l.itemId && !!l.outFrom && !!state.accounts[l.outFrom] && (!!state.accounts[l.outFrom]!.topup || l.outFrom === topupAccountId(state));
}

/** فاتورة شحن = فاتورة مبيع كل سطورها مواد شحن (أو شحن بمبلغ حر). */
export function isTopupInvoice(state: CompanyState, inv: Invoice): boolean {
  return inv.kind === 'sale' && inv.lines.length > 0 && inv.lines.every((l) => (!!l.itemId && !!state.items[l.itemId]?.topup) || isFreeTopupLine(state, l));
}

/** عمليات الشحن (الأحدث أول)، بتاريخ معيّن إذا انبعت. الملغاة بتنشال. */
export function topupInvoices(state: CompanyState, date?: string): Invoice[] {
  return state.invoices.filter((i) => !i.voidEntryId && (!date || i.date === date) && isTopupInvoice(state, i)).reverse();
}

/** ملخص يوم: عدد العمليات، المبيع والربح بالعملة الأساسية. */
export function topupSummary(state: CompanyState, date: string): { count: number; revenue: number; profit: number } {
  let revenue = 0;
  let profit = 0;
  const list = topupInvoices(state, date);
  for (const inv of list) {
    const p = invoiceProfit(state, inv);
    revenue += p.revenue;
    profit += p.profit;
  }
  return { count: list.length, revenue, profit };
}
