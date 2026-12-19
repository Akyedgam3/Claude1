import { recordedStockValues } from './recost';
import type { CompanyState, ExchangeRate, FxBoardRate, JournalEntry } from './types';

/**
 * تغيير العملة الأساسية (طلب زبون: «بدي حوّل الشركة من سوري لدولار»).
 * بيحوّل كل الأرقام المخزّنة بالعملة الأساسية القديمة للجديدة، بسعر يوم كل مستند (من جدول أسعار الصرف):
 * - كل سطر قيد: المقابل بالأساسية ÷ سعر الجديدة بتاريخ القيد (وإذا بالقيد سطر بالعملة الجديدة منستعمل سعره هو،
 *   فسطور الدولار بتصير «المبلغ نفسه» بالظبط)، وفرق التقريب بيتصلّح بأكبر سطر فالقيد بيضل متوازن.
 * - تكاليف الفواتير والعمليات والإنتاج بنفس سعر قيدها، وقيمة المخزون من جديد من المستندات (= حساب المخزون).
 * - جدول أسعار الصرف بيتقلب (الليرة بتصير عملة بسعر 1 ÷ سعر الدولار).
 * - الإعدادات (سقف الدين، الراتب، العمولة الثابتة، نشرة الصرافة، ديون المورّد) بسعر اليوم.
 * بعدها تصحيح التكاليف (recost) بيعيد حساب تكلفة المبيع بالعملة الجديدة متل العادة.
 * بيعدّل الحالة مكانها (متل applyEvent).
 */
export interface RebaseInput {
  to: string;
  /** سعر العملة الجديدة بالقديمة اليوم (كم ليرة بالدولار) */
  rate: number;
  date: string;
}

