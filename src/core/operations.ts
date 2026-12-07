import { newId } from './ids';
import { allocate } from './commerce';
import { SYSTEM_ACCOUNTS } from './chart-templates';
import type { EntryDraft, LineDraft } from './ledger';
import { roundQty, StockPlanner } from './stock';
import type { AdjustmentKind, AdjustmentLine, BatchMove, CompanyState, JournalEntry, Production, ProductionExtra, StockAdjustment, StockTransfer } from './types';

function fail(message: string): never {
  throw new Error(message);
}

export interface OpsContext {
  state: CompanyState;
  baseCode: string;
  actor: string;
  buildEntry(draft: EntryDraft): JournalEntry;
}

export const ADJUSTMENT_NAMES: Record<AdjustmentKind, string> = {
  opening: 'رصيد افتتاحي',
  count: 'جرد',
  damage: 'تالف / منتهي الصلاحية',
  consumption: 'استهلاك داخلي',
  revalue: 'تعديل سعر الشراء',
};

export const COUNTER_ACCOUNT: Record<AdjustmentKind, string> = {
  opening: SYSTEM_ACCOUNTS.openingBalances,
  count: SYSTEM_ACCOUNTS.countDifferences,
  damage: SYSTEM_ACCOUNTS.damaged,
  consumption: SYSTEM_ACCOUNTS.consumption,
  revalue: SYSTEM_ACCOUNTS.countDifferences,
};

function nextNumber(state: CompanyState, key: string): number {
  return (state.counters[key] ?? 0) + 1;
}

/** قيد يثبت فرق قيمة المخزون مقابل الحساب المناسب. */
function stockEntry(ctx: OpsContext, kind: AdjustmentKind, date: string, value: number, memo: string, id: string, shortfall = 0, counter = COUNTER_ACCOUNT[kind]): JournalEntry | undefined {
  if (value === 0 && shortfall === 0) return undefined;
  const base = { currency: ctx.baseCode, rate: 1 };
  const lines: LineDraft[] = [];
  if (value !== 0) {
    lines.push({ accountId: SYSTEM_ACCOUNTS.inventory, ...(value > 0 ? { debit: value } : { credit: -value }), ...base });
    lines.push({ accountId: counter, ...(value > 0 ? { credit: value } : { debit: -value }), ...base });
  }
  // إدخال على رصيد سالب: تكلفة اللي انباع قبل بتنتقل من المخزون لتكلفة البضاعة المباعة
  if (shortfall > 0) lines.push({ accountId: SYSTEM_ACCOUNTS.cogs, debit: shortfall, ...base }, { accountId: SYSTEM_ACCOUNTS.inventory, credit: shortfall, ...base });
  if (shortfall < 0) lines.push({ accountId: SYSTEM_ACCOUNTS.inventory, debit: -shortfall, ...base }, { accountId: SYSTEM_ACCOUNTS.cogs, credit: -shortfall, ...base });
  return ctx.buildEntry({ date, memo, lines, source: { type: 'adjustment', id }, createdBy: ctx.actor });
}

export interface AdjustDraft {
  kind: Exclude<AdjustmentKind, 'count'>;
  date: string;
  warehouseId?: string;
  lines: { itemId: string; qty: number; unitCost?: number; batch?: string; expiry?: string; serials?: string[] }[];
  memo?: string;
}

