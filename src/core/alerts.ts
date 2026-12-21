import { invoiceNo } from './commerce';
// «التنبيهات» (2.0.1): كل شي بدو انتباه اليوم بمكان واحد — نواقص، صلاحية، ديون وأقساط متأخرة، مصاريف ثابتة، بيع تحت الكلفة، سعر صرف قديم، مسودات.
// قراءة بس من الحالة. كل تنبيه إلو الصلاحية اللي لازم تكون مع المستخدم حتى يشوفه، والشاشة اللي بتنفتح منه.
import { dueForReminder } from './collections';
import { installmentState } from './electronics';
import { displayDecimals } from './money';
import { netSubList, netSubStatus } from './netsubs';
import type { Permission } from './permissions';
import { recurringStatus } from './recurring';
import { balancesByCurrency, cashBoxes, dueInvoices, partyBalance, stockReport } from './reports';
import { expiringBatches } from './stock';
import type { CompanyState } from './types';

export type AlertLevel = 'bad' | 'warn' | 'info';

export interface AppAlert {
  id: string;
  level: AlertLevel;
  title: string;
  /** أمثلة (أسماء مواد، زباين...) لحد 6 */
  lines: string[];
  more: number;
  /** الشاشة اللي بتنفتح من زر التنبيه */
  screen: string;
  /** وسيط الشاشة (متل 'collect' = نافذة المطالبة الجماعية بالديون) */
  param?: string;
  action: string;
  perm: Permission;
}

const DAY = 86_400_000;
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const take = <T,>(list: T[], f: (x: T) => string) => ({ lines: list.slice(0, 6).map(f), more: Math.max(0, list.length - 6) });
const qtyText = (n: number) => (Math.round(n * 1000) / 1000).toLocaleString('en');