export function rebaseState(state: CompanyState, ev: RebaseInput): void {
  const from = state.info!.baseCurrency;
  const to = ev.to;
  const dFrom = state.currencies[from]!.decimals;
  const dTo = state.currencies[to]!.decimals;
  const scale = 10 ** (dTo - dFrom);
  const today = ev.rate;

  // سعر الجديدة بالقديمة بتاريخ معيّن (السوق، وإلا الرسمي، وإلا سعر اليوم)
  const rateAt = (date: string, kind: ExchangeRate['kind'] = 'market'): number => {
    let best: ExchangeRate | undefined;
    let other: ExchangeRate | undefined;
    for (const r of state.rates) {
      if (r.currency !== to || r.date > date || !(r.rate > 0)) continue;
      if (r.kind === kind) {
        if (!best || r.date > best.date) best = r;
      } else if (!other || r.date > other.date) other = r;
    }
    return best?.rate ?? other?.rate ?? today;
  };
  const conv = (v: number, R: number) => Math.round((v / R) * scale);
  const convT = (v: number | undefined) => (v === undefined ? undefined : conv(v, today));

  // 1) القيود
  const entryRate = new Map<string, number>();
  const convEntry = (e: JournalEntry) => {
    const own = e.lines.find((l) => l.currency === to && l.rate > 0);
    const R = own?.rate ?? rateAt(e.date);
    entryRate.set(e.id, R);
    for (const l of e.lines) {
      if (l.currency === to) {
        l.rate = 1;
        l.baseDebit = l.debit;
        l.baseCredit = l.credit;
      } else {
        l.rate = l.rate / R;
        l.baseDebit = conv(l.baseDebit, R);
        l.baseCredit = conv(l.baseCredit, R);
      }
    }
    const diff = e.lines.reduce((s, l) => s + l.baseDebit - l.baseCredit, 0);
    if (diff) {
      // التقريب على أكبر سطر مش بالعملة الجديدة (وإلا أي سطر)
      const pool = e.lines.filter((l) => l.currency !== to);
      const cand = (pool.length ? pool : e.lines).slice().sort((a, b) => b.baseDebit + b.baseCredit - (a.baseDebit + a.baseCredit))[0]!;
      if (cand.baseCredit > 0 || (diff > 0 && cand.baseDebit === 0)) cand.baseCredit += diff;
      else cand.baseDebit -= diff;
      // ما في مبلغ سالب: إذا صار، منقلبه عالطرف التاني
      if (cand.baseDebit < 0) {
        cand.baseCredit -= cand.baseDebit;
        cand.baseDebit = 0;
      }
      if (cand.baseCredit < 0) {
        cand.baseDebit -= cand.baseCredit;
        cand.baseCredit = 0;
      }
    }
  };
  for (const e of state.entries) convEntry(e);
  const docRate = (entryId: string | undefined, date: string) => (entryId && entryRate.get(entryId)) || rateAt(date);
  const rel = (rate: number, cur: string | undefined, R: number) => (cur === to ? 1 : rate / R);

  // 2) الفواتير
  const invRate = new Map<string, number>();
  for (const inv of state.invoices) {
    const R = docRate(inv.entryId, inv.date);
    invRate.set(inv.id, R);
    inv.rate = rel(inv.rate, inv.currency, R);
    for (const sp of inv.split ?? []) if (sp.boxRate !== undefined) sp.boxRate = rel(sp.boxRate, sp.boxCurrency, R);
    for (const l of inv.lines) {
      if (l.cost !== undefined) l.cost = conv(l.cost, R);
      if (l.shortfall !== undefined) l.shortfall = conv(l.shortfall, R);
      if (l.extra !== undefined) l.extra = conv(l.extra, R);
      if (l.outCost !== undefined) l.outCost = conv(l.outCost, R);
      for (const c of l.components ?? []) c.cost = conv(c.cost, R);
    }
  }
  // 3) عمليات المخزون والإنتاج
  for (const a of state.adjustments) {
    const R = docRate(a.entryId, a.date);
    for (const l of a.lines) {
      l.cost = conv(l.cost, R);
      if (l.shortfall !== undefined) l.shortfall = conv(l.shortfall, R);
      if (l.unitCost !== undefined) l.unitCost = conv(l.unitCost, R);
    }
  }
  for (const p of state.productions) {
    const R = docRate(p.entryId, p.date);
    for (const o of p.outputs) o.cost = conv(o.cost, R);
    for (const i of p.inputs) i.cost = conv(i.cost, R);
    for (const x of p.extras ?? []) x.amount = conv(x.amount, R);
  }
  // 4) أقسام النشاطات
  for (const d of Object.values(state.fxDeals ?? {})) d.profit = conv(d.profit, docRate(d.entryId, d.date));
  for (const w of Object.values(state.woodLots ?? {})) w.cost = conv(w.cost, docRate(w.purchaseEntryId, w.date));
  for (const w of Object.values(state.woodExpenses ?? {})) w.amount = conv(w.amount, docRate(w.entryId, w.date));
  for (const s of state.dealerSales ?? []) {
    const R = (s.invoiceId && invRate.get(s.invoiceId)) || rateAt(s.date);
    s.total = conv(s.total, R);
    for (const l of s.lines) {
      l.price = conv(l.price, R);
      l.cost = conv(l.cost, R);
    }
  }
  for (const m of state.dealerMoves ?? []) {
    const R = docRate(m.entryId, m.date);
    m.amount = conv(m.amount, R);
    for (const l of m.lines ?? []) l.cost = conv(l.cost, R);
  }
  if (state.dealerDues) for (const k of Object.keys(state.dealerDues)) state.dealerDues[k] = conv(state.dealerDues[k]!, today);
  // 5) الإعدادات بسعر اليوم
  for (const p of Object.values(state.parties)) {
    if (p.creditLimit !== undefined) p.creditLimit = convT(p.creditLimit);
    if (p.commissionFixed !== undefined) p.commissionFixed = convT(p.commissionFixed);
  }
  for (const e of Object.values(state.employees ?? {})) e.salary = conv(e.salary, today);
  if (state.fxBoard) {
    const rows: FxBoardRate[] = [];
    for (const r of state.fxBoard.rates) {
      if (r.currency === to) {
        // المحل بيشتري الليرة = بيبيع الدولار
        if (r.buy > 0 && r.sell > 0) rows.push({ currency: from, buy: 1 / r.sell, sell: 1 / r.buy });
      } else rows.push({ currency: r.currency, buy: r.buy / today, sell: r.sell / today });
    }
    state.fxBoard.rates = rows;
  }
  // 6) جدول أسعار الصرف
  const rates: ExchangeRate[] = [];
  for (const r of state.rates) {
    if (r.currency === to) {
      if (r.rate > 0) rates.push({ ...r, currency: from, rate: 1 / r.rate });
    } else rates.push({ ...r, rate: r.rate / rateAt(r.date, r.kind) });
  }
  const sameDay = rates.findIndex((r) => r.currency === from && r.kind === 'market' && r.date === ev.date);
  const todayRate: ExchangeRate = { date: ev.date, currency: from, kind: 'market', rate: 1 / today };
  if (sameDay >= 0) rates[sameDay] = todayRate;
  else rates.push(todayRate);
  state.rates = rates;

  // 7) المخزون: القيمة من المستندات (بالعملة الجديدة)، وفرق التقريب على أكبر مادة حتى تطابق حساب المخزون
  state.info = { ...state.info!, baseCurrency: to };
  const values = recordedStockValues(state);
  for (const [id, st] of Object.entries(state.stock)) {
    const nv = values.get(id) ?? 0;
    const r = st.value && nv / st.value > 0 ? nv / st.value : scale / today;
    st.value = nv;
    st.lastCost = Math.round(st.lastCost * r * 1000) / 1000;
  }
  let account = 0;
  for (const e of state.entries) for (const l of e.lines) if (l.accountId === '1104') account += l.baseDebit - l.baseCredit;
  const total = Object.values(state.stock).reduce((s, x) => s + x.value, 0);
  if (account !== total) {
    const big = Object.values(state.stock).sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];
    if (big) big.value += account - total;
  }
  // الصندوق الرئيسي (1101) فيه حركات العملة القديمة: بيصير صندوقها، ومنضمن صندوق للعملة الجديدة
  const main = state.accounts['1101'];
  if (main && !main.currency) state.accounts['1101'] = { ...main, currency: from };
  const hasBox = Object.values(state.accounts).some((a) => a.currency === to && !a.isGroup && !a.archived && a.type === 'asset' && a.id.startsWith('11'));
  if (!hasBox) {
    let n = 1109;
    while (state.accounts[String(n)]) n++;
    if (n <= 1199) state.accounts[String(n)] = { id: String(n), name: `صندوق ${state.currencies[to]!.nameAr}`, type: 'asset', parentId: state.accounts['11'] ? '11' : null, isGroup: false, currency: to };
  }
}