/** رصيد افتتاحي (إدخال بكلفة معروفة) أو تالف/استهلاك (إخراج بالتكلفة الوسطية). */
export function buildAdjustment(ctx: OpsContext, d: AdjustDraft): { adjustment: StockAdjustment; entry?: JournalEntry } {
  const { state } = ctx;
  const warehouseId = d.warehouseId ?? Object.keys(state.warehouses)[0] ?? fail('لا يوجد مستودع');
  if (d.lines.length === 0) fail('أضف مادة واحدة على الأقل');
  const planner = new StockPlanner(state);
  const allowNegative = !!state.info?.allowNegativeStock;
  const lines: RawLine[] = d.lines.map((l, i) => {
    const item = state.items[l.itemId] ?? fail(`السطر ${i + 1}: مادة غير موجودة`);
    if (item.kind !== 'stock') fail(`"${item.name}" ليست مادة مخزنية`);
    if (!(l.qty > 0)) fail(`السطر ${i + 1}: الكمية يجب أن تكون أكبر من صفر`);
    const qty = roundQty(l.qty);
    if (d.kind === 'opening') {
      const unitCost = l.unitCost ?? fail(`السطر ${i + 1}: أدخل تكلفة الوحدة`);
      if (!(unitCost >= 0)) fail(`السطر ${i + 1}: تكلفة غير صالحة`);
      const cost = Math.round(unitCost * qty);
      const res = planner.in(item.id, warehouseId, qty, cost, {
        ...(l.batch ? { batch: l.batch } : {}),
        ...(l.expiry ? { expiry: l.expiry } : {}),
        ...(l.serials ? { serials: l.serials } : {}),
        fillShortage: true,
      });
      return { itemId: item.id, qty, cost, ...res };
    }
    const res = planner.out(item.id, warehouseId, qty, { ...(l.batch ? { batch: l.batch } : {}), ...(l.serials ? { serials: l.serials } : {}), allowNegative });
    return { itemId: item.id, qty: -qty, cost: -res.cost, ...(res.batches ? { batches: res.batches } : {}), ...(res.serials ? { serials: res.serials } : {}) };
  });
  return finishAdjustment(ctx, d.kind, d.date, warehouseId, expand(lines), d.memo);
}

export interface RevalueDraft {
  date: string;
  itemId: string;
  /** سعر الشراء الجديد للوحدة الأساسية (بالعملة الأساسية) */
  unitCost: number;
  /** نفس السعر بالعملة اللي انكتب فيها (بيضل يبيّن متل ما هو حتى لو تغيّر سعر الصرف) */
  unitPrice?: { amount: number; currency: string };
  /** كمان صحّح تكلفة البضاعة الموجودة هلق (الكمية ما بتتغيّر) */
  applyToStock: boolean;
  memo?: string;
}

/**
 * «تعديل سعر الشراء» من بطاقة المادة (متل دفترة): بيصير آخر سعر شراء (بيطلع بفواتير الشراء الجاية)،
 * وإذا بدك بتتصحّح قيمة الرصيد الموجود = الكمية × السعر الجديد، بدون ما تتغيّر الكمية.
 * فرق القيمة: إذا المادة ما إلها ولا فاتورة شراء (رصيدها كله افتتاحي) على «الأرصدة الافتتاحية» (تصحيح إدخال غلط ما بيأثر عالربح)،
 * وإلا على «فروقات الجرد والتقييم».
 */
export function buildRevalue(ctx: OpsContext, d: RevalueDraft): { adjustment: StockAdjustment; entry?: JournalEntry } {
  const { state } = ctx;
  const item = state.items[d.itemId] ?? fail('المادة غير موجودة');
  if (item.kind !== 'stock') fail(`"${item.name}" ليست مادة مخزنية`);
  if (!(d.unitCost >= 0) || !Number.isFinite(d.unitCost)) fail('سعر شراء غير صالح');
  const warehouseId = Object.keys(state.warehouses)[0] ?? fail('لا يوجد مستودع');
  const lvl = state.stock[item.id];
  const qty = lvl?.totalQty ?? 0;
  const delta = d.applyToStock && qty > 0 ? Math.round(qty * d.unitCost) - (lvl?.value ?? 0) : 0;
  const purchased = state.invoices.some((i) => i.kind === 'purchase' && !i.voidEntryId && i.lines.some((l) => l.itemId === item.id));
  const counter = purchased ? SYSTEM_ACCOUNTS.countDifferences : SYSTEM_ACCOUNTS.openingBalances;
  const memo = d.memo?.trim() || `تعديل سعر شراء «${item.name}»${delta ? ` وتكلفة الرصيد (${+qty.toFixed(3)} ${item.unit})` : ''}`;
  return finishAdjustment(ctx, 'revalue', d.date, warehouseId, [{ itemId: item.id, qty: 0, cost: delta, unitCost: d.unitCost, ...(d.unitPrice && state.currencies[d.unitPrice.currency] && Number.isFinite(d.unitPrice.amount) && d.unitPrice.amount >= 0 ? { unitPrice: { amount: d.unitPrice.amount, currency: d.unitPrice.currency } } : {}) }], memo, counter);
}