export function alertsFor(state: CompanyState, today: string): AppAlert[] {
  const out: AppAlert[] = [];
  const base = state.info?.baseCurrency ?? 'SYP';
  const fmt = (minor: number, cur = base) => {
    const dec = displayDecimals(state, cur);
    return `${(minor / 10 ** dec).toLocaleString('en', { minimumFractionDigits: 0, maximumFractionDigits: dec })} ${state.currencies[cur]?.symbol ?? cur}`;
  };

  // ─── المخزون ───
  const stock = stockReport(state).filter((r) => !r.item.archived);
  const negative = stock.filter((r) => r.qty < -1e-9);
  if (negative.length)
    out.push({ id: 'stock-negative', level: 'bad', title: `${negative.length} مادة رصيدها بالسالب (انباعت أكتر من الموجود)`, ...take(negative, (r) => `${r.item.name}: ${qtyText(r.qty)} ${r.item.unit}`), screen: 'stock', action: 'الجرد', perm: 'reports.stock' });
  const out0 = stock.filter((r) => Math.abs(r.qty) <= 1e-9 && r.item.minStock !== undefined);
  const low = stock.filter((r) => r.low && r.qty > 1e-9);
  if (out0.length)
    out.push({ id: 'stock-out', level: 'bad', title: `${out0.length} مادة خلصت`, ...take(out0, (r) => r.item.name), screen: 'stock', param: 'reorder', action: 'طلبية النواقص', perm: 'reports.stock' });
  if (low.length)
    out.push({ id: 'stock-low', level: 'warn', title: `${low.length} مادة قربت تخلص (تحت الحد الأدنى)`, ...take(low, (r) => `${r.item.name}: باقي ${qtyText(r.qty)} ${r.item.unit} (الحد ${qtyText(r.item.minStock ?? 0)})`), screen: 'stock', param: 'reorder', action: 'طلبية النواقص', perm: 'reports.stock' });

  const exp = expiringBatches(state, today, 30).filter((b) => !b.item.archived);
  const expired = exp.filter((b) => b.expired);
  const soon = exp.filter((b) => !b.expired);
  if (expired.length)
    out.push({ id: 'expired', level: 'bad', title: `${expired.length} دفعة منتهية الصلاحية وما زالت بالمخزون`, ...take(expired, (b) => `${b.item.name} (${b.batch || 'بدون رقم'}): ${qtyText(b.qty)} ${b.item.unit}، انتهت ${b.expiry}`), screen: 'stock', action: 'سجّلها تالف', perm: 'reports.stock' });
  if (soon.length)
    out.push({ id: 'expiring', level: 'warn', title: `${soon.length} دفعة بتنتهي صلاحيتها خلال شهر`, ...take(soon, (b) => `${b.item.name}: ${qtyText(b.qty)} ${b.item.unit}، بتنتهي ${b.expiry}`), screen: 'stock', action: 'المخزون', perm: 'reports.stock' });

  // ─── الديون والأقساط ───
  const lateDebts = Object.values(state.parties)
    .filter((p) => !p.archived && p.debtDue && p.debtDue < today)
    .map((p) => ({ p, bal: partyBalance(state, p.id).base }))
    .filter((x) => x.bal > 0)
    .sort((a, b) => b.bal - a.bal);
  if (lateDebts.length)
    out.push({ id: 'debts-late', level: 'bad', title: `${lateDebts.length} زبون تأخّر عن موعد السداد`, ...take(lateDebts, (x) => `${x.p.name}: ${fmt(x.bal)} (الموعد ${x.p.debtDue})`), screen: 'debts', action: 'الديون', perm: 'balances.view' });
  const toRemind = dueForReminder(state, today);
  if (toRemind.length)
    out.push({ id: 'debts-remind', level: 'warn', title: `${toRemind.length} زبون متأخر صار وقت مطالبتو عالواتساب`, ...take(toRemind, (r) => `${r.party.name}: ${r.amounts.map(([c, v]) => fmt(v, c)).join(' + ')}`), screen: 'debts', param: 'collect', action: 'المطالبة الجماعية', perm: 'balances.view' });
  const soonDebts = Object.values(state.parties)
    .filter((p) => !p.archived && p.debtDue && p.debtDue >= today && p.debtDue <= addDays(today, 3))
    .map((p) => ({ p, bal: partyBalance(state, p.id).base }))
    .filter((x) => x.bal > 0);
  // فواتير إلها تاريخ استحقاق (مهلة الزبون/المورد) فات ولسا عليها باقي
  const dueInv = dueInvoices(state, today).filter((d) => d.late > 0);
  const lateSales = dueInv.filter((d) => d.invoice.kind === 'sale');
  const latePurch = dueInv.filter((d) => d.invoice.kind === 'purchase');
  const dueLine = (d: (typeof dueInv)[number]) => `فاتورة ${invoiceNo(d.invoice)} · ${state.parties[d.invoice.partyId ?? '']?.name ?? '—'}: ${fmt(d.remaining, d.currency)} (من ${d.late} يوم)`;
  if (lateSales.length) out.push({ id: 'invoices-due', level: 'bad', title: `${lateSales.length} فاتورة مبيع فات تاريخ استحقاقها`, ...take(lateSales, dueLine), screen: 'invoices', action: 'سجل الفواتير', perm: 'balances.view' });
  if (latePurch.length) out.push({ id: 'purchases-due', level: 'warn', title: `${latePurch.length} فاتورة شراء مستحقة للموردين`, ...take(latePurch, dueLine), screen: 'invoices', action: 'سجل الفواتير', perm: 'purchases.view' });
  if (soonDebts.length)
    out.push({ id: 'debts-soon', level: 'info', title: `${soonDebts.length} موعد سداد خلال 3 أيام`, ...take(soonDebts, (x) => `${x.p.name}: ${fmt(x.bal)} (${x.p.debtDue === today ? 'اليوم' : x.p.debtDue})`), screen: 'debts', action: 'الديون', perm: 'balances.view' });

  // ─── الصرافة والحوالات ───
  if (state.fxBoard?.rates.length && state.fxBoard.date < today)
    out.push({ id: 'fxboard-old', level: 'warn', title: 'نشرة أسعار الصرافة مش محدّثة اليوم', lines: [`آخر تحديث ${state.fxBoard.date}`], more: 0, screen: 'fx', action: 'الصرافة', perm: 'fx.rates' });
  const waitingIn = Object.values(state.remittances ?? {}).filter((r) => r.direction === 'in' && r.status === 'pending');
  if (waitingIn.length)
    out.push({ id: 'remits-waiting', level: 'info', title: `${waitingIn.length} حوالة واردة لسا ما انسلّمت`, ...take(waitingIn, (r) => `${r.receiver}: ${fmt(r.amount, r.currency)}`), screen: 'remittances', action: 'الحوالات', perm: 'fx.manage' });

  // ─── اشتراكات الإنترنت: خلصت أو قرّبت ───
  const subs = netSubList(state).map((s) => ({ s, st: netSubStatus(s, today) }));
  const subName = (x: { s: { partyId: string; plan: string } }) => `${state.parties[x.s.partyId]?.name ?? '—'} (${x.s.plan})`;
  const expiredSubs = subs.filter((x) => x.st.state === 'expired');
  if (expiredSubs.length)
    out.push({ id: 'netsubs-expired', level: 'bad', title: `${expiredSubs.length} مشترك خلص اشتراكه`, ...take(expiredSubs, (x) => `${subName(x)}: من ${-x.st.days} يوم`), screen: 'netsubs', action: 'الاشتراكات', perm: 'netsubs.manage' });
  const soonSubs = subs.filter((x) => x.st.state === 'soon');
  if (soonSubs.length)
    out.push({ id: 'netsubs-soon', level: 'warn', title: `${soonSubs.length} مشترك بيخلص اشتراكه خلال 3 أيام`, ...take(soonSubs, (x) => `${subName(x)}: ${x.st.days === 0 ? 'اليوم' : `باقي ${x.st.days} يوم`}`), screen: 'netsubs', action: 'الاشتراكات', perm: 'netsubs.manage' });

  const lateInst = Object.values(state.installments ?? {})
    .filter((pl) => pl.status === 'active')
    .map((pl) => ({ pl, st: installmentState(state, pl, today) }))
    .filter((x) => x.st.overdueCount > 0);
  if (lateInst.length)
    out.push({ id: 'installments-late', level: 'bad', title: `${lateInst.length} تقسيط عليه أقساط متأخرة`, ...take(lateInst, (x) => `${state.parties[x.pl.partyId]?.name ?? '—'}: ${x.st.overdueCount} قسط (${fmt(x.st.overdueAmount, x.pl.currency)})`), screen: 'installments', action: 'التقسيط', perm: 'balances.view' });

  // ─── المصاريف الثابتة ───
  const month = today.slice(0, 7);
  const rec = recurringStatus(state, month, today);
  const recLate = rec.filter((r) => r.status === 'overdue');
  const recSoon = rec.filter((r) => r.status === 'due-soon');
  if (recLate.length)
    out.push({ id: 'recurring-late', level: 'warn', title: `${recLate.length} مصروف ثابت فات موعده وما انسجّل`, ...take(recLate, (r) => `${r.def.name}: ${fmt(r.def.amount, r.def.currency)} (يوم ${r.def.day})`), screen: 'recurring', action: 'المصاريف الثابتة', perm: 'vouchers.create' });
  if (recSoon.length)
    out.push({ id: 'recurring-soon', level: 'info', title: `${recSoon.length} مصروف ثابت مستحق قريباً`, ...take(recSoon, (r) => `${r.def.name}: ${fmt(r.def.amount, r.def.currency)} (يوم ${r.def.day})`), screen: 'recurring', action: 'المصاريف الثابتة', perm: 'vouchers.create' });

  // ─── البيع تحت الكلفة (آخر 7 أيام) ───
  const from = addDays(today, -7);
  const under: { name: string; inv: number }[] = [];
  for (const inv of state.invoices) {
    if (inv.kind !== 'sale' || inv.voidEntryId || inv.date < from || inv.date > today) continue;
    for (const l of inv.lines) {
      if (!l.itemId || !l.cost || !(l.qty > 0) || l.price === 0) continue; // سعر صفر = عينة مجانية مقصودة
      const scale = inv.currency === base ? 1 : (inv.rate || 1) * 10 ** ((state.currencies[base]?.decimals ?? 2) - (state.currencies[inv.currency]?.decimals ?? 2));
      const revenueBase = Math.round((l.qty * l.price - (l.discount ?? 0)) * scale);
      if (revenueBase < l.cost - 1) under.push({ name: l.description, inv: inv.number });
    }
  }
  if (under.length)
    out.push({ id: 'under-cost', level: 'warn', title: `${under.length} سطر انباع بأقل من كلفته بآخر أسبوع`, ...take(under, (u) => `${u.name} (فاتورة ${u.inv})`), screen: 'itemwatch', action: 'مراقبة المواد', perm: 'costs.view' });

  // ─── سعر الصرف ───
  const usesForeign = Object.values(state.currencies).some((c) => c.code !== base && state.rates.some((r) => r.currency === c.code));
  if (usesForeign) {
    const last = state.rates.reduce((m, r) => (r.currency !== base && r.date > m ? r.date : m), '');
    const age = last ? Math.floor((Date.parse(today) - Date.parse(last)) / DAY) : 999;
    if (age >= 3)
      out.push({ id: 'rate-old', level: 'info', title: `آخر سعر صرف انسجّل من ${age} يوم`, lines: ['الفواتير بالدولار بتنحسب بآخر سعر. حدّثه إذا تغيّر.'], more: 0, screen: 'rates', action: 'العملات وسعر الصرف', perm: 'rates.manage' });
  }

  // ─── الصناديق السالبة (طلع منها كاش أكتر من الموجود) ───
  const negBoxes: { name: string; cur: string; bal: number }[] = [];
  for (const box of cashBoxes(state)) {
    if (box.id === '1102') continue; // البنك ممكن يكون عليه سحب
    for (const [cur, bal] of Object.entries(balancesByCurrency(state, box.id))) if (bal < 0) negBoxes.push({ name: box.name, cur, bal });
  }
  if (negBoxes.length)
    out.push({ id: 'cash-negative', level: 'bad', title: `${negBoxes.length} صندوق رصيده سالب (طلع منه كاش أكتر من الموجود)`, ...take(negBoxes, (b) => `${b.name}: ${fmt(b.bal, b.cur)}`), screen: 'cashbox', action: 'راجع حركاته', perm: 'cash.manage' });

  // ─── مسودات ───
  const drafts = Object.values(state.drafts ?? {}).filter((d) => d.updatedAt.slice(0, 10) < today);
  if (drafts.length)
    out.push({ id: 'drafts', level: 'info', title: `${drafts.length} فاتورة مسودة لسا ما اعتمدت`, ...take(drafts, (d) => `${d.title} (${d.date})`), screen: 'invoices', action: 'سجل الفواتير', perm: 'invoices.all' });

  const order: Record<AlertLevel, number> = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}