/** سطر تسوية قبل تقسيمه حسب الدفعات. */
interface RawLine {
  itemId: string;
  qty: number;
  cost: number;
  shortfall?: number;
  batches?: BatchMove[];
  serials?: string[];
}

/** السطر المسحوب من أكثر من دفعة يصبح سطراً لكل دفعة، مع توزيع التكلفة عليها. */
function expand(lines: RawLine[]): AdjustmentLine[] {
  return lines.flatMap((l) => {
    const base = { itemId: l.itemId, ...(l.serials ? { serials: l.serials } : {}) };
    const sf = l.shortfall ? { shortfall: l.shortfall } : {};
    if (!l.batches?.length) return [{ ...base, qty: l.qty, cost: l.cost, ...sf }];
    const sign = l.qty < 0 ? -1 : 1;
    const costs = allocate(Math.abs(l.cost), l.batches.map((b) => b.qty));
    return l.batches.map((b, i) => ({
      ...base,
      ...(i === 0 ? sf : {}),
      qty: sign * b.qty,
      cost: sign * costs[i]!,
      batch: b.batch,
      ...(b.expiry ? { expiry: b.expiry } : {}),
    }));
  });
}

function finishAdjustment(
  ctx: OpsContext,
  kind: AdjustmentKind,
  date: string,
  warehouseId: string,
  lines: AdjustmentLine[],
  memo?: string,
  counter?: string,
): { adjustment: StockAdjustment; entry?: JournalEntry } {
  const id = newId();
  const number = nextNumber(ctx.state, 'adjustment');
  const text = memo?.trim() || `${ADJUSTMENT_NAMES[kind]} رقم ${number}`;
  const value = lines.reduce((s, l) => s + l.cost, 0);
  const shortfall = lines.reduce((s, l) => s + (l.shortfall ?? 0), 0);
  const entry = stockEntry(ctx, kind, date, value, text, id, shortfall, counter);
  const adjustment: StockAdjustment = {
    id,
    number,
    kind,
    date,
    warehouseId,
    lines,
    memo: text,
    ...(entry ? { entryId: entry.id } : {}),
    createdBy: ctx.actor,
    createdAt: new Date().toISOString(),
  };
  return { adjustment, ...(entry ? { entry } : {}) };
}

export interface CountDraft {
  date: string;
  warehouseId?: string;
  /** للمواد بالأرقام التسلسلية: serials = الأرقام اللي انلقت فعلاً عالرف (counted = عددها). */
  lines: { itemId: string; counted: number; batch?: string; expiry?: string; serials?: string[] }[];
  memo?: string;
}

/** الجرد: يقارن الكمية الفعلية بالدفترية ويسجّل الفرق بالتكلفة الوسطية. */
export function buildCount(ctx: OpsContext, d: CountDraft): { adjustment: StockAdjustment; entry?: JournalEntry } {
  const { state } = ctx;
  const warehouseId = d.warehouseId ?? Object.keys(state.warehouses)[0] ?? fail('لا يوجد مستودع');
  const planner = new StockPlanner(state);
  const lines: RawLine[] = [];
  for (const l of d.lines) {
    const item = state.items[l.itemId] ?? fail('مادة غير موجودة');
    if (item.kind !== 'stock') continue;
    if (!(l.counted >= 0)) fail(`كمية غير صالحة لـ"${item.name}"`);
    if (item.trackSerial) {
      // جرد بالأرقام: الناقص بيطلع بأرقامه، والزايد (رقم مش بالمخزون) بيدخل بأرقامه
      const found = [...new Set((l.serials ?? []).map((x) => x.trim()).filter(Boolean))];
      const where = state.stock[item.id]?.serials ?? {};
      const book = Object.keys(where).filter((x) => where[x] === warehouseId);
      const missing = book.filter((x) => !found.includes(x));
      const extra = found.filter((x) => !where[x]);
      const elsewhere = found.find((x) => where[x] && where[x] !== warehouseId);
      if (elsewhere) fail(`الرقم ${elsewhere} مسجّل بمستودع «${state.warehouses[where[elsewhere]!]?.name ?? ''}». انقله بتحويل بين المستودعات`);
      if (missing.length) {
        const res = planner.out(item.id, warehouseId, missing.length, { serials: missing, allowNegative: true });
        lines.push({ itemId: item.id, qty: -missing.length, cost: -res.cost, ...(res.serials ? { serials: res.serials } : {}) });
      }
      if (extra.length) {
        const cost = Math.round(planner.unitCost(item.id) * extra.length);
        const res = planner.in(item.id, warehouseId, extra.length, cost, { serials: extra });
        lines.push({ itemId: item.id, qty: extra.length, cost, ...res });
      }
      continue;
    }
    let have: number;
    if (item.trackExpiry && l.batch) {
      have = Object.values(state.stock[item.id]?.batches ?? {}).find((b) => b.warehouseId === warehouseId && b.batch === l.batch)?.qty ?? 0;
    } else have = planner.available(item.id, warehouseId);
    const delta = roundQty(l.counted - have);
    if (delta === 0) continue;
    if (item.trackSerial) fail(`"${item.name}" لها أرقام تسلسلية؛ استخدم التالف أو الرصيد الافتتاحي بالأرقام`);
    if (delta > 0) {
      const cost = Math.round(planner.unitCost(item.id) * delta);
      const res = planner.in(item.id, warehouseId, delta, cost, {
        ...(item.trackExpiry ? { batch: l.batch || `جرد ${d.date}` } : {}),
        ...(l.expiry ? { expiry: l.expiry } : {}),
      });
      lines.push({ itemId: item.id, qty: delta, cost, ...res });
    } else {
      const res = planner.out(item.id, warehouseId, -delta, { ...(l.batch ? { batch: l.batch } : {}), allowNegative: true });
      lines.push({ itemId: item.id, qty: delta, cost: -res.cost, ...(res.batches ? { batches: res.batches } : {}) });
    }
  }
  if (lines.length === 0) fail('لا توجد فروقات في الجرد');
  return finishAdjustment(ctx, 'count', d.date, warehouseId, expand(lines), d.memo);
}

export interface TransferDraft {
  date: string;
  from: string;
  to: string;
  lines: { itemId: string; qty: number; batch?: string; serials?: string[] }[];
  memo?: string;
  dest?: string;
  arrivalOf?: string;
}

export function buildTransfer(ctx: OpsContext, d: TransferDraft): StockTransfer {
  const { state } = ctx;
  if (d.from === d.to) fail('اختر مستودعين مختلفين');
  if (d.lines.length === 0) fail('أضف مادة واحدة على الأقل');
  const planner = new StockPlanner(state);
  const lines = d.lines.map((l) => {
    const item = state.items[l.itemId] ?? fail('مادة غير موجودة');
    if (item.kind !== 'stock') fail(`"${item.name}" ليست مادة مخزنية`);
    if (!(l.qty > 0)) fail('الكمية يجب أن تكون أكبر من صفر');
    const qty = roundQty(l.qty);
    const res = planner.move(item.id, d.from, d.to, qty, { ...(l.batch ? { batch: l.batch } : {}), ...(l.serials ? { serials: l.serials } : {}) });
    return { itemId: item.id, qty, ...res };
  });
  const number = nextNumber(state, 'transfer');
  return {
    id: newId(),
    number,
    date: d.date,
    from: d.from,
    to: d.to,
    lines,
    memo: d.memo?.trim() || `تحويل رقم ${number}`,
    createdBy: ctx.actor,
    ...(d.dest ? { dest: d.dest } : {}),
    ...(d.arrivalOf ? { arrivalOf: d.arrivalOf } : {}),
  };
}

export interface ProductionDraft {
  date: string;
  warehouseId?: string;
  /** weight: حصة المنتج من التكلفة (مثلاً حجمه بالمتر المكعب بالمنشرة)؛ إذا ما انحطّت بتتوزع حسب الكمية. */
  outputs: { itemId: string; qty: number; batch?: string; expiry?: string; weight?: number }[];
  /** مواد أولية محددة يدوياً؛ إن لم تُحدد تُحسب من وصفة كل منتج. */
  inputs?: { itemId: string; qty: number }[];
  memo?: string;
  /** تكاليف غير مخزنية (كهربا، أجار...) بتنضاف لتكلفة المنتج */
  extras?: ProductionExtra[];
}

/** الإنتاج: يُخرج المواد الأولية بتكلفتها ويُدخل المنتجات بنفس القيمة (موزعة حسب الكمية). */
export function buildProduction(ctx: OpsContext, d: ProductionDraft): Production {
  const { state } = ctx;
  const warehouseId = d.warehouseId ?? Object.keys(state.warehouses)[0] ?? fail('لا يوجد مستودع');
  if (d.outputs.length === 0) fail('حدد المنتجات');
  const needs = new Map<string, number>();
  if (d.inputs?.length) {
    for (const i of d.inputs) {
      const item = state.items[i.itemId] ?? fail('مادة أولية غير موجودة');
      if (item.kind !== 'stock') fail(`"${item.name}" يجب أن تكون مادة مخزنية`);
      if (!(i.qty > 0)) fail('كمية المادة الأولية يجب أن تكون أكبر من صفر');
      needs.set(i.itemId, roundQty((needs.get(i.itemId) ?? 0) + i.qty));
    }
  } else {
    for (const o of d.outputs) {
      const item = state.items[o.itemId] ?? fail('منتج غير موجود');
      if (!item.recipe?.length) fail(`"${item.name}" ليس له وصفة؛ حدد المواد الأولية يدوياً`);
      for (const r of item.recipe) needs.set(r.itemId, roundQty((needs.get(r.itemId) ?? 0) + r.qty * o.qty));
    }
  }
  const planner = new StockPlanner(state);
  const allowNegative = !!state.info?.allowNegativeStock;
  const inputs = [...needs].map(([itemId, qty]) => {
    const res = planner.out(itemId, warehouseId, qty, { allowNegative });
    return { itemId, qty, cost: res.cost, ...(res.batches ? { batches: res.batches } : {}) };
  });
  const extras = (d.extras ?? []).filter((x) => x.amount !== 0).map((x, i) => {
    const acc = state.accounts[x.accountId] ?? fail(`التكلفة الإضافية ${i + 1}: الحساب غير موجود`);
    if (acc.isGroup) fail(`«${acc.name}» حساب تجميعي، اختار حساب فرعي`);
    if (acc.id === SYSTEM_ACCOUNTS.inventory) fail('التكلفة الإضافية ما بتنسجّل على حساب المخزون نفسه');
    if (!Number.isInteger(x.amount) || x.amount < 0) fail(`التكلفة الإضافية ${i + 1}: المبلغ غير صحيح`);
    return { accountId: acc.id, amount: x.amount, ...(x.memo?.trim() ? { memo: x.memo.trim() } : {}) };
  });
  const totalCost = inputs.reduce((s, i) => s + i.cost, 0) + extras.reduce((s, x) => s + x.amount, 0);
  const weighted = d.outputs.every((o) => (o.weight ?? 0) > 0);
  const costs = allocate(totalCost, d.outputs.map((o) => (weighted ? o.weight! : o.qty)));
  const outputs = d.outputs.map((o, i) => {
    const item = state.items[o.itemId] ?? fail('منتج غير موجود');
    if (item.kind !== 'stock') fail(`"${item.name}" يجب أن يكون مادة مخزنية`);
    if (!(o.qty > 0)) fail('كمية المنتج يجب أن تكون أكبر من صفر');
    const batch = item.trackExpiry ? o.batch || `إنتاج ${d.date}` : undefined;
    planner.in(item.id, warehouseId, o.qty, costs[i]!, { ...(batch ? { batch } : {}), ...(o.expiry ? { expiry: o.expiry } : {}) });
    return { itemId: item.id, qty: roundQty(o.qty), cost: costs[i]!, ...(batch ? { batch } : {}), ...(o.expiry ? { expiry: o.expiry } : {}) };
  });
  const number = nextNumber(state, 'production');
  return {
    id: newId(),
    number,
    date: d.date,
    warehouseId,
    outputs,
    inputs,
    memo: d.memo?.trim() || `إنتاج رقم ${number}`,
    ...(extras.length ? { extras } : {}),
    createdBy: ctx.actor,
    createdAt: new Date().toISOString(),
  };
}
