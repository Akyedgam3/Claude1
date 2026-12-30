import { newId } from './ids';
import { itemTitle } from './activities';
import { cashAccountFor, SYSTEM_ACCOUNTS } from './chart-templates';
import type { EntryDraft, LineDraft } from './ledger';
import { convertMinor, isUnitPrice } from './money';
import { adjustmentMoves, applyMove, assertMovesPossible, invoiceMoves, negate, productionMoves, roundQty, StockPlanner, transferMoves } from './stock';
import { bookingConflicts } from './halls';
import { cleanWeighing, weighingNet } from './poultry';
import { computeTaxes } from './tax';
import { whatsappGroupLink } from './whatsapp';
import type { CompanyEvent, CostParts, CompanyState, ExtraCost, FabricRoll, Invoice, InvoiceKind, InvoiceLine, JournalEntry, LengthUnit, Order, Quote, RepairOrder, Shipment, ShipmentStatus, SiteJob, SiteJobLine, StoneBlock, TailorOrder, Weighing, WorkOrder, WorkStage , Party } from './types';

function fail(message: string): never {
  throw new Error(message);
}

/** المسوّق: إلو نسبة، أو مبلغ ثابت على كل فاتورة */
/** رقم الفاتورة يلي بينعرض: الرقم اليدوي (رقم الورقة أو فاتورة المورد) إذا انكتب، وإلا رقم البرنامج. */
export function invoiceNo(inv: Pick<Invoice, 'number' | 'ref'>): string {
  return inv.ref?.trim() || String(inv.number);
}

export function isMarketer(p: Party | undefined | null): p is Party {
  if (!p) return false;
  return p.commissionMode === 'fixed' ? (p.commissionFixed ?? 0) > 0 : (p.marketerRate ?? 0) > 0;
}

/** وصف عمولة المسوّق بكلمتين: «15% من الربح»، «5% من الفاتورة»، «مبلغ ثابت». */
export function marketerTerms(p: Party): string {
  if (p.commissionMode === 'fixed') return 'مبلغ ثابت على كل فاتورة';
  return `${p.marketerRate ?? 0}% ${p.commissionMode === 'total' ? 'من إجمالي الفاتورة' : 'من الربح'}`;
}

export const INVOICE_KIND_NAMES: Record<InvoiceKind, string> = {
  sale: 'فاتورة مبيع',
  purchase: 'فاتورة شراء',
  sale_return: 'مرتجع مبيع',
  purchase_return: 'مرتجع شراء',
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function checkDate(state: CompanyState, date: string): void {
  if (!DATE_RE.test(date)) fail(`تاريخ غير صالح: ${date}`);
  const locked = state.info?.lockedUntil;
  if (locked && date <= locked) fail(`الفترة حتى ${locked} مقفلة، لا يمكن تسجيل حركات بتاريخ ${date}`);
}

function invoiceVoided(state: CompanyState, invoiceId: string | undefined): boolean {
  return !!invoiceId && !!state.invoices.find((i) => i.id === invoiceId)?.voidEntryId;
}

// ───────────── التحقق ─────────────

export function validateCommerceEvent(state: CompanyState, event: CompanyEvent): void {
  switch (event.type) {
    case 'counter.set': {
      if (!Number.isSafeInteger(event.value) || event.value < 0) fail('الرقم غير صالح');
      const last = Math.max(0, ...state.invoices.filter((x) => x.kind === event.key).map((x) => x.number));
      if (event.value < last) fail('الرقم أصغر من آخر فاتورة');
      return;
    }
    case 'party.saved':
      if (!event.party.name.trim()) fail('الاسم مطلوب');
      if (event.party.marketerRate !== undefined && !(event.party.marketerRate > 0 && event.party.marketerRate <= 100)) fail('نسبة المسوّق بين 0 و100');
      if (event.party.commissionFixed !== undefined && !(Number.isSafeInteger(event.party.commissionFixed) && event.party.commissionFixed >= 0)) fail('مبلغ العمولة غير صالح');
      if (event.party.marketerBasis !== undefined && event.party.marketerBasis !== 'sales' && event.party.marketerBasis !== 'profit') fail('أساس عمولة المسوّق غير معروف');
      if (event.party.priceTier !== undefined && !['retail', 'wholesale', 'bulk', 'agent', 'special'].includes(event.party.priceTier)) fail('نوع الزبون غير معروف');
      if (event.party.waGroup !== undefined && !whatsappGroupLink(event.party.waGroup)) fail('رابط مجموعة الواتساب غير صالح (لازم يبلّش بـ chat.whatsapp.com)');
      if (event.party.priceList !== undefined && event.party.priceList !== 'cost' && event.party.priceList !== 'free' && !state.info?.priceLists?.some((l) => l.id === event.party.priceList)) fail('قائمة الأسعار غير موجودة');
      return;
    case 'warehouse.saved':
      if (!event.warehouse.name.trim()) fail('اسم المستودع مطلوب');
      if (event.warehouse.country !== undefined && !event.warehouse.country.trim()) fail('اختار البلد');
      return;
    case 'item.saved': {
      const item = event.item;
      if (!item.name.trim()) fail('اسم المادة مطلوب');
      if (!item.code.trim()) fail('رمز المادة مطلوب');
      // المواد المحذوفة (المؤرشفة) ما بتحجز رمزها ولا باركودها
      // لفّة وحدة بدون نسخ؛ وبالدفعات (saveItems) انفحص الرمز والباركود للكل مرة وحدة
      const barcodes = new Set([item.barcode, ...(item.units ?? []).map((u) => u.barcode)].filter(Boolean) as string[]);
      for (const id in event.checked ? {} : state.items) {
        const i = state.items[id]!;
        if (i.id === item.id || i.archived) continue;
        if (i.code === item.code) fail(`الرمز ${item.code} مستخدم لمادة أخرى`);
        if (!barcodes.size) continue;
        if (i.barcode && barcodes.has(i.barcode)) fail(`الباركود ${i.barcode} مستخدم لمادة أخرى`);
        for (const u of i.units ?? []) if (u.barcode && barcodes.has(u.barcode)) fail(`الباركود ${u.barcode} مستخدم لمادة أخرى`);
      }
      if (!state.currencies[item.priceCurrency]) fail('عملة السعر غير معرّفة');
      if (item.dealerId && !state.dealers?.[item.dealerId]) fail('المورّد غير موجود');
      if (item.listPrice !== undefined && (!Number.isSafeInteger(item.listPrice) || item.listPrice < 0)) fail('سعر النشرة غير صالح');
      if (item.buyDiscount !== undefined && !(item.buyDiscount >= 0 && item.buyDiscount <= 100)) fail('حسم الشراء بين 0 و100');
      for (const p of [item.price, item.wholesalePrice, item.bulkPrice, item.agentPrice, item.specialPrice, item.dealerPrice, item.consumerPrice, ...(item.units ?? []).map((u) => u.price)]) {
        if (p !== undefined && !isUnitPrice(p)) fail('سعر غير صالح');
      }
      for (const u of item.units ?? []) {
        if (!u.name.trim() || !(u.factor > 0)) fail('وحدة غير صالحة: يجب إدخال الاسم ومعامل التحويل');
        if (u.name === item.unit) fail('اسم الوحدة الإضافية يطابق الوحدة الأساسية');
      }
      if (item.kind === 'composite') {
        if (!item.recipe?.length) fail('الصنف المركّب يحتاج مكوّنات');
      }
      for (const r of item.recipe ?? []) {
        const c = state.items[r.itemId] ?? fail('مكوّن غير موجود');
        if (c.kind !== 'stock') fail(`المكوّن "${c.name}" يجب أن يكون مادة مخزنية`);
        if (r.itemId === item.id) fail('لا يمكن أن يكون الصنف مكوّناً لنفسه');
        if (!(r.qty > 0)) fail('كمية المكوّن يجب أن تكون أكبر من صفر');
      }
      const existing = state.items[item.id];
      const lvl = state.stock[item.id];
      if (existing && lvl && lvl.totalQty !== 0) {
        if (existing.kind !== item.kind) fail('لا يمكن تغيير نوع مادة لها رصيد في المخزون');
        if (!!existing.trackExpiry !== !!item.trackExpiry) fail('لا يمكن تغيير تتبّع الصلاحية لمادة لها رصيد');
        if (!!existing.trackSerial !== !!item.trackSerial) fail('لا يمكن تغيير تتبّع الأرقام التسلسلية لمادة لها رصيد');
      }
      return;
    }
    case 'vehicle.saved':
      if (!state.parties[event.vehicle.partyId]) fail('صاحب السيارة/الجهاز غير موجود');
      if ((event.vehicle.kind ?? 'vehicle') === 'vehicle' && !event.vehicle.plate.trim()) fail('رقم اللوحة مطلوب');
      if (!event.vehicle.make.trim()) fail('النوع / الماركة مطلوب');
      return;
    case 'repair.saved': {
      const r = event.repair;
      if (!state.vehicles[r.vehicleId]) fail('السيارة/الجهاز غير موجود');
      if (!state.parties[r.partyId]) fail('الزبون غير موجود');
      if (!state.currencies[r.currency]) fail('عملة غير معرّفة');
      for (const p of r.parts) {
        if (!state.items[p.itemId]) fail('قطعة غير موجودة في أمر الإصلاح');
        if (!(p.qty > 0)) fail('كمية القطعة يجب أن تكون أكبر من صفر');
      }
      for (const l of r.labor) if (l.cost !== undefined && (!Number.isSafeInteger(l.cost) || l.cost < 0)) fail('رأس مال القطعة غير صالح');
      for (const l of r.labor) if (l.supplierId && !state.parties[l.supplierId]) fail('المورد اللي أخدت منه القطعة غير موجود');
      const existing = state.repairs[r.id];
      if (existing?.status === 'invoiced' && r.status !== 'invoiced' && !invoiceVoided(state, existing.invoiceId)) {
        fail('أمر الإصلاح مفوتر ولا يمكن تعديل حالته');
      }
      return;
    }
    case 'table.saved':
      if (!event.table.name.trim()) fail('اسم الطاولة مطلوب');
      return;
    case 'order.saved': {
      const o = event.order;
      if (o.tableId && !state.tables[o.tableId]) fail('الطاولة غير موجودة');
      for (const l of o.lines) {
        if (!state.items[l.itemId]) fail('صنف غير موجود في الطلب');
        if (!(l.qty > 0)) fail('الكمية يجب أن تكون أكبر من صفر');
      }
      if (o.discount !== undefined && (!Number.isSafeInteger(o.discount) || o.discount < 0)) fail('خصم غير صالح');
      if (o.deliveryFee !== undefined && (!Number.isSafeInteger(o.deliveryFee) || o.deliveryFee < 0)) fail('أجور توصيل غير صالحة');
      if (o.servicePercent !== undefined && !(o.servicePercent >= 0 && o.servicePercent <= 50)) fail('نسبة الخدمة بين 0 و 50');
      if (o.partyId && !state.parties[o.partyId]) fail('الزبون غير موجود');
      const existing = state.orders[o.id];
      if (existing && existing.status !== 'open') fail('الطلب مغلق ولا يمكن تعديله');
      if (o.status === 'open' && o.tableId) {
        const busy = Object.values(state.orders).find((x) => x.id !== o.id && x.status === 'open' && x.tableId === o.tableId);
        if (busy) fail(`الطاولة عليها طلب مفتوح رقم ${busy.number}`);
      }
      return;
    }
    case 'appointment.saved': {
      const a = event.appointment;
      if (!state.parties[a.partyId]) fail('المراجع غير موجود');
      if (!DATE_RE.test(a.date) || !/^\d{2}:\d{2}$/.test(a.time)) fail('تاريخ أو وقت غير صالح');
      if (a.itemId && !state.items[a.itemId]) fail('الخدمة غير موجودة');
      const prev = state.appointments[a.id];
      if (prev?.invoiceId && a.status !== 'done' && !invoiceVoided(state, prev.invoiceId)) fail('الموعد مفوتر');
      return;
    }
    case 'draft.saved': {
      const d = event.draft;
      if (!(d.kind in INVOICE_KIND_NAMES)) fail('نوع فاتورة غير معروف');
      if (!DATE_RE.test(d.date)) fail('تاريخ غير صالح');
      if (d.partyId && !state.parties[d.partyId]) fail('الزبون أو المورد غير موجود');
      if (!state.currencies[d.currency]) fail('عملة غير معروفة');
      if (!Array.isArray(d.lines) || d.lines.length > 2000) fail('مسودة غير صالحة');
      if (JSON.stringify(d.data ?? null).length > 1_500_000) fail('المسودة كبيرة كتير');
      return;
    }
    case 'draft.deleted':
      if (!state.drafts?.[event.id]) fail('المسودة غير موجودة');
      return;
    case 'party.reminded':
      if (!state.parties[event.partyId]) fail('الشخص غير موجود');
      return;
    case 'import.saved':
      if (!event.imp.id || !Array.isArray(event.imp.itemIds)) fail('استيراد غير صالح');
      return;
    case 'collect.ran':
      return;
    case 'commission.toggled': {
      const inv = state.invoices.find((i) => i.id === event.invoiceId);
      if (!inv?.marketerId) fail('الفاتورة ما إلها مسوّق');
      return;
    }
    case 'quote.saved': {
      const q = event.quote;
      if (!DATE_RE.test(q.date) || (q.validUntil && !DATE_RE.test(q.validUntil))) fail('تاريخ غير صالح');
      if (q.partyId && !state.parties[q.partyId]) fail('الزبون غير موجود');
      if (!state.currencies[q.currency]) fail('عملة غير معروفة');
      for (const l of q.lines) {
        if (l.itemId && !state.items[l.itemId]) fail(`مادة غير موجودة: ${l.description}`);
        if (!(l.qty > 0) || !isUnitPrice(l.price)) fail(`كمية أو سعر غير صالح: ${l.description}`);
        if (l.discount !== undefined && (!Number.isSafeInteger(l.discount) || l.discount < 0)) fail('خصم غير صالح');
      }
      for (const t of q.taxIds) if (!state.taxes[t]) fail('ضريبة غير معروفة');
      const prev = state.quotes[q.id];
      if (prev && prev.number !== q.number) fail('لا يمكن تغيير رقم العرض');
      if (prev?.invoiceId && !invoiceVoided(state, prev.invoiceId) && (q.status !== 'converted' || q.invoiceId !== prev.invoiceId)) fail('العرض تحوّل إلى فاتورة');
      return;
    }
    case 'tailor.saved': {
      const o = event.order;
      if (!state.parties[o.partyId]) fail('الزبون غير موجود');
      if (!DATE_RE.test(o.date) || (o.dueDate && !DATE_RE.test(o.dueDate)) || (o.fittingDate && !DATE_RE.test(o.fittingDate))) fail('تاريخ غير صالح');
      if (!state.currencies[o.currency]) fail('عملة غير معروفة');
      for (const g of o.garments) {
        if (!g.description.trim()) fail('اكتب نوع القطعة');
        if (!(g.qty > 0) || !Number.isSafeInteger(g.price) || g.price < 0) fail(`كمية أو أجرة غير صالحة: ${g.description}`);
      }
      for (const f of o.fabrics) {
        const item = state.items[f.itemId] ?? fail('قماش غير موجود في المواد');
        if (item.kind === 'composite') fail(`لا يمكن استخدام ${item.name} كقماش`);
        if (!(f.qty > 0) || !Number.isSafeInteger(f.price) || f.price < 0) fail(`كمية أو سعر غير صالح: ${item.name}`);
      }
      const prev = state.tailorOrders[o.id];
      if (prev && prev.number !== o.number) fail('لا يمكن تغيير رقم الطلب');
      if (prev?.invoiceId && !invoiceVoided(state, prev.invoiceId) && (o.status !== 'delivered' || o.invoiceId !== prev.invoiceId)) fail('الطلب مسلّم ومفوتر؛ ألغِ الفاتورة أولاً لتعديله');
      return;
    }
    case 'partner.saved': {
      const p = event.partner;
      if (!p.id || !p.name?.trim()) fail('اسم الشريك مطلوب');
      if (p.profitPercent !== undefined && (!Number.isFinite(p.profitPercent) || p.profitPercent < 0 || p.profitPercent > 100)) fail('نسبة الأرباح لازم تكون بين 0 و 100');
      const others = Object.values(state.partners ?? {}).filter((x) => x.id !== p.id && x.active && x.profitPercent !== undefined);
      if (p.active && p.profitPercent !== undefined && others.reduce((s, x) => s + x.profitPercent!, p.profitPercent) > 100.0001) fail('مجموع نسب الأرباح للشركاء أكتر من 100٪');
      return;
    }
    case 'employee.saved': {
      const e = event.employee;
      if (!e.id || !e.name?.trim()) fail('اسم الموظف مطلوب');
      if (!Number.isSafeInteger(e.salary) || e.salary < 0) fail('الراتب غير صالح');
      if (!['monthly', 'weekly', 'daily'].includes(e.payPeriod)) fail('فترة الراتب غير صالحة');
      return;
    }
    case 'sitejob.saved': {
      const j = event.job;
      if (!state.parties[j.partyId]) fail('الزبون غير موجود');
      if (!DATE_RE.test(j.date) || (j.startDate && !DATE_RE.test(j.startDate)) || (j.endDate && !DATE_RE.test(j.endDate))) fail('تاريخ غير صالح');
      if (!state.currencies[j.currency]) fail('عملة غير معروفة');
      if (!Number.isSafeInteger(j.rate) || j.rate < 0) fail('سعر المتر غير صالح');
      if (j.lines.length + j.extras.length === 0) fail('أضف بند واحد على الأقل');
      for (const l of j.lines) {
        const where = `${l.room} — ${l.name}`;
        if (!l.room?.trim() || !l.name?.trim()) fail('اكتب اسم الغرفة والبند');
        if (!['area', 'length', 'count'].includes(l.kind)) fail(`طريقة قياس غير معروفة: ${where}`);
        if (!(Number.isFinite(l.length) && l.length > 0 && l.length < 100000)) fail(`الطول غير صالح: ${where}`);
        if (l.kind === 'area' && !(Number.isFinite(l.width) && l.width! > 0 && l.width! < 100000)) fail(`العرض غير صالح: ${where}`);
        if (!(Number.isFinite(l.factor) && l.factor > 0 && l.factor <= 100)) fail(`المعامل غير صالح: ${where}`);
        if (l.price !== undefined && (!Number.isSafeInteger(l.price) || l.price < 0)) fail(`السعر غير صالح: ${where}`);
      }
      for (const x of [...j.extras, ...j.costs]) {
        if (!x.description.trim()) fail('اكتب وصف الإضافة أو التكلفة');
        if (!Number.isSafeInteger(x.amount) || x.amount < 0) fail(`مبلغ غير صالح: ${x.description}`);
      }
      if (j.discount !== undefined && (!Number.isSafeInteger(j.discount) || j.discount < 0)) fail('خصم غير صالح');
      const prev = state.siteJobs[j.id];
      if (prev && prev.number !== j.number) fail('لا يمكن تغيير رقم المشروع');
      if (prev?.invoiceId && !invoiceVoided(state, prev.invoiceId) && (j.status !== 'invoiced' || j.invoiceId !== prev.invoiceId)) fail('المشروع مفوتر؛ ألغِ الفاتورة أولاً لتعديله');
      return;
    }
    case 'shipment.saved': {
      const s = event.shipment;
      if (!state.parties[s.partyId]) fail('صاحب البضاعة غير موجود');
      if (!DATE_RE.test(s.date)) fail('تاريخ غير صالح');
      if (!state.currencies[s.currency]) fail('عملة غير معروفة');
      if (!SHIPMENT_STATUSES.includes(s.status)) fail('حالة الشحنة غير معروفة');
      for (const x of [...s.charges, ...s.costs]) {
        if (!x.description?.trim()) fail('اكتب وصف البند');
        if (!Number.isSafeInteger(x.amount) || x.amount < 0) fail(`مبلغ غير صالح: ${x.description}`);
      }
      for (const n of [s.packages, s.weight]) if (n !== undefined && !(Number.isFinite(n) && n >= 0)) fail('العدد أو الوزن غير صالح');
      const prev = state.shipments?.[s.id];
      if (prev && prev.number !== s.number) fail('لا يمكن تغيير رقم الشحنة');
      if (prev?.invoiceId && !invoiceVoided(state, prev.invoiceId) && (s.status !== 'invoiced' || s.invoiceId !== prev.invoiceId)) fail('الشحنة مفوترة؛ ألغِ الفاتورة أولاً لتعديلها');
      return;
    }
    case 'woodlot.saved': {
      const w = event.lot;
      if (!DATE_RE.test(w.date)) fail('تاريخ غير صالح');
      if (!w.title?.trim() || w.title.length > 120) fail('اكتب نوع الحطب');
      if (!Number.isSafeInteger(w.cost) || w.cost <= 0) fail('قيمة الحمولة لازم تكون أكبر من صفر');
      if (w.supplierId && !state.parties[w.supplierId]) fail('المورد غير موجود');
      if (!['open', 'closed', 'cancelled'].includes(w.status)) fail('حالة غير صالحة');
      const prev = state.woodLots?.[w.id];
      if (prev && (prev.cost !== w.cost || prev.purchaseEntryId !== w.purchaseEntryId)) fail('ما بتتغيّر قيمة الحمولة بعد تسجيلها');
      return;
    }
    case 'haul.saved': {
      const h = event.haul;
      if (!DATE_RE.test(h.date)) fail('تاريخ غير صالح');
      if (!state.items[h.itemId]) fail('المادة غير موجودة');
      if (!(h.qty > 0) || !Number.isFinite(h.qty)) fail('الوزن لازم يكون أكبر من صفر');
      if (!state.currencies[h.currency]) fail('العملة غير معروفة');
      for (const p of [h.supplierId, h.customerId, h.freightPartyId]) if (p && !state.parties[p]) fail('الشخص غير موجود');
      if (!['active', 'cancelled'].includes(h.status)) fail('حالة غير صالحة');
      for (const t of [h.vehicle, h.driver, h.ticket, h.notes]) if (t && t.length > 300) fail('النص طويل');
      const prev = state.hauls?.[h.id];
      if (prev && prev.number !== h.number) fail('لا يمكن تغيير رقم الحمولة');
      return;
    }
    case 'woodexpense.saved': {
      const x = event.expense;
      if (!DATE_RE.test(x.date)) fail('تاريخ غير صالح');
      if (!x.kind?.trim()) fail('اكتب نوع المصروف');
      if (!Number.isSafeInteger(x.amount) || x.amount <= 0) fail('المبلغ لازم يكون أكبر من صفر');
      if (x.lotId && !state.woodLots?.[x.lotId]) fail('الحمولة غير موجودة');
      return;
    }
    case 'netsub.saved': {
      const s = event.sub;
      if (!state.parties[s.partyId]) fail('المشترك غير موجود');
      if (!s.plan?.trim() || s.plan.length > 80) fail('اكتب اسم الباقة');
      if (!state.currencies[s.currency]) fail('عملة غير معروفة');
      if (!Number.isSafeInteger(s.price) || s.price < 0) fail('سعر الباقة غير صالح');
      if (!(Number.isInteger(s.months) && s.months >= 1 && s.months <= 36)) fail('مدة التجديد غير صالحة');
      if (!DATE_RE.test(s.start) || !DATE_RE.test(s.paidUntil)) fail('تاريخ غير صالح');
      for (const t of [s.username, s.ip, s.device, s.location]) if (t !== undefined && t.length > 120) fail('النص طويل');
      if (s.notes !== undefined && s.notes.length > 500) fail('الملاحظات طويلة');
      const prev = state.netSubs?.[s.id];
      if (prev && prev.number !== s.number) fail('لا يمكن تغيير رقم الاشتراك');
      return;
    }
    case 'netsub.deleted':
      if (!state.netSubs?.[event.subId]) fail('الاشتراك غير موجود');
      return;
    case 'fxboard.saved': {
      const b = event.board;
      if (!DATE_RE.test(b.date)) fail('تاريخ غير صالح');
      const seen = new Set<string>();
      for (const r of b.rates) {
        if (!state.currencies[r.currency] || r.currency === state.info?.baseCurrency) fail(`عملة غير صالحة بالنشرة: ${r.currency}`);
        if (seen.has(r.currency)) fail('العملة مكررة بالنشرة');
        seen.add(r.currency);
        if (!(r.buy > 0 && r.sell > 0 && Number.isFinite(r.buy) && Number.isFinite(r.sell))) fail(`سعر غير صالح: ${state.currencies[r.currency]?.nameAr ?? r.currency}`);
        if (r.buy > r.sell) fail(`سعر الشراء أعلى من المبيع: ${state.currencies[r.currency]?.nameAr ?? r.currency}`);
      }
      return;
    }
    case 'fxdeal.saved': {
      const d = event.deal;
      if (!DATE_RE.test(d.date)) fail('تاريخ غير صالح');
      for (const x of [d.give, d.take]) {
        if (!state.currencies[x.currency]) fail('عملة غير معروفة');
        if (!Number.isSafeInteger(x.amount) || x.amount <= 0) fail('المبلغ لازم يكون أكبر من صفر');
      }
      if (d.give.currency === d.take.currency) fail('اختار عملتين مختلفتين');
      if (d.partyId && !state.parties[d.partyId]) fail('الزبون غير موجود');
      const prev = state.fxDeals?.[d.id];
      if (prev && prev.number !== d.number) fail('لا يمكن تغيير رقم العملية');
      return;
    }
    case 'remit.saved': {
      const r = event.remit;
      if (!DATE_RE.test(r.date)) fail('تاريخ غير صالح');
      if (!['out', 'in'].includes(r.direction) || !['pending', 'delivered', 'cancelled'].includes(r.status)) fail('حوالة غير صالحة');
      if (!r.sender?.trim() || !r.receiver?.trim()) fail('اكتب اسم المرسل والمستلم');
      if (!state.parties[r.correspondentId]) fail('اختار المكتب (الوكيل)');
      if (!state.currencies[r.currency]) fail('عملة غير معروفة');
      if (!Number.isSafeInteger(r.amount) || r.amount <= 0) fail('مبلغ الحوالة لازم يكون أكبر من صفر');
      if (!Number.isSafeInteger(r.fee) || r.fee < 0) fail('العمولة غير صالحة');
      if (!/^[0-9A-Za-z-]{3,20}$/.test(r.code)) fail('رمز الحوالة غير صالح');
      for (const t of [r.sender, r.receiver, r.destination, r.notes]) if (t !== undefined && t.length > 300) fail('النص طويل');
      const prev = state.remittances?.[r.id];
      if (prev && prev.number !== r.number) fail('لا يمكن تغيير رقم الحوالة');
      return;
    }
    case 'booking.saved': {
      const b = event.booking;
      if (!state.parties[b.partyId]) fail('الزبون غير موجود');
      if (!DATE_RE.test(b.date)) fail('تاريخ غير صالح');
      if (!b.hall?.trim()) fail('اختار الصالة');
      if (!['morning', 'evening', 'full'].includes(b.period)) fail('الفترة غير صالحة');
      if (!state.currencies[b.currency]) fail('عملة غير معروفة');
      if (b.guests !== undefined && !(Number.isInteger(b.guests) && b.guests >= 0 && b.guests < 100000)) fail('عدد الضيوف غير صالح');
      if (b.extras !== undefined && !(b.extras.trim() && b.extras.length <= 300)) fail('الإضافات طويلة');
      for (const t of [b.startTime, b.endTime]) if (t !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) fail('ساعة غير صالحة');
      if (b.groomPhone !== undefined && !(b.groomPhone.trim() && b.groomPhone.length <= 30)) fail('رقم العريس غير صالح');
      for (const l of b.lines) {
        if (!l.name?.trim()) fail('اكتب اسم الخدمة');
        if (!(Number.isFinite(l.qty) && l.qty >= 0 && l.qty < 1e6) || !Number.isSafeInteger(l.price) || l.price < 0) fail(`كمية أو سعر غير صالح: ${l.name}`);
      }
      if (b.discount !== undefined && (!Number.isSafeInteger(b.discount) || b.discount < 0)) fail('خصم غير صالح');
      const clash = bookingConflicts(state, b)[0];
      if (clash) fail(`${b.hall} محجوزة بهاليوم (${clash.eventType}${clash.title ? ` — ${clash.title}` : ''}، حجز رقم ${clash.number})`);
      const prev = state.bookings?.[b.id];
      if (prev && prev.number !== b.number) fail('لا يمكن تغيير رقم الحجز');
      if (prev?.invoiceId && !invoiceVoided(state, prev.invoiceId) && (b.status !== 'invoiced' || b.invoiceId !== prev.invoiceId)) fail('الحجز مفوتر؛ ألغِ الفاتورة أولاً لتعديله');
      return;
    }
    case 'booking.deleted': {
      const b = state.bookings?.[event.bookingId] ?? fail('الحجز غير موجود');
      if (b.invoiceId && !invoiceVoided(state, b.invoiceId)) fail('الحجز مفوتر؛ ألغِ الفاتورة أولاً لتحذفه');
      if (b.deposits.some((d) => !state.voided[d.entryId])) fail('على الحجز عربون؛ رجّعه أولاً');
      return;
    }
    case 'dealer.deleted': {
      const d = state.dealers?.[event.dealerId] ?? fail('المورّد غير موجود');
      if ((state.dealerSales ?? []).some((s) => s.dealerId === d.id && !s.voided) || (state.dealerMoves ?? []).some((m) => m.dealerId === d.id && !m.voided)) fail('على المورّد مبيعات أو حركات؛ ألغِها أول، أو خلّيه «موقوف»');
      if (Object.values(state.items).some((i) => i.dealerId === d.id && !i.archived)) fail('في مواد خاصة بهالمورّد؛ احذفها أو حوّلها أول');
      return;
    }
    case 'dealer.saved': {
      const d = event.dealer;
      if (!d.name.trim()) fail('اكتب اسم المورّد');
      if (!state.parties[d.partyId]) fail('حساب المورّد غير موجود');
      return;
    }
    case 'dealersale.posted': {
      const x = event.sale;
      if (!state.dealers?.[x.dealerId]) fail('المورّد غير موجود');
      if (!DATE_RE.test(x.date)) fail('تاريخ غير صالح');
      if (!x.lines.length) fail('الفاتورة فاضية');
      for (const l of x.lines) {
        if (!state.items[l.itemId]) fail('مادة غير موجودة');
        if (!(l.qty > 0) || !Number.isSafeInteger(l.price) || l.price < 0 || !Number.isSafeInteger(l.cost)) fail(`كمية أو سعر غير صالح: ${l.name}`);
      }
      if (!Number.isSafeInteger(x.discount) || x.discount < 0 || !Number.isSafeInteger(x.total) || x.total < 0) fail('مبلغ غير صالح');
      return;
    }
    case 'dealersale.voided': {
      const x = (state.dealerSales ?? []).find((s) => s.id === event.saleId) ?? fail('الفاتورة غير موجودة');
      if (x.voided) fail('الفاتورة ملغاة من قبل');
      return;
    }
    case 'dealermove.posted': {
      const m = event.move;
      if (!state.dealers?.[m.dealerId]) fail('المورّد غير موجود');
      if (!DATE_RE.test(m.date)) fail('تاريخ غير صالح');
      if (!Number.isSafeInteger(m.amount) || m.amount <= 0) fail('المبلغ لازم يكون أكبر من صفر');
      for (const l of m.lines ?? []) {
        const it = state.items[l.itemId] ?? fail('مادة غير موجودة');
        if (it.dealerId !== m.dealerId) fail(`«${it.name}» مش من بضاعة هالمورّد`);
        if (!(l.qty > 0) || !Number.isSafeInteger(l.cost) || l.cost < 0) fail(`كمية أو تكلفة غير صالحة: ${it.name}`);
      }
      return;
    }
    case 'dealermove.voided': {
      const m = (state.dealerMoves ?? []).find((x) => x.id === event.moveId) ?? fail('الحركة غير موجودة');
      if (m.voided) fail('الحركة ملغاة من قبل');
      return;
    }
    case 'solar.saved': {
      const p = event.project;
      if (!state.parties[p.partyId]) fail('الزبون غير موجود');
      if (!DATE_RE.test(p.date) || (p.installDate && !DATE_RE.test(p.installDate))) fail('تاريخ غير صالح');
      if (!state.currencies[p.currency]) fail('عملة غير معروفة');
      if (!['quote', 'accepted', 'installed', 'invoiced', 'cancelled'].includes(p.status)) fail('الحالة غير صالحة');
      for (const l of p.loads) {
        if (!l.name?.trim()) fail('اكتب اسم الجهاز');
        const ok = [l.watts, l.qty, l.dayHours, l.nightHours].every((x) => Number.isFinite(x) && x >= 0) && l.watts < 1e6 && l.qty < 1e4 && l.dayHours + l.nightHours <= 24;
        if (!ok) fail(`أرقام غير صالحة: ${l.name}`);
      }
      if (p.design && ![p.design.sunHours, p.design.panelWatts, p.design.batteryKwh].every((x) => Number.isFinite(x) && x > 0 && x < 1e5)) fail('معطيات الحساب غير صالحة');
      for (const l of p.lines) {
        if (!l.name?.trim()) fail('اكتب اسم البند');
        if (!['panel', 'inverter', 'battery', 'other', 'labor'].includes(l.part)) fail(`نوع غير معروف: ${l.name}`);
        if (l.itemId && !state.items[l.itemId]) fail(`المادة غير موجودة: ${l.name}`);
        if (!(Number.isFinite(l.qty) && l.qty >= 0 && l.qty < 1e6) || !Number.isSafeInteger(l.price) || l.price < 0) fail(`كمية أو سعر غير صالح: ${l.name}`);
        if (l.warrantyMonths !== undefined && !(Number.isInteger(l.warrantyMonths) && l.warrantyMonths >= 0 && l.warrantyMonths <= 600)) fail(`مدة الكفالة غير صالحة: ${l.name}`);
        if (l.serials && (l.serials.length > 500 || l.serials.some((x) => !x.trim() || x.length > 80))) fail(`أرقام تسلسلية غير صالحة: ${l.name}`);
      }
      for (const v of p.visits ?? []) if (!DATE_RE.test(v.date) || !v.note.trim()) fail('زيارة صيانة غير صالحة');
      if (p.discount !== undefined && (!Number.isSafeInteger(p.discount) || p.discount < 0)) fail('خصم غير صالح');
      const prev = state.solarProjects?.[p.id];
      if (prev && prev.number !== p.number) fail('لا يمكن تغيير رقم المنظومة');
      if (prev?.invoiceId && !invoiceVoided(state, prev.invoiceId) && (p.status !== 'invoiced' || p.invoiceId !== prev.invoiceId)) fail('المنظومة مفوترة؛ ألغِ الفاتورة أولاً لتعديلها');
      return;
    }
    case 'printjob.saved': {
      const j = event.job;
      if (!state.parties[j.partyId]) fail('الزبون غير موجود');
      if (!DATE_RE.test(j.date) || (j.due && !DATE_RE.test(j.due))) fail('تاريخ غير صالح');
      if (!state.currencies[j.currency]) fail('عملة غير معروفة');
      if (j.lines.length + j.extras.length === 0) fail('أضف بند واحد على الأقل');
      for (const l of j.lines) {
        if (!l.name?.trim()) fail('اكتب اسم البند');
        if (!['area', 'pages', 'count'].includes(l.kind)) fail(`طريقة حساب غير معروفة: ${l.name}`);
        if (!(Number.isFinite(l.qty) && l.qty > 0 && l.qty < 1e7)) fail(`العدد غير صالح: ${l.name}`);
        if (l.kind === 'area' && !([l.width, l.height].every((x) => Number.isFinite(x) && x! > 0 && x! < 1000))) fail(`القياس غير صالح: ${l.name}`);
        if (l.kind === 'pages' && !(Number.isInteger(l.pages) && l.pages! > 0 && l.pages! < 1e6)) fail(`عدد الصفحات غير صالح: ${l.name}`);
        if (!Number.isSafeInteger(l.price) || l.price < 0) fail(`السعر غير صالح: ${l.name}`);
        if (l.material) {
          const it = state.items[l.material.itemId];
          if (!it || it.kind !== 'stock') fail(`مادة الطباعة غير موجودة: ${l.name}`);
          if (!(Number.isFinite(l.material.qty) && l.material.qty > 0)) fail(`كمية المادة غير صالحة: ${l.name}`);
        }
      }
      for (const x of j.extras) {
        if (!x.description.trim()) fail('اكتب وصف الإضافة');
        if (!Number.isSafeInteger(x.amount) || x.amount < 0) fail(`مبلغ غير صالح: ${x.description}`);
      }
      if (j.discount !== undefined && (!Number.isSafeInteger(j.discount) || j.discount < 0)) fail('خصم غير صالح');
      const prev = state.printJobs?.[j.id];
      if (prev && prev.number !== j.number) fail('لا يمكن تغيير رقم الطلب');
      if (prev?.invoiceId && !invoiceVoided(state, prev.invoiceId) && (j.status !== 'invoiced' || j.invoiceId !== prev.invoiceId)) fail('الطلب مفوتر؛ ألغِ الفاتورة أولاً لتعديله');
      return;
    }
    case 'dealerdue.set':
      if (!state.invoices.some((i) => i.id === event.invoiceId)) fail('الفاتورة غير موجودة');
      if (!Number.isSafeInteger(event.amount)) fail('مبلغ غير صالح');
      return;
    case 'priceboard.saved': {
      const b = event.board;
      if (!DATE_RE.test(b.date)) fail('تاريخ غير صالح');
      if (Object.keys(b.prices).length === 0) fail('التسعيرة فاضية');
      for (const [id, p] of Object.entries(b.prices)) {
        if (!state.items[id]) fail('مادة غير موجودة بالتسعيرة');
        if (!Number.isSafeInteger(p.price) || p.price < 0 || (p.wholesale !== undefined && (!Number.isSafeInteger(p.wholesale) || p.wholesale < 0))) fail(`سعر غير صالح: ${state.items[id]!.name}`);
      }
      return;
    }
    case 'stoneblock.saved': {
      const b = event.block;
      if (!DATE_RE.test(b.date)) fail('تاريخ غير صالح');
      if (!b.stone?.trim()) fail('اكتب نوع الحجر');
      if (b.partyId && !state.parties[b.partyId]) fail('المورد غير موجود');
      if (!state.items[b.itemId]) fail('مادة الكتل غير موجودة');
      for (const n of [b.length, b.width, b.height]) if (!(Number.isFinite(n) && n >= 0 && n < 100)) fail('أبعاد الكتلة غير صالحة');
      if (!(Number.isFinite(b.volume) && b.volume > 0 && b.volume < 10000)) fail('حجم الكتلة غير صالح');
      const used = b.cuts.reduce((s, c) => s + c.volume, 0);
      if (used > b.volume + 1e-6) fail('القص أكتر من حجم الكتلة');
      const prev = state.stoneBlocks?.[b.id];
      if (prev && prev.number !== b.number) fail('لا يمكن تغيير رقم الكتلة');
      return;
    }
    case 'rolls.saved': {
      const rolls = event.rolls.map(normalizeRoll);
      if (rolls.length === 0) fail('أضف توب قماش واحد على الأقل');
      const codes = new Set<string>();
      for (const r of rolls) {
        if (!state.parties[r.partyId]) fail('صاحب القماش غير موجود');
        if (!DATE_RE.test(r.date)) fail('تاريخ غير صالح');
        if (!r.code.trim()) fail('اكتب رقم التوب');
        if (!r.fabric.trim()) fail('اكتب نوع القماش');
        if (r.unit !== 'yd' && r.unit !== 'm') fail('وحدة الطول غير صالحة');
        if (!Number.isSafeInteger(r.length) || r.length <= 0) fail(`طول غير صالح للتوب ${r.code}`);
        if (r.widthCm !== undefined && (!Number.isSafeInteger(r.widthCm) || r.widthCm <= 0)) fail(`عرض غير صالح للتوب ${r.code}`);
        for (const x of r.returns) if (!DATE_RE.test(x.date) || !Number.isSafeInteger(x.length) || x.length <= 0) fail(`مرتجع غير صالح للتوب ${r.code}`);
        const key = `${r.partyId}|${r.code.trim()}`;
        if (codes.has(key)) fail(`رقم التوب ${r.code} مكرر`);
        codes.add(key);
        const dup = Object.values(state.rolls).find((x) => x.id !== r.id && x.partyId === r.partyId && x.code.trim() === r.code.trim());
        if (dup) fail(`التوب رقم ${r.code} مسجّل مسبقاً لنفس الزبون`);
        const prev = state.rolls[r.id];
        const used = rollUsed(state, r.id);
        if (prev && used > 0 && (prev.partyId !== r.partyId || prev.unit !== r.unit)) fail(`التوب ${r.code} مستعمل؛ لا يمكن تغيير صاحبه أو وحدته`);
        if (used + rollReturned(r) > r.length) fail(`المستعمل والمرتجع من التوب ${r.code} أكثر من طوله`);
      }
      return;
    }
    case 'workorder.saved': {
      const o = normalizeWorkOrder(event.order);
      if (!state.parties[o.partyId]) fail('الزبون غير موجود');
      if (!DATE_RE.test(o.date) || (o.dueDate && !DATE_RE.test(o.dueDate))) fail('تاريخ غير صالح');
      if (!o.model.trim()) fail('اكتب اسم الموديل');
      if (!state.currencies[o.currency]) fail('عملة غير معروفة');
      if (!Number.isSafeInteger(o.pieceRate) || o.pieceRate < 0) fail('أجرة القطعة غير صالحة');
      if (o.sizes.length === 0 || new Set(o.sizes).size !== o.sizes.length || o.sizes.some((z) => !z.trim())) fail('حدد النمر بدون تكرار');
      if (o.unit && o.unit !== 'yd' && o.unit !== 'm') fail('وحدة الطول غير صالحة');
      if (o.markerLength !== undefined && (!Number.isSafeInteger(o.markerLength) || o.markerLength <= 0)) fail('طول الرسمة غير صالح');
      const sizeOk = (rec: Record<string, number>) => Object.entries(rec).every(([k, v]) => o.sizes.includes(k) && Number.isSafeInteger(v) && v >= 0);
      if (!sizeOk(o.planned)) fail('كميات النمر غير صالحة');
      if (o.ratio && !sizeOk(o.ratio)) fail('توزيع الرسمة غير صالح');
      const prev = state.workOrders[o.id] ? normalizeWorkOrder(state.workOrders[o.id]!) : undefined;
      if (prev && prev.number !== o.number) fail('لا يمكن تغيير رقم الطلبية');
      if (prev && prev.partyId !== o.partyId && (prev.cuts.length || prev.deliveries.length || prev.expenses.length)) fail('على الطلبية حركات؛ لا يمكن تغيير الزبون');
      // استهلاك كل توب من كل الطلبيات (مع هذه النسخة الجديدة) لازم ما يتجاوز المتاح
      const other = new Map<string, number>();
      for (const w of Object.values(state.workOrders)) {
        if (w.id === o.id) continue;
        for (const c of w.cuts) for (const r of c.rolls) other.set(r.rollId, (other.get(r.rollId) ?? 0) + cutUsed(r));
      }
      const mine = new Map<string, number>();
      for (const c of o.cuts) {
        if (!DATE_RE.test(c.date)) fail('تاريخ المدّ غير صالح');
        if (!sizeOk(c.pieces)) fail('عدد القطع غير صالح');
        for (const r of c.rolls) {
          const roll = state.rolls[r.rollId] ?? fail('توب غير موجود');
          if (roll.partyId !== o.partyId) fail(`التوب ${roll.code} مو لنفس الزبون`);
          if (!Number.isSafeInteger(r.used) || r.used <= 0) fail(`طول غير صالح من التوب ${roll.code}`);
          if (r.lays !== undefined && (!Number.isSafeInteger(r.lays) || r.lays < 0)) fail(`عدد مدات غير صالح للتوب ${roll.code}`);
          mine.set(r.rollId, (mine.get(r.rollId) ?? 0) + r.used);
        }
      }
      for (const [rollId, used] of mine) {
        const roll = normalizeRoll(state.rolls[rollId]!);
        const free = roll.length - rollReturned(roll) - (other.get(rollId) ?? 0);
        if (used > free) fail(`التوب ${roll.code} ما فيه كفاية: المتاح ${(free / 100).toLocaleString('en')} ${UNIT_NAMES[roll.unit]}`);
      }
      for (const st of o.stages) if (!DATE_RE.test(st.date) || !sizeOk(st.pieces) || !['sewing', 'done', 'damaged'].includes(st.stage)) fail('حركة مرحلة غير صالحة');
      for (const e of o.expenses) if (!DATE_RE.test(e.date) || !Number.isSafeInteger(e.amount) || e.amount <= 0 || !e.kind.trim()) fail('مصروف غير صالح');
      for (const d of o.deliveries) {
        if (!DATE_RE.test(d.date) || !sizeOk(d.pieces)) fail('دفعة تسليم غير صالحة');
        if (d.invoiceId && !state.invoices.some((i) => i.id === d.invoiceId)) fail('فاتورة التسليم غير موجودة');
      }
      const p = workOrderProgress(state, o);
      for (const z of o.sizes) {
        // التالف ممكن يصير بأي مرحلة (قص أو خياطة)
        const cutZ = p.cutBySize[z] ?? 0;
        const good = cutZ - (p.damagedBySize[z] ?? 0);
        if (good < 0) fail(`التالف من نمرة ${z} أكثر من المقصوص`);
        if ((p.sewingBySize[z] ?? 0) > cutZ) fail(`الداخل للخياطة من نمرة ${z} أكثر من المقصوص`);
        if ((p.doneBySize[z] ?? 0) > good) fail(`المنجز من نمرة ${z} أكثر من المقصوص السليم`);
        if (p.usesSewing && (p.doneBySize[z] ?? 0) > (p.sewingBySize[z] ?? 0)) fail(`المنجز من نمرة ${z} أكثر من الداخل للخياطة`);
        if ((p.deliveredBySize[z] ?? 0) > (p.usesDone ? (p.doneBySize[z] ?? 0) : good)) fail(`المسلّم من نمرة ${z} أكثر من ${p.usesDone ? 'المنجز' : 'المقصوص'}`);
      }
      if (prev) {
        // فواتير التسليمات ما بتنمحى ولا بتتغير من هون
        for (const d of prev.deliveries) {
          if (!d.invoiceId || invoiceVoided(state, d.invoiceId)) continue;
          const now = o.deliveries.find((x) => x.id === d.id);
          if (!now || now.invoiceId !== d.invoiceId || JSON.stringify(now.pieces) !== JSON.stringify(d.pieces)) fail('دفعة مفوترة؛ ألغِ فاتورتها أولاً');
        }
      }
      return;
    }
    case 'installment.saved': {
      const pl = event.plan;
      if (!state.parties[pl.partyId]) fail('الزبون غير موجود');
      if (!DATE_RE.test(pl.date)) fail('تاريخ غير صالح');
      if (!state.currencies[pl.currency]) fail('عملة غير معروفة');
      if (pl.invoiceId && !state.invoices.some((i) => i.id === pl.invoiceId)) fail('الفاتورة غير موجودة');
      if (!Number.isSafeInteger(pl.principal) || pl.principal <= 0) fail('المبلغ المقسّط غير صالح');
      if (!Number.isSafeInteger(pl.markup) || pl.markup < 0) fail('زيادة التقسيط غير صالحة');
      if (pl.schedule.length === 0 || pl.schedule.length > 120) fail('عدد الأقساط بين 1 و 120');
      for (const r of pl.schedule) if (!DATE_RE.test(r.due) || !Number.isSafeInteger(r.amount) || r.amount <= 0) fail('قسط غير صالح');
      if (pl.schedule.reduce((t, r) => t + r.amount, 0) !== pl.principal + pl.markup) fail('مجموع الأقساط لازم يساوي المبلغ مع الزيادة');
      for (const p of pl.payments) if (!state.entries.some((e) => e.id === p.entryId)) fail('سند القسط غير موجود');
      const prev = state.installments[pl.id];
      if (prev && prev.number !== pl.number) fail('لا يمكن تغيير رقم الخطة');
      return;
    }
    case 'invoice.posted': {
      const inv = event.invoice;
      checkDate(state, inv.date);
      if (inv.replaces) {
        // فاتورة معدّلة: بتاخد رقم الفاتورة اللي بدّلتها، واللي لازم تكون ملغاة ومن نفس النوع
        const old = state.invoices.find((i) => i.id === inv.replaces);
        if (!old || !old.voidEntryId || old.kind !== inv.kind || old.number !== inv.number) fail('الفاتورة الأصلية للتعديل غير صالحة');
      }
      if (state.invoices.some((i) => i.id === inv.id)) fail('الفاتورة مسجّلة مسبقاً');
      if (!state.warehouses[inv.warehouseId]) fail('المستودع غير موجود');
      if (inv.partyId && !state.parties[inv.partyId]) fail('العميل/المورد غير موجود');
      for (const l of inv.lines) if (l.itemId && !state.items[l.itemId]) fail(`مادة غير موجودة: ${l.description}`);
      if (event.entry.source?.id !== inv.id) fail('القيد لا يخص هذه الفاتورة');
      return;
    }
    case 'invoice.voided': {
      const inv = state.invoices.find((i) => i.id === event.invoiceId) ?? fail('الفاتورة غير موجودة');
      if (inv.voidEntryId) fail('الفاتورة ملغاة مسبقاً');
      if (event.entry.voidOf !== inv.entryId) fail('القيد العكسي لا يخص هذه الفاتورة');
      assertMovesPossible(state, invoiceMoves(state, inv).map(negate));
      return;
    }
    case 'stock.adjusted': {
      const a = event.adjustment;
      checkDate(state, a.date);
      if (!state.warehouses[a.warehouseId]) fail('المستودع غير موجود');
      if (a.lines.length === 0) fail('لا توجد مواد');
      for (const l of a.lines) {
        const item = state.items[l.itemId] ?? fail('مادة غير موجودة');
        if (item.kind !== 'stock') fail(`"${item.name}" ليست مادة مخزنية`);
      }
      return;
    }
    case 'stock.transferred': {
      const t = event.transfer;
      checkDate(state, t.date);
      if (!state.warehouses[t.from] || !state.warehouses[t.to]) fail('المستودع غير موجود');
      if (t.from === t.to) fail('اختر مستودعين مختلفين');
      return;
    }
    case 'costs.corrected':
      for (const f of event.lines) {
        if (!Number.isSafeInteger(f.cost) || f.cost < 0) fail('تكلفة غير صالحة');
        const doc = f.doc === 'invoice' ? state.invoices.find((i) => i.id === f.id) : state.adjustments.find((a) => a.id === f.id);
        if (!doc || !doc.lines[f.line]) fail('سطر غير موجود');
        if (doc.date <= (state.info?.lockedUntil ?? '')) fail('الفترة مقفلة');
      }
      for (const s of event.stock) if (!state.items[s.itemId] || !Number.isSafeInteger(s.value)) fail('تعديل تكلفة غير صالح');
      return;
    case 'invoice.repriced': {
      const old = state.invoices.find((i) => i.id === event.invoiceId) ?? fail('الفاتورة غير موجودة');
      if (old.voidEntryId) fail('الفاتورة ملغاة');
      if (event.voidEntry.voidOf !== old.entryId) fail('القيد العكسي لا يخص هذه الفاتورة');
      if (event.invoice.replaces !== old.id || event.invoice.kind !== old.kind || event.invoice.number !== old.number) fail('الفاتورة المعدّلة لا تطابق الأصلية');
      checkDate(state, event.invoice.date);
      for (const a of event.adjust) if (!state.items[a.itemId] || !Number.isSafeInteger(a.value)) fail('تعديل تكلفة غير صالح');
      return;
    }
    case 'transfer.voided': {
      const t = state.transfers.find((x) => x.id === event.transferId) ?? fail('التحويل غير موجود');
      if (t.voided) fail('التحويل ملغى من قبل');
      checkDate(state, event.date);
      // البضاعة لازم تكون لسا بالمستودع اللي انتقلت عليه (ما انباعت أو انتقلت لمكان تاني)
      assertMovesPossible(state, transferMoves(t).map(negate));
      return;
    }
    case 'production.posted':
      checkDate(state, event.production.date);
      if (!state.warehouses[event.production.warehouseId]) fail('المستودع غير موجود');
      if (event.production.outputs.length === 0) fail('حدد المنتجات');
      return;
    case 'production.voided': {
      const p = state.productions.find((x) => x.id === event.productionId) ?? fail('عملية الإنتاج غير موجودة');
      if (p.voided) fail('عملية الإنتاج ملغاة من قبل');
      checkDate(state, p.date);
      if (Object.values(state.stoneBlocks ?? {}).some((b) => b.cuts?.some((c) => c.productionId === p.id))) fail('هالإنتاج من قص بلوك حجر؛ ما بينلغى من هون');
      // المنتج لازم يكون لسا موجود (ما انباع) حتى يطلع من المخزون
      assertMovesPossible(state, productionMoves(p).map(negate));
      return;
    }
  }
}

// ───────────── التطبيق على الحالة ─────────────

function bump(state: CompanyState, key: string, n: number): void {
  state.counters[key] = Math.max(state.counters[key] ?? 0, n);
}

export function applyCommerceEvent(state: CompanyState, event: CompanyEvent): void {
  switch (event.type) {
    case 'party.saved':
      state.parties[event.party.id] = { ...event.party };
      return;
    case 'counter.set':
      state.counters[event.key] = event.value;
      return;
    case 'item.saved':
      state.items[event.item.id] = { ...event.item };
      return;
    case 'warehouse.saved':
      state.warehouses[event.warehouse.id] = { ...event.warehouse };
      return;
    case 'vehicle.saved':
      state.vehicles[event.vehicle.id] = { ...event.vehicle };
      return;
    case 'repair.saved':
      state.repairs[event.repair.id] = { ...event.repair };
      bump(state, 'repair', event.repair.number);
      return;
    case 'table.saved':
      state.tables[event.table.id] = { ...event.table };
      return;
    case 'order.saved':
      state.orders[event.order.id] = { ...event.order };
      bump(state, 'order', event.order.number);
      return;
    case 'appointment.saved':
      state.appointments[event.appointment.id] = { ...event.appointment };
      return;
    case 'quote.saved':
      state.quotes[event.quote.id] = { ...event.quote };
      bump(state, 'quote', event.quote.number);
      return;
    case 'draft.saved':
      (state.drafts ??= {})[event.draft.id] = { ...event.draft };
      bump(state, 'draft', event.draft.number);
      return;
    case 'draft.deleted':
      if (state.drafts) delete state.drafts[event.id];
      return;
    case 'party.reminded':
      (state.reminded ??= {})[event.partyId] = { at: event.at, by: event.by };
      return;
    case 'import.saved':
      (state.imports ??= {})[event.imp.id] = event.imp;
      return;
    case 'collect.ran':
      state.collectRanAt = event.at;
      return;
    case 'commission.toggled':
      if (event.off) (state.commissionOff ??= {})[event.invoiceId] = true;
      else if (state.commissionOff) delete state.commissionOff[event.invoiceId];
      return;
    case 'tailor.saved':
      state.tailorOrders[event.order.id] = { ...event.order };
      bump(state, 'tailor', event.order.number);
      return;
    case 'partner.saved':
      (state.partners ??= {})[event.partner.id] = { ...event.partner };
      return;
    case 'employee.saved':
      (state.employees ??= {})[event.employee.id] = { ...event.employee };
      return;
    case 'sitejob.saved':
      state.siteJobs[event.job.id] = { ...event.job };
      bump(state, 'sitejob', event.job.number);
      return;
    case 'shipment.saved':
      (state.shipments ??= {})[event.shipment.id] = { ...event.shipment };
      bump(state, 'shipment', event.shipment.number);
      return;
    case 'woodlot.saved':
      (state.woodLots ??= {})[event.lot.id] = { ...event.lot };
      bump(state, 'woodlot', event.lot.number);
      return;
    case 'haul.saved':
      (state.hauls ??= {})[event.haul.id] = { ...event.haul };
      bump(state, 'haul', event.haul.number);
      return;
    case 'woodexpense.saved':
      (state.woodExpenses ??= {})[event.expense.id] = { ...event.expense };
      return;
    case 'netsub.saved':
      (state.netSubs ??= {})[event.sub.id] = { ...event.sub };
      bump(state, 'netsub', event.sub.number);
      return;
    case 'netsub.deleted':
      delete state.netSubs![event.subId];
      return;
    case 'fxboard.saved':
      state.fxBoard = { ...event.board, rates: event.board.rates.map((r) => ({ ...r })) };
      return;
    case 'fxdeal.saved':
      (state.fxDeals ??= {})[event.deal.id] = { ...event.deal };
      bump(state, 'fxdeal', event.deal.number);
      return;
    case 'remit.saved':
      (state.remittances ??= {})[event.remit.id] = { ...event.remit };
      bump(state, 'remit', event.remit.number);
      return;
    case 'booking.saved':
      (state.bookings ??= {})[event.booking.id] = { ...event.booking };
      bump(state, 'booking', event.booking.number);
      return;
    case 'booking.deleted':
      delete state.bookings![event.bookingId];
      return;
    case 'dealer.deleted':
      delete state.dealers![event.dealerId];
      return;
    case 'dealer.saved':
      (state.dealers ??= {})[event.dealer.id] = { ...event.dealer };
      return;
    case 'dealersale.posted':
      (state.dealerSales ??= []).push({ ...event.sale });
      bump(state, 'dealersale', event.sale.number);
      return;
    case 'dealersale.voided': {
      const x = state.dealerSales!.find((s) => s.id === event.saleId)!;
      x.voided = { date: event.date, by: event.by };
      return;
    }
    case 'dealermove.posted':
      (state.dealerMoves ??= []).push({ ...event.move });
      return;
    case 'dealermove.voided': {
      const m = state.dealerMoves!.find((x) => x.id === event.moveId)!;
      m.voided = { date: event.date, by: event.by };
      return;
    }
    case 'solar.saved':
      (state.solarProjects ??= {})[event.project.id] = { ...event.project };
      bump(state, 'solar', event.project.number);
      return;
    case 'printjob.saved':
      (state.printJobs ??= {})[event.job.id] = { ...event.job };
      bump(state, 'printjob', event.job.number);
      return;
    case 'dealerdue.set':
      (state.dealerDues ??= {})[event.invoiceId] = event.amount;
      return;
    case 'priceboard.saved':
      (state.priceBoards ??= {})[event.board.date] = { ...event.board };
      return;
    case 'stoneblock.saved':
      (state.stoneBlocks ??= {})[event.block.id] = { ...event.block };
      bump(state, 'stoneblock', event.block.number);
      return;
    case 'rolls.saved':
      for (const r of event.rolls) state.rolls[r.id] = normalizeRoll(r);
      bump(state, 'rollReceipt', Math.max(...event.rolls.map((r) => r.receiptNo)));
      return;
    case 'workorder.saved':
      state.workOrders[event.order.id] = normalizeWorkOrder(event.order);
      bump(state, 'workorder', event.order.number);
      bump(state, 'workDelivery', Math.max(0, ...event.order.deliveries.map((d) => d.number)));
      return;
    case 'installment.saved':
      state.installments[event.plan.id] = { ...event.plan };
      bump(state, 'installment', event.plan.number);
      return;
    case 'invoice.posted':
      state.invoices.push(event.invoice);
      state.entries.push(event.entry);
      bump(state, event.invoice.kind, event.invoice.number);
      for (const m of invoiceMoves(state, event.invoice)) applyMove(state, m);
      return;
    case 'invoice.voided': {
      const inv = state.invoices.find((i) => i.id === event.invoiceId)!;
      inv.voidEntryId = event.entry.id;
      if (event.deleted) inv.deleted = true;
      state.entries.push(event.entry);
      state.voided[inv.entryId] = event.entry.id;
      for (const m of invoiceMoves(state, inv)) applyMove(state, negate(m));
      return;
    }
    case 'stock.adjusted':
      state.adjustments.push(event.adjustment);
      if (event.entry) state.entries.push(event.entry);
      if (event.entry?.voidOf) state.voided[event.entry.voidOf] = event.entry.id;
      bump(state, 'adjustment', event.adjustment.number);
      for (const m of adjustmentMoves(event.adjustment)) applyMove(state, m);
      return;
    case 'costs.corrected': {
      for (const f of event.lines) {
        if (f.doc === 'invoice') {
          const inv = state.invoices.find((i) => i.id === f.id);
          const l = inv?.lines[f.line];
          if (!l) continue;
          if (f.clearShortfall) {
            delete l.shortfall;
            continue;
          }
          if (f.component !== undefined && l.components?.[f.component]) {
            l.components[f.component]!.cost = f.cost;
            l.cost = l.components.reduce((s, c) => s + c.cost, 0);
          } else l.cost = f.cost;
        } else {
          const a = state.adjustments.find((x) => x.id === f.id);
          const l = a?.lines[f.line];
          if (!l) continue;
          if (f.clearShortfall) delete l.shortfall;
          else l.cost = -f.cost;
        }
      }
      for (const e of event.entries) state.entries.push(e);
      for (const s of event.stock) applyMove(state, { itemId: s.itemId, warehouseId: s.warehouseId, qty: 0, value: s.value });
      return;
    }
    case 'invoice.repriced': {
      // البضاعة ما بتتحرك: بس القيود، والفاتورة الجديدة، وفرق التكلفة على قيمة المخزون
      const old = state.invoices.find((i) => i.id === event.invoiceId)!;
      old.voidEntryId = event.voidEntry.id;
      state.voided[old.entryId] = event.voidEntry.id;
      state.entries.push(event.voidEntry, event.entry);
      if (event.cogsEntry) state.entries.push(event.cogsEntry);
      state.invoices.push(event.invoice);
      bump(state, event.invoice.kind, event.invoice.number);
      for (const a of event.adjust) applyMove(state, { itemId: a.itemId, warehouseId: a.warehouseId, qty: 0, value: a.value });
      return;
    }
    case 'transfer.voided': {
      const t = state.transfers.find((x) => x.id === event.transferId)!;
      t.voided = { date: event.date, by: event.by };
      for (const m of transferMoves(t)) applyMove(state, negate(m));
      return;
    }
    case 'stock.transferred':
      state.transfers.push(event.transfer);
      bump(state, 'transfer', event.transfer.number);
      for (const m of transferMoves(event.transfer)) applyMove(state, m);
      return;
    case 'production.posted':
      state.productions.push(event.production);
      bump(state, 'production', event.production.number);
      for (const m of productionMoves(event.production)) applyMove(state, m);
      return;
    case 'production.voided': {
      const p = state.productions.find((x) => x.id === event.productionId)!;
      p.voided = { date: event.date, by: event.by };
      for (const m of productionMoves(p)) applyMove(state, negate(m));
      return;
    }
  }
}

// ───────────── بناء الفاتورة وقيدها ─────────────

/** خيارات السطر: بس القيم المعبّاية، وكل وحدة قصيرة (حتى ما تطوّل الفاتورة). */
export function cleanAttributes(a: Record<string, string> | undefined): Record<string, string> | undefined {
  if (!a) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(a)) {
    const key = String(k).trim().slice(0, 40), val = String(v ?? '').trim().slice(0, 80);
    if (key && val) out[key] = val;
  }
  return Object.keys(out).length ? out : undefined;
}

/** نص الخيارات بسطر وحدة: «اللون: أحمر · الحجم: وسط». */
export function attributesText(a: Record<string, string> | undefined): string {
  return a ? Object.entries(a).map(([k, v]) => `${k}: ${v}`).join(' · ') : '';
}

export interface InvoiceLineDraft {
  itemId?: string | null;
  description?: string;
  qty: number;
  unit?: string; // اسم وحدة إضافية (كرتونة مثلاً)
  price: number; // سعر الوحدة المختارة بأصغر وحدة من عملة الفاتورة
  discount?: number;
  batch?: string;
  expiry?: string;
  serials?: string[];
  /** الخصم انكتب نسبة (5%): بينحفظ حتى التعديل يرجّعه نسبة مش مبلغ ثابت */
  discountPct?: number;
  note?: string;
  /** خيارات الصنف (اللون، الوزن، الحجم...). إذا ما انبعتت منتاخد خيارات بطاقة الصنف نفسه. */
  attributes?: Record<string, string>;
  weighing?: Weighing;
  costParts?: CostParts;
  /** مبيع خدمة برأس مال يدوي (بعملة الفاتورة) طالع من حساب outFrom (صندوق أو «رصيد الشحن»): بدون مادة. */
  outCost?: number;
  outFrom?: string;
  /** رأس المال على حساب مورّد (قطعة صيانة أخدناها من الموزع بالدين): outFrom = حساب الموردين ومعو هالمورد */
  outParty?: string;
  /** شراء سطر بلا مادة مخزون (عدد وآلات، سيارة، مصروف): الحساب اللي بيروح عليه (أصل ثابت أو مصروف) */
  accountId?: string;
}

/** الحسابات اللي بيروح عليها سطر شراء بلا مادة مخزون: المصاريف والأصول الثابتة (تحت 12). */
export function purchaseLineAccountOk(state: CompanyState, id: string): boolean {
  const a = state.accounts[id];
  if (!a || a.isGroup || a.archived) return false;
  if (a.type === 'expense') return true;
  if (a.type !== 'asset') return false;
  for (let p: string | null = a.id, i = 0; p && i < 10; p = state.accounts[p]?.parentId ?? null, i++) if (p === '12') return true;
  return false;
}

/** حساب مصروف لتكلفة إضافية على فاتورة مبيع (نقل، شحن للمحافظات). */
export function saleExtraAccountOk(state: CompanyState, id: string): boolean {
  const a = state.accounts[id];
  return !!a && !a.isGroup && !a.archived && a.type === 'expense' && id !== '5101' && a.parentId !== '5101';
}

export interface InvoiceDraft {
  kind: InvoiceKind;
  date: string;
  partyId?: string | null;
  currency?: string;
  rate?: number;
  warehouseId?: string;
  lines: InvoiceLineDraft[];
  discount?: number;
  /** فاتورة شراء: خصم آخر الفاتورة على هالحساب (إيراد «الخصم المكتسب») بدل كلفة المواد */
  discountTo?: string;
  taxIds?: string[];
  paid?: number; // الافتراضي: كامل المبلغ للزبون النقدي، وصفر لغيره
  cashAccountId?: string;
  /** جزء من المدفوع من صندوق تاني (كاش + شام كاش...): الباقي (paid - مجموعهم) من cashAccountId */
  split?: { cashAccountId: string; amount: number }[]; // amount بعملة الفاتورة، حتى لو الصندوق بعملة تانية
  salesman?: string;
  vatNumber?: string;
  marketerId?: string;
  notes?: string;
  /** رقم الورقة اليدوية أو فاتورة المورد */
  ref?: string;
  /** تاريخ الاستحقاق (إذا فاضي بينحسب من مهلة الزبون/المورد للفاتورة الآجلة). '' = بدون استحقاق */
  dueDate?: string;
  /** تكاليف إضافية على فاتورة الشراء (نقل، شحن، جمركة) */
  extras?: ExtraCost[];
  source?: { type: string; id: string };
  createdBy?: string;
}

export interface InvoiceContext {
  state: CompanyState;
  baseCode: string;
  resolveRate(currency: string, date: string): number | undefined;
  buildEntry(draft: EntryDraft): JournalEntry;
  partyBalance(partyId: string): number;
}

/** يضيف أيام لتاريخ YYYY-MM-DD (بدون مشاكل المنطقة الزمنية). */
export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * تاريخ استحقاق الفاتورة: المكتوب بالفاتورة، وإلا تاريخها + مهلة الزبون/المورد (للمبيع والشراء الآجل بس).
 * draft.dueDate = '' يعني «بدون استحقاق» حتى لو في مهلة.
 */
export function invoiceDueDate(draft: Pick<InvoiceDraft, 'kind' | 'date' | 'dueDate'>, party: Party | null, total: number, paid: number): string | undefined {
  if (!party || (draft.kind !== 'sale' && draft.kind !== 'purchase') || paid >= total) return undefined;
  if (draft.dueDate !== undefined) {
    if (!draft.dueDate) return undefined;
    if (!DATE_RE.test(draft.dueDate)) fail('تاريخ الاستحقاق غير صالح');
    if (draft.dueDate < draft.date) fail('تاريخ الاستحقاق قبل تاريخ الفاتورة');
    return draft.dueDate;
  }
  return party.payDays && party.payDays > 0 ? addDaysIso(draft.date, Math.round(party.payDays)) : undefined;
}

/** يقسم مبلغاً على أوزان بالتناسب مع ضمان أن المجموع يساوي المبلغ تماماً. */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (sum === 0) return weights.map(() => 0);
  const parts = weights.map((w) => Math.round((total * w) / sum));
  const diff = total - parts.reduce((s, p) => s + p, 0);
  const last = parts.map((p, i) => [p, i] as const).filter(([, i]) => weights[i]! > 0).pop();
  if (last) parts[last[1]]! += diff;
  return parts;
}

/** تفصيل تكلفة القطعة: كل جزء سعر وحدة صالح. */
function cleanCostParts(p: CostParts, n: number): CostParts {
  const out: CostParts = { factory: p.factory ?? 0, shipping: p.shipping ?? 0, tax: p.tax ?? 0, customs: p.customs ?? 0, ...(p.other ? { other: p.other } : {}) };
  for (const v of Object.values(out)) if (!isUnitPrice(v)) fail(`السطر ${n}: تفصيل التكلفة غير صالح`);
  return out;
}

export function lineAmount(l: Pick<InvoiceLine, 'qty' | 'price' | 'discount'>): number {
  return Math.round(l.qty * l.price) - l.discount;
}

export function buildInvoice(ctx: InvoiceContext, draft: InvoiceDraft, opts: { number?: number; replaces?: string; reprice?: boolean } = {}): { invoice: Invoice; entry: JournalEntry } {
  const { state, baseCode } = ctx;
  const kind = draft.kind;
  // تعديل سعر شراء بدون تحريك البضاعة: الفرق على المنباع بيتحسب لحالو (repriceInvoice)، فما منعيد تغطية الرصيد السالب
  const repricing = !!opts.reprice;
  checkDate(state, draft.date);
  const isSaleSide = kind === 'sale' || kind === 'sale_return';
  const currency = draft.currency ?? baseCode;
  if (!state.currencies[currency]) fail('عملة غير معرّفة');
  const rate =
    currency === baseCode ? 1 : (draft.rate ?? ctx.resolveRate(currency, draft.date) ?? fail(`لا يوجد سعر صرف لـ ${currency} بتاريخ ${draft.date}`));
  const warehouseId = draft.warehouseId ?? Object.keys(state.warehouses)[0] ?? fail('لا يوجد مستودع');
  if (!state.warehouses[warehouseId]) fail('المستودع غير موجود');
  const partyId = draft.partyId ?? null;
  const party = partyId ? (state.parties[partyId] ?? fail('العميل/المورد غير موجود')) : null;
  // البيع لمورد (أو الشراء من زبون) مسموح: الحساب بيتصفّى مع رصيده عنا بدون ما ينضاف للقائمة التانية
  if (draft.lines.length === 0) fail('الفاتورة فارغة');
  const allowNegative = !!state.info?.allowNegativeStock;

  const lines: InvoiceLine[] = draft.lines.map((raw, i) => {
    const n = i + 1;
    const weighing = raw.weighing ? cleanWeighing(raw.weighing, n) : undefined;
    const d = weighing ? { ...raw, qty: weighingNet(weighing) } : raw;
    const item = d.itemId ? (state.items[d.itemId] ?? fail(`السطر ${n}: مادة غير موجودة`)) : null;
    if (!(d.qty > 0) || !Number.isFinite(d.qty)) fail(`السطر ${n}: الكمية يجب أن تكون أكبر من صفر`);
    if (!isUnitPrice(d.price)) fail(`السطر ${n}: سعر غير صالح`);
    const discount = d.discount ?? 0;
    if (!Number.isSafeInteger(discount) || discount < 0 || discount > Math.round(d.qty * d.price)) fail(`السطر ${n}: خصم غير صالح`);
    const description = d.description?.trim() || (item ? itemTitle(item) : '') || fail(`السطر ${n}: البيان مطلوب`);
    let factor = 1;
    if (d.unit && item && d.unit !== item.unit) {
      const u = item.units?.find((x) => x.name === d.unit) ?? fail(`السطر ${n}: الوحدة "${d.unit}" غير معرّفة لـ"${item.name}"`);
      factor = u.factor;
    }
    if (item?.trackSerial && !Number.isInteger(d.qty * factor)) fail(`السطر ${n}: كمية المواد ذات الأرقام التسلسلية يجب أن تكون عدداً صحيحاً`);
    return {
      itemId: item?.id ?? null,
      description,
      qty: roundQty(d.qty),
      ...(factor !== 1 ? { unit: d.unit!, factor } : {}),
      price: d.price,
      discount,
      ...(d.discountPct && d.discountPct > 0 && d.discountPct <= 100 && discount > 0 ? { discountPct: d.discountPct } : {}),
      ...(d.note ? { note: d.note } : {}),
      ...(() => {
        const a = cleanAttributes(d.attributes ?? item?.attributes);
        return a ? { attributes: a } : {};
      })(),
      ...(weighing ? { weighing } : {}),
      ...(d.costParts && (draft.kind === 'purchase') ? { costParts: cleanCostParts(d.costParts, n) } : {}),
      ...(() => {
        if (!d.outCost) return {};
        if (draft.kind !== 'sale' || item) fail(`السطر ${n}: رأس المال اليدوي بس لسطر خدمة بفاتورة مبيع`);
        if (!Number.isSafeInteger(d.outCost) || d.outCost < 0) fail(`السطر ${n}: رأس مال غير صالح`);
        if (d.outParty) {
          if (!state.parties[d.outParty]) fail(`السطر ${n}: المورد اللي أخدت منه القطعة غير موجود`);
          return { outCost: d.outCost, outFrom: SYSTEM_ACCOUNTS.suppliers, outParty: d.outParty };
        }
        const from = d.outFrom ? state.accounts[d.outFrom] : undefined;
        if (!from || from.isGroup || from.archived) fail(`السطر ${n}: الحساب اللي طالع منه رأس المال غير موجود`);
        if (from.currency && from.currency !== (draft.currency ?? baseCode)) fail(`السطر ${n}: "${from.name}" بعملة تانية غير عملة الفاتورة`);
        return { outCost: d.outCost, outFrom: from.id };
      })(),
      ...(() => {
        if (!d.accountId) return {};
        if ((draft.kind !== 'purchase' && draft.kind !== 'purchase_return') || item?.kind === 'stock') fail(`السطر ${n}: الحساب بس لسطر شراء بلا مادة مخزون`);
        if (!purchaseLineAccountOk(state, d.accountId)) fail(`السطر ${n}: الحساب لازم يكون مصروف أو أصل ثابت`);
        return { accountId: d.accountId };
      })(),
    };
  });

  const amounts = lines.map(lineAmount);
  const subtotal = amounts.reduce((s, a) => s + a, 0);
  const discount = draft.discount ?? 0;
  if (!Number.isSafeInteger(discount) || discount < 0 || discount > subtotal) fail('خصم الفاتورة غير صالح');
  const taxes = (draft.taxIds ?? []).map((id) => state.taxes[id] ?? fail('ضريبة غير معرّفة'));
  const taxResult = computeTaxes(subtotal - discount, taxes.map((t) => ({ ...t, active: true })));
  const taxTotal = taxResult.total - taxResult.net;
  const total = taxResult.total;
  // خصم الشراء كربح: الكلفة من المبلغ قبل خصم آخر الفاتورة، والفرق إيراد
  let earned = 0;
  let discountTo: string | undefined;
  if (draft.discountTo && discount > 0) {
    if (kind !== 'purchase') fail('الخصم المكتسب بفاتورة الشراء بس');
    const acc = state.accounts[draft.discountTo] ?? fail('حساب الخصم المكتسب غير موجود');
    if (acc.type !== 'revenue' || acc.isGroup || acc.archived) fail('حساب الخصم المكتسب لازم يكون حساب إيراد');
    earned = computeTaxes(subtotal, taxes.map((t) => ({ ...t, active: true }))).total - total;
    discountTo = acc.id;
  }
  const paid = draft.paid ?? (partyId ? 0 : total);
  if (!Number.isSafeInteger(paid) || paid < 0 || paid > total) fail('المبلغ المدفوع غير صالح');
  if (!partyId && paid !== total) fail('الفاتورة النقدية بدون اسم يجب أن تُدفع كاملة؛ اختر عميلاً/مورداً للبيع بالدين');
  const cashAccountId = draft.cashAccountId ?? cashAccountFor(state, currency);
  const cashAccount = state.accounts[cashAccountId] ?? fail('الصندوق غير موجود');
  // الصندوق الأساسي بعملة تانية (الفاتورة بالليرة والقبض عالدولار): الباقي عليه بيصير جزء مقسّم بيتحوّل بسعر اليوم
  let rawSplit = (draft.split ?? []).filter((sp) => sp && sp.amount > 0);
  const otherMain = !!cashAccount.currency && cashAccount.currency !== currency;
  if (otherMain) {
    const rest = paid - rawSplit.reduce((t, x) => t + (Number.isSafeInteger(x.amount) ? x.amount : 0), 0);
    if (rest > 0) rawSplit = [...rawSplit, { cashAccountId, amount: rest }];
  }
  const split: { cashAccountId: string; amount: number; boxCurrency?: string; boxAmount?: number; boxRate?: number }[] = [];
  for (const sp of rawSplit) {
    if (!Number.isSafeInteger(sp.amount)) fail('مبلغ الدفع المقسّم غير صالح');
    const box = state.accounts[sp.cashAccountId] ?? fail('الصندوق غير موجود');
    if ((sp.cashAccountId === cashAccountId && !otherMain) || split.some((x) => x.cashAccountId === sp.cashAccountId)) fail(`الصندوق "${box.name}" مكرر بتقسيم الدفع`);
    // صندوق بعملة تانية (شام كاش بالدولار والفاتورة بالليرة): المبلغ بيتحوّل لعملته بسعر اليوم
    if (box.currency && box.currency !== currency) {
      if (!state.currencies[box.currency]) fail(`عملة الصندوق "${box.name}" غير معرّفة`);
      const boxRate = box.currency === baseCode ? 1 : (ctx.resolveRate(box.currency, draft.date) ?? fail(`سجّل سعر ${state.currencies[box.currency]!.nameAr} لهاليوم أول`));
      const inBase = convertMinor(sp.amount, state.currencies[currency]!, state.currencies[baseCode]!, rate);
      const boxAmount = Math.round((inBase / boxRate) * 10 ** (state.currencies[box.currency]!.decimals - state.currencies[baseCode]!.decimals));
      if (!(boxAmount > 0)) fail(`المبلغ على "${box.name}" صغير كتير`);
      split.push({ cashAccountId: sp.cashAccountId, amount: sp.amount, boxCurrency: box.currency, boxAmount, boxRate });
      continue;
    }
    split.push({ cashAccountId: sp.cashAccountId, amount: sp.amount });
  }
  const splitTotal = split.reduce((t, x) => t + x.amount, 0);
  if (splitTotal > paid) fail('مجموع الأجزاء أكبر من المبلغ المدفوع');
  const toBase = (minor: number) => convertMinor(minor, state.currencies[currency]!, state.currencies[baseCode]!, rate);

  // حد الائتمان: لا نسمح بتجاوز دين العميل للحد المسموح
  if (kind === 'sale' && party?.creditLimit && total - paid > 0) {
    const after = ctx.partyBalance(party.id) + toBase(total - paid);
    if (after > party.creditLimit) fail(`تجاوز حد الائتمان للعميل ${party.name}`);
  }

  // التكاليف الإضافية: بالشراء بتنوزّع على المواد اللي إلها مخزون حسب القيمة أو الكمية،
  // وبالمبيع (شحن للمحافظات، نقل) مصروف على حسابها وبتنطرح من ربح الفاتورة
  const extras = (draft.extras ?? []).filter((x) => x && x.amount);
  if (extras.length && kind !== 'purchase' && kind !== 'sale') fail('التكاليف الإضافية لفواتير الشراء والمبيع بس');
  const saleExtras = kind === 'sale';
  const stockIdx = lines.map((l, i) => (l.itemId && state.items[l.itemId]?.kind === 'stock' ? i : -1)).filter((i) => i >= 0);
  const extraFx = lines.map(() => 0);
  for (const x of extras) {
    if (!Number.isSafeInteger(x.amount) || x.amount <= 0) fail('مبلغ التكلفة الإضافية غير صالح');
    if (saleExtras) {
      if (!saleExtraAccountOk(state, x.accountId ?? '')) fail('اختار حساب مصروف للتكلفة الإضافية (مصاريف نقل مثلاً)');
      if (x.pay === 'cash') {
        const box = state.accounts[x.cashAccountId ?? ''] ?? fail('اختار الصندوق اللي دفعت منه التكلفة الإضافية');
        if (box.currency && box.currency !== currency) fail(`الصندوق "${box.name}" يقبل ${box.currency} فقط`);
      } else if (x.pay === 'party') {
        if (!x.partyId || !state.parties[x.partyId]) fail('اختار الجهة اللي إلها التكلفة الإضافية (شركة الشحن)');
      } else fail('طريقة دفع التكلفة الإضافية غير معروفة');
      continue;
    }
    if (x.split !== 'value' && x.split !== 'qty') fail('طريقة توزيع التكلفة الإضافية غير معروفة');
    if (!stockIdx.length) fail('التكاليف الإضافية بتنوزّع على المواد: ضيف مادة إلها مخزون للفاتورة');
    if (x.pay === 'cash') {
      const box = state.accounts[x.cashAccountId ?? ''] ?? fail('اختار الصندوق اللي دفعت منه التكلفة الإضافية');
      if (box.currency && box.currency !== currency) fail(`الصندوق "${box.name}" يقبل ${box.currency} فقط`);
    } else if (x.pay === 'supplier') {
      if (!partyId) fail('التكلفة الإضافية على حساب المورد: اختار المورد بالفاتورة');
    } else if (x.pay === 'party') {
      if (!x.partyId || !state.parties[x.partyId]) fail('اختار الجهة اللي إلها التكلفة الإضافية (شركة الشحن أو المخلّص)');
    } else fail('طريقة دفع التكلفة الإضافية غير معروفة');
    const w = stockIdx.map((i) => (x.split === 'qty' ? roundQty(lines[i]!.qty * (lines[i]!.factor ?? 1)) : Math.max(0, amounts[i]!)));
    const parts = allocate(x.amount, w.some((v) => v > 0) ? w : stockIdx.map(() => 1));
    stockIdx.forEach((i, k) => (extraFx[i]! += parts[k]!));
  }

  // التكلفة والدفعات والأرقام لكل سطر
  const planner = new StockPlanner(state);
  const shares = allocate(total + earned, amounts);
  let returnVariance = 0;
  lines.forEach((l, i) => {
    if (!l.itemId) return;
    const item = state.items[l.itemId]!;
    const d = draft.lines[i]!;
    const baseQty = roundQty(l.qty * (l.factor ?? 1));
    const opts = {
      ...(d.batch ? { batch: d.batch } : {}),
      ...(d.expiry ? { expiry: d.expiry } : {}),
      ...(d.serials ? { serials: d.serials } : {}),
      allowNegative,
    };
    if (item.kind === 'stock') {
      if (kind === 'sale') Object.assign(l, planner.out(item.id, warehouseId, baseQty, opts));
      else if (kind === 'sale_return') {
        const cost = Math.round(planner.unitCost(item.id) * baseQty);
        Object.assign(l, { cost }, planner.in(item.id, warehouseId, baseQty, cost, opts));
      } else if (kind === 'purchase') {
        // تكلفة الشراء = حصة السطر من صافي الفاتورة شامل الخصم والضرائب، + حصته من التكاليف الإضافية
        const cost = toBase(shares[i]! + extraFx[i]!);
        const extra = extraFx[i] ? cost - toBase(shares[i]!) : 0;
        Object.assign(l, { cost, ...(extra ? { extra } : {}) }, planner.in(item.id, warehouseId, baseQty, cost, { ...opts, fillShortage: !repricing }));
      } else {
        // مرتجع الشراء يخرج من المخزون بمتوسط التكلفة؛ فرق سعر الإرجاع يذهب لحساب الفروقات
        const out = planner.out(item.id, warehouseId, baseQty, opts);
        Object.assign(l, out);
        returnVariance += toBase(shares[i]!) - out.cost;
      }
    } else if (item.kind === 'composite' && isSaleSide) {
      l.components = (item.recipe ?? []).map((r) => {
        const qty = roundQty(r.qty * baseQty);
        if (kind === 'sale') {
          const o = planner.out(r.itemId, warehouseId, qty, { allowNegative });
          return { itemId: r.itemId, qty, cost: o.cost, ...(o.batches ? { batches: o.batches } : {}) };
        }
        const cost = Math.round(planner.unitCost(r.itemId) * qty);
        // المكوّن ذو الصلاحية يعود في دفعة "مرتجع" لأن دفعته الأصلية غير معروفة
        const back = planner.in(r.itemId, warehouseId, qty, cost, state.items[r.itemId]?.trackExpiry ? { batch: 'مرتجع' } : {});
        return { itemId: r.itemId, qty, cost, ...(back.batches ? { batches: back.batches } : {}) };
      });
      l.cost = l.components.reduce((s, c) => s + c.cost, 0);
    }
  });

  // رأس المال اليدوي لسطر خدمة: بالعملة الأساسية، وبيطلع من حسابه (مش من المخزون)
  const outside = new Map<string, number>(); // بعملة الفاتورة
  let outsideCost = 0;
  for (const l of lines) {
    if (!l.outFrom || !l.outCost) continue;
    l.cost = toBase(l.outCost);
    outsideCost += l.cost;
    const k = l.outParty ? `${l.outFrom}|${l.outParty}` : l.outFrom;
    outside.set(k, (outside.get(k) ?? 0) + l.outCost);
  }

  const id = newId();
  const number = opts.number ?? (state.counters[kind] ?? 0) + 1;
  const partySide = isSaleSide ? SYSTEM_ACCOUNTS.customers : SYSTEM_ACCOUNTS.suppliers;
  // الجهة التي يدخل فيها المال للشركة (مدين في المبيع)
  const moneyIn = kind === 'sale' || kind === 'purchase_return';
  const dr = (amount: number): Pick<LineDraft, 'debit' | 'credit'> => ({ debit: amount });
  const cr = (amount: number): Pick<LineDraft, 'debit' | 'credit'> => ({ credit: amount });
  const money = moneyIn ? dr : cr;
  const against = moneyIn ? cr : dr;
  const fx = { currency, rate };
  const base = { currency: baseCode, rate: 1 };
  const isGoods = (l: InvoiceLine) => !!l.itemId && state.items[l.itemId]!.kind !== 'service';

  const entryLines: LineDraft[] = [];
  const push = (l: LineDraft) => {
    // مبلغ سالب بينقلب للطرف التاني (ما بينحذف بصمت، وإلا القيد بيختل عن حركة المخزون)
    const debit = (l.debit ?? 0) < 0 ? 0 : (l.debit ?? 0);
    const credit = (l.credit ?? 0) < 0 ? 0 : (l.credit ?? 0);
    const fixed = { ...l, debit: debit + Math.max(0, -(l.credit ?? 0)), credit: credit + Math.max(0, -(l.debit ?? 0)) };
    if (!fixed.debit) delete (fixed as { debit?: number }).debit;
    if (!fixed.credit) delete (fixed as { credit?: number }).credit;
    if ((fixed.debit ?? 0) > 0 || (fixed.credit ?? 0) > 0) entryLines.push(fixed);
  };
  push({ accountId: cashAccountId, ...money(paid - splitTotal), ...fx });
  for (const sp of split) {
    if (!sp.boxCurrency) {
      push({ accountId: sp.cashAccountId, ...money(sp.amount), ...fx });
      continue;
    }
    // الصندوق بعملته، وفرق التقريب عن قيمة الجزء بالأساسية على فروقات الصرف
    push({ accountId: sp.cashAccountId, ...money(sp.boxAmount!), currency: sp.boxCurrency, rate: sp.boxRate! });
    const diff = convertMinor(sp.amount, state.currencies[currency]!, state.currencies[baseCode]!, rate) - convertMinor(sp.boxAmount!, state.currencies[sp.boxCurrency]!, state.currencies[baseCode]!, sp.boxRate!);
    // المبيع: الصندوق مدين، فإذا وصل أقل من قيمة الجزء الفرق خسارة (مدين)، وأكتر ربح
    if (diff) push({ accountId: (diff > 0) === moneyIn ? SYSTEM_ACCOUNTS.fxLoss : SYSTEM_ACCOUNTS.fxGain, ...(diff > 0 ? money(diff) : against(-diff)), ...base });
  }
  if (partyId) push({ accountId: partySide, ...money(total - paid), ...fx, partyId });
  // التكاليف الإضافية: من الصندوق، أو على المورد، أو على جهة تانية (والمخزون مدين فيها ضمن التكلفة)
  for (const x of extras) {
    if (x.pay === 'cash') push({ accountId: x.cashAccountId!, credit: x.amount, ...fx });
    else push({ accountId: SYSTEM_ACCOUNTS.suppliers, credit: x.amount, ...fx, partyId: x.pay === 'supplier' ? partyId! : x.partyId! });
    // المبيع: المصروف مدين على حسابه (بالشراء مدين ضمن المخزون)
    if (saleExtras) push({ accountId: x.accountId!, debit: x.amount, ...fx });
  }

  const cost = lines.reduce((s, l) => s + (l.cost ?? 0), 0);
  if (isSaleSide) {
    const goods = lines.reduce((s, l, i) => s + (isGoods(l) ? amounts[i]! : 0), 0);
    const services = subtotal - goods;
    const revenue = kind === 'sale' ? SYSTEM_ACCOUNTS.sales : SYSTEM_ACCOUNTS.salesReturns;
    push({ accountId: revenue, ...against(goods), ...fx });
    push({ accountId: SYSTEM_ACCOUNTS.serviceRevenue, ...against(services), ...fx });
    push({ accountId: SYSTEM_ACCOUNTS.discountAllowed, ...money(discount), ...fx });
    taxResult.taxes.forEach((t) => push({ accountId: t.tax.accountId, ...against(t.amount), ...fx }));
    // المبيع: من حـ/ تكلفة البضاعة إلى حـ/ المخزون، والمرتجع بالعكس
    const out = kind === 'sale';
    push({ accountId: SYSTEM_ACCOUNTS.cogs, ...(out ? dr(cost) : cr(cost)), ...base });
    push({ accountId: SYSTEM_ACCOUNTS.inventory, ...(out ? cr(cost - outsideCost) : dr(cost - outsideCost)), ...base });
    for (const [k, c] of outside) {
      const [acc, party] = k.split('|');
      push({ accountId: acc!, credit: c, ...fx, ...(party ? { partyId: party } : {}) });
    }
    // فرق تقريب التحويل بين رأس المال بعملة الفاتورة ومجموع التكلفة بالأساسية بيضل على التكلفة نفسها
  } else {
    push({ accountId: SYSTEM_ACCOUNTS.inventory, ...against(cost), ...base });
    // شراء مادة انباعت قبل بالسالب: تكلفة اللي انباع بتنتقل من المخزون لتكلفة البضاعة المباعة
    const shortfall = lines.reduce((s, l) => s + (l.shortfall ?? 0), 0);
    if (shortfall > 0) {
      push({ accountId: SYSTEM_ACCOUNTS.cogs, debit: shortfall, ...base });
      push({ accountId: SYSTEM_ACCOUNTS.inventory, credit: shortfall, ...base });
    } else if (shortfall < 0) {
      push({ accountId: SYSTEM_ACCOUNTS.inventory, debit: -shortfall, ...base });
      push({ accountId: SYSTEM_ACCOUNTS.cogs, credit: -shortfall, ...base });
    }
    if (earned > 0) push({ accountId: discountTo!, credit: earned, ...fx });
    // ربح (موجب) أو خسارة (سالب) فرق سعر مرتجع الشراء عن التكلفة
    if (returnVariance > 0) push({ accountId: SYSTEM_ACCOUNTS.countDifferences, credit: returnVariance, ...base });
    if (returnVariance < 0) push({ accountId: SYSTEM_ACCOUNTS.countDifferences, debit: -returnVariance, ...base });
    // السطور بلا مادة مخزون: كل وحدة على حسابها (أصل ثابت أو مصروف)، والباقي مصاريف متنوعة
    const other = new Map<string, number>();
    lines.forEach((l, i) => {
      if (l.itemId && state.items[l.itemId]!.kind === 'stock') return;
      const acc = l.accountId ?? SYSTEM_ACCOUNTS.miscExpenses;
      other.set(acc, (other.get(acc) ?? 0) + shares[i]!);
    });
    for (const [acc, v] of other) push({ accountId: acc, ...against(v), ...fx });
  }

  const entry = ctx.buildEntry({
    date: draft.date,
    memo: `${INVOICE_KIND_NAMES[kind]} رقم ${number}${party ? ` — ${party.name}` : ''}`,
    lines: entryLines,
    source: { type: 'invoice', id },
    ...(draft.createdBy ? { createdBy: draft.createdBy } : {}),
  });

  const due = invoiceDueDate(draft, party, total, paid);
  const invoice: Invoice = {
    id,
    kind,
    number,
    date: draft.date,
    partyId,
    currency,
    rate,
    warehouseId,
    lines,
    discount,
    ...(discountTo && earned > 0 ? { discountTo } : {}),
    taxIds: taxes.map((t) => t.id),
    taxLines: taxResult.taxes.map((t) => ({ taxId: t.tax.id, amount: t.amount })),
    subtotal,
    taxTotal,
    total,
    paid,
    cashAccountId,
    ...(split.length ? { split } : {}),
    ...(draft.salesman ? { salesman: draft.salesman } : {}),
    ...(draft.vatNumber?.trim() ? { vatNumber: draft.vatNumber.trim() } : {}),
    ...(draft.marketerId ? { marketerId: draft.marketerId } : {}),
    ...(draft.notes ? { notes: draft.notes } : {}),
    ...(draft.ref?.trim() ? { ref: draft.ref.trim().slice(0, 40) } : {}),
    ...(due ? { dueDate: due } : {}),
    ...(extras.length ? { extras: extras.map((x) => ({ amount: x.amount, split: x.split, pay: x.pay, ...(x.pay === 'cash' ? { cashAccountId: x.cashAccountId! } : {}), ...(x.pay === 'party' ? { partyId: x.partyId! } : {}), ...(saleExtras ? { accountId: x.accountId! } : {}), ...(x.memo?.trim() ? { memo: x.memo.trim().slice(0, 120) } : {}) })) } : {}),
    ...(draft.source ? { source: draft.source } : {}),
    ...(opts.replaces ? { replaces: opts.replaces } : {}),
    entryId: entry.id,
    createdAt: entry.createdAt,
    createdBy: entry.createdBy,
  };
  // فاتورة مجموعها صفر وموادها بلا تكلفة: ما في ولا رقم بالقيد (كان يطلع «القيد يحتاج سطرين»)
  if (entry.lines.length < 2) fail('مجموع الفاتورة صفر: المادة ما إلها سعر. اكتب سعر المادة أو المبلغ المستلم.');
  return { invoice, entry };
}

/** يحوّل أمر إصلاح إلى بنود فاتورة مبيع: القطع كمواد، وأجور اليد كخدمات. */
export function repairToInvoiceLines(state: CompanyState, repair: RepairOrder, box?: string): InvoiceLineDraft[] {
  return [
    ...repair.parts.map((p) => ({ itemId: p.itemId, description: state.items[p.itemId]?.name ?? '', qty: p.qty, price: p.price })),
    ...repair.labor.map((l) => ({ itemId: null, description: l.description, qty: 1, price: l.amount, ...(l.cost && l.supplierId && state.parties[l.supplierId] ? { outCost: l.cost, outParty: l.supplierId } : l.cost && box ? { outCost: l.cost, outFrom: box } : {}) })),
  ];
}

/** أسطر فاتورة التسليم: أجور الخياطة كخدمات + الأقمشة من المخزون. */
export function tailorToInvoiceLines(state: CompanyState, order: TailorOrder): InvoiceLineDraft[] {
  return [
    ...order.garments.map((g) => ({ itemId: null, description: `خياطة ${g.description}`, qty: g.qty, price: g.price, ...(g.notes ? { note: g.notes } : {}) })),
    ...order.fabrics.map((f) => ({ itemId: f.itemId, description: state.items[f.itemId]?.name ?? '', qty: f.qty, price: f.price })),
  ];
}

/** مجموع العربون الفعّال (السندات غير الملغاة). */
export function tailorDeposits(state: CompanyState, order: TailorOrder): number {
  return order.deposits.filter((d) => !state.voided[d.entryId]).reduce((s, d) => s + d.amount, 0);
}

/** مجموع الطلب قبل الخصم والضريبة. */
export function tailorSubtotal(order: Pick<TailorOrder, 'garments' | 'fabrics'>): number {
  return order.garments.reduce((s, g) => s + Math.round(g.qty * g.price), 0) + order.fabrics.reduce((s, f) => s + Math.round(f.qty * f.price), 0);
}

// ───────────── مشاريع التنفيذ (جبسين وديكور) ─────────────

const r2 = (x: number) => Math.round(x * 100) / 100;

/** أمتار البند بعد المعامل: (طول × عرض) أو طول أو عدد، × المعامل (المرد الجالس ÷ 2). */
export function siteLineMeters(l: Pick<SiteJobLine, 'kind' | 'length' | 'width' | 'factor'>): number {
  const raw = l.kind === 'area' ? r2(l.length * (l.width ?? 0)) : r2(l.length);
  return r2(raw * l.factor);
}

/** قيمة البند: الأمتار × سعر البند (أو سعر المتر العام). */
export function siteLineAmount(job: Pick<SiteJob, 'rate'>, l: SiteJobLine): number {
  return Math.round(siteLineMeters(l) * (l.price ?? job.rate));
}

/** الغرف بالترتيب مع أمتارها وقيمتها (متل الكشف الورقي). */
export function siteJobRooms(job: Pick<SiteJob, 'rate' | 'lines'>): { room: string; meters: number; amount: number; lines: SiteJobLine[] }[] {
  const out: { room: string; meters: number; amount: number; lines: SiteJobLine[] }[] = [];
  for (const l of job.lines) {
    let r = out.find((x) => x.room === l.room);
    if (!r) out.push((r = { room: l.room, meters: 0, amount: 0, lines: [] }));
    r.lines.push(l);
    r.meters = r2(r.meters + siteLineMeters(l));
    r.amount += siteLineAmount(job, l);
  }
  return out;
}

/** مجاميع المشروع قبل الضريبة. */
export function siteJobTotals(job: Pick<SiteJob, 'rate' | 'lines' | 'extras' | 'discount' | 'costs'>) {
  const meters = r2(job.lines.reduce((s, l) => s + siteLineMeters(l), 0));
  const work = job.lines.reduce((s, l) => s + siteLineAmount(job, l), 0);
  const extras = job.extras.reduce((s, x) => s + x.amount, 0);
  const discount = Math.min(job.discount ?? 0, work + extras);
  const total = work + extras - discount;
  const costs = job.costs.reduce((s, x) => s + x.amount, 0);
  return { meters, work, extras, discount, total, costs, profit: total - costs };
}

/** مجموع الدفعات الفعّالة (السندات غير الملغاة). */
export function siteJobDeposits(state: CompanyState, job: SiteJob): number {
  return job.deposits.filter((d) => !state.voided[d.entryId]).reduce((s, d) => s + d.amount, 0);
}

/** سطور الفاتورة: كل بند بأمتاره وسعره، والإضافات مقطوعة. */
export function siteJobToInvoiceLines(job: SiteJob): InvoiceLineDraft[] {
  const dims = (l: SiteJobLine) => (l.kind === 'area' ? `${l.length} × ${l.width}` : `${l.length}${l.kind === 'length' ? ' م' : ''}`) + (l.factor !== 1 ? ` × ${l.factor}` : '');
  return [
    ...job.lines.filter((l) => siteLineMeters(l) > 0).map((l) => ({ itemId: null, description: `${l.room}: ${l.name} (${dims(l)})`, qty: siteLineMeters(l), price: l.price ?? job.rate, ...(l.note ? { note: l.note } : {}) })),
    ...job.extras.filter((x) => x.amount > 0).map((x) => ({ itemId: null, description: x.description, qty: 1, price: x.amount })),
  ];
}

/** مجاميع عرض السعر (للعرض والطباعة). */
export function quoteTotals(state: CompanyState, q: Pick<Quote, 'lines' | 'discount' | 'taxIds'>) {
  const subtotal = q.lines.reduce((s, l) => s + Math.round(l.qty * l.price) - (l.discount ?? 0), 0);
  const taxes = computeTaxes(subtotal - q.discount, q.taxIds.filter((id) => state.taxes[id]).map((id) => ({ ...state.taxes[id]!, active: true })));
  return { subtotal, discount: q.discount, taxes: taxes.taxes, total: taxes.total };
}

// ───────────── ورشة الإنتاج ─────────────

// ───────────── الشحنات ─────────────

export const SHIPMENT_STATUSES: ShipmentStatus[] = ['loading', 'transit', 'customs', 'arrived', 'delivered', 'invoiced', 'cancelled'];
export const SHIPMENT_STATUS_NAMES: Record<ShipmentStatus, string> = {
  loading: 'عم تتحمّل',
  transit: 'بالطريق',
  customs: 'بالجمرك',
  arrived: 'وصلت',
  delivered: 'تسلّمت',
  invoiced: 'مفوترة',
  cancelled: 'ملغاة',
};
/** بنود الأجور الجاهزة على فاتورة النقل والتخليص. */
export const SHIPMENT_CHARGE_PRESETS = ['أجار سيارة', 'تخليص جمركي', 'أجار سيارة + تخليص', 'رسوم جمركية', 'رسوم معبر', 'تحميل وتنزيل', 'تبريد', 'مبيت', 'تأمين'];

/** سطر واحد بتفاصيل الشحنة (للملاحظات والبحث). */
export function shipmentSummary(s: Shipment): string {
  return [
    `شحنة رقم ${s.number}`,
    s.goods ? `البضاعة: ${s.goods}${s.packages ? ` (${s.packages} طرد)` : ''}${s.weight ? ` ${s.weight} كغ` : ''}` : '',
    s.origin || s.destination ? `من ${s.origin || '—'} إلى ${s.destination || '—'}` : '',
    s.border ? `المعبر: ${s.border}` : '',
    s.driver ? `السائق: ${s.driver}` : '',
    s.plate ? `السيارة: ${s.plate}` : '',
    s.declaration ? `البيان: ${s.declaration}` : '',
  ]
    .filter(Boolean)
    .join(' — ');
}

export function shipmentTotals(s: Pick<Shipment, 'charges' | 'costs'>) {
  const total = s.charges.reduce((a, x) => a + x.amount, 0);
  const costs = s.costs.reduce((a, x) => a + x.amount, 0);
  return { total, costs, profit: total - costs };
}

// ───────────── منشرة الحجر ─────────────

/** حجم القص لحد هلق، والباقي من الكتلة (م³). */
export function stoneBlockUsage(b: Pick<StoneBlock, 'volume' | 'cuts' | 'closed'>) {
  const used = Math.round(b.cuts.reduce((s, c) => s + c.volume, 0) * 1000) / 1000;
  const left = b.closed ? 0 : Math.max(0, Math.round((b.volume - used) * 1000) / 1000);
  return { used, left };
}

export const UNIT_NAMES: Record<LengthUnit, string> = { yd: 'يارد', m: 'متر' };
const YARD_M = 0.9144;

/** تحويل طول (× 100) بين الياردة والمتر. */
export function convertLength(value: number, from: LengthUnit, to: LengthUnit): number {
  if (from === to) return value;
  return Math.round(from === 'yd' ? value * YARD_M : value / YARD_M);
}

// أحداث الإصدار الأول كانت بالسنتيمتر (lengthCm / cm): منحوّلها لأمتار × 100 وهي نفس القيمة
type LegacyRoll = Omit<FabricRoll, 'returns' | 'length' | 'unit'> & { unit?: LengthUnit; length?: number; lengthCm?: number; returns: { date: string; length?: number; cm?: number; note?: string }[] };
export function normalizeRoll(r: FabricRoll): FabricRoll {
  const x = r as unknown as LegacyRoll;
  if (x.length !== undefined && x.unit && x.returns.every((y) => y.length !== undefined)) return r;
  const { lengthCm, ...rest } = x;
  return {
    ...rest,
    unit: x.unit ?? 'm',
    length: x.length ?? lengthCm ?? 0,
    returns: x.returns.map(({ cm, ...y }) => ({ ...y, length: y.length ?? cm ?? 0 })),
  };
}
type LegacyCutRoll = { rollId: string; lays?: number; used?: number; cm?: number };
const cutUsed = (r: LegacyCutRoll): number => r.used ?? r.cm ?? 0;
export function normalizeWorkOrder(o: WorkOrder): WorkOrder {
  if (o.stages && o.expenses && o.cuts.every((c) => c.rolls.every((r) => r.used !== undefined))) return o;
  return {
    ...o,
    stages: o.stages ?? [],
    expenses: o.expenses ?? [],
    cuts: o.cuts.map((c) => ({ ...c, rolls: c.rolls.map((r) => ({ rollId: r.rollId, ...(r.lays !== undefined ? { lays: r.lays } : {}), used: cutUsed(r as LegacyCutRoll) })) })),
  };
}

export function sumPieces(list: Record<string, number>[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const rec of list) for (const [k, v] of Object.entries(rec)) out[k] = (out[k] ?? 0) + v;
  return out;
}

export function piecesTotal(rec: Record<string, number>): number {
  return Object.values(rec).reduce((t, v) => t + v, 0);
}

/** كم انقص من التوب بكل المدات (بوحدة التوب × 100). */
export function rollUsed(state: CompanyState, rollId: string): number {
  let t = 0;
  for (const w of Object.values(state.workOrders)) for (const c of w.cuts) for (const r of c.rolls) if (r.rollId === rollId) t += cutUsed(r);
  return t;
}

export function rollReturned(roll: FabricRoll): number {
  return normalizeRoll(roll).returns.reduce((t, x) => t + x.length, 0);
}

export function rollRemaining(state: CompanyState, roll: FabricRoll): number {
  return normalizeRoll(roll).length - rollUsed(state, roll.id) - rollReturned(roll);
}

/** كم مدة بيعطي طول معيّن (بوحدة التوب) لرسمة طولها markerLength (بوحدة الطلبية). */
export function laysFrom(length: number, rollUnit: LengthUnit, markerLength: number, orderUnit: LengthUnit): number {
  const marker = convertLength(markerLength, orderUnit, rollUnit);
  return marker > 0 ? Math.floor(length / marker) : 0;
}

export interface WorkOrderProgress {
  planned: number;
  piecesPerLay: number;
  lays: number; // المدات المنفذة
  laysNeeded: number | null; // المدات المطلوبة حسب الرسمة
  lengthNeeded: number | null; // الطول المطلوب (بوحدة الطلبية × 100)
  cut: number;
  sewing: number;
  done: number;
  damaged: number;
  delivered: number;
  cutBySize: Record<string, number>;
  sewingBySize: Record<string, number>;
  doneBySize: Record<string, number>;
  damagedBySize: Record<string, number>;
  deliveredBySize: Record<string, number>;
  readyBySize: Record<string, number>; // جاهز للتسليم
  usesSewing: boolean;
  usesDone: boolean;
  used: number; // الطول المستهلك (بوحدة الطلبية × 100)
  perPiece: number | null; // متوسط الطول للقطعة (× 100)
  shortage: number; // نقص القطع عن المطلوب بعد القص (المطلوب - المقصوص السليم)
  invoiced: number;
  earned: number; // قيمة القطع المسلّمة (أجرة × عدد)
  expensesCustomer: number;
  expensesWorkshop: number;
}

export function workOrderProgress(state: CompanyState, order: WorkOrder): WorkOrderProgress {
  const o = normalizeWorkOrder(order);
  const unit = o.unit ?? 'm';
  const byStage = (k: WorkStage['stage']) => sumPieces(o.stages.filter((s) => s.stage === k).map((s) => s.pieces));
  const cutBySize = sumPieces(o.cuts.map((c) => c.pieces));
  const sewingBySize = byStage('sewing');
  const doneBySize = byStage('done');
  const damagedBySize = byStage('damaged');
  const deliveredBySize = sumPieces(o.deliveries.map((d) => d.pieces));
  const usesSewing = o.stages.some((s) => s.stage === 'sewing');
  const usesDone = o.stages.some((s) => s.stage === 'done');
  const readyBySize: Record<string, number> = {};
  for (const z of o.sizes) {
    const good = (cutBySize[z] ?? 0) - (damagedBySize[z] ?? 0);
    readyBySize[z] = (usesDone ? (doneBySize[z] ?? 0) : good) - (deliveredBySize[z] ?? 0);
  }
  let used = 0;
  for (const c of o.cuts)
    for (const r of c.rolls) {
      const roll = state.rolls[r.rollId];
      used += roll ? convertLength(r.used, normalizeRoll(roll).unit, unit) : r.used;
    }
  const lays = o.cuts.reduce((t, c) => t + c.rolls.reduce((s, r) => s + (r.lays ?? 0), 0), 0);
  const ratio = o.ratio ?? {};
  const piecesPerLay = piecesTotal(ratio);
  let laysNeeded: number | null = null;
  if (piecesPerLay > 0) {
    laysNeeded = 0;
    for (const z of o.sizes) if ((ratio[z] ?? 0) > 0) laysNeeded = Math.max(laysNeeded, Math.ceil((o.planned[z] ?? 0) / ratio[z]!));
  }
  const cut = piecesTotal(cutBySize);
  const damaged = piecesTotal(damagedBySize);
  const delivered = piecesTotal(deliveredBySize);
  const planned = piecesTotal(o.planned);
  return {
    planned,
    piecesPerLay,
    lays,
    laysNeeded,
    lengthNeeded: laysNeeded !== null && o.markerLength ? laysNeeded * o.markerLength : null,
    cut,
    sewing: piecesTotal(sewingBySize),
    done: piecesTotal(doneBySize),
    damaged,
    delivered,
    cutBySize,
    sewingBySize,
    doneBySize,
    damagedBySize,
    deliveredBySize,
    readyBySize,
    usesSewing,
    usesDone,
    used,
    perPiece: cut > 0 ? used / cut : null,
    shortage: Math.max(0, planned - (cut - damaged)),
    invoiced: o.deliveries.filter((d) => d.invoiceId && !invoiceVoided(state, d.invoiceId)).reduce((t, d) => t + piecesTotal(d.pieces), 0),
    earned: delivered * o.pieceRate,
    expensesCustomer: o.expenses.filter((e) => e.billTo === 'customer' && !state.voided[e.entryId]).reduce((t, e) => t + e.amount, 0),
    expensesWorkshop: o.expenses.filter((e) => e.billTo === 'workshop' && !state.voided[e.entryId]).reduce((t, e) => t + e.amount, 0),
  };
}

// ───────────── المطاعم ─────────────

export interface OrderTotals {
  items: number;
  service: number;
  delivery: number;
  discount: number;
  total: number; // قبل الضريبة
}

/** مجموع الطلب: الأصناف + الخدمة + التوصيل - الخصم. */
/** نسخة من الطلب بأسعار محوّلة لعملة تانية (الحساب بالدولار مثلاً). */
export function convertOrder<T extends Pick<Order, 'lines' | 'deliveryFee' | 'discount'>>(order: T, conv: (minor: number) => number): T {
  return {
    ...order,
    lines: order.lines.map((l) => ({ ...l, price: conv(l.price) })),
    ...(order.deliveryFee ? { deliveryFee: conv(order.deliveryFee) } : {}),
    ...(order.discount ? { discount: conv(order.discount) } : {}),
  };
}

export function orderTotals(order: Pick<Order, 'lines' | 'servicePercent' | 'deliveryFee' | 'discount'>): OrderTotals {
  const items = order.lines.reduce((s, l) => s + Math.round(l.qty * l.price), 0);
  const service = order.servicePercent ? Math.round((items * order.servicePercent) / 100) : 0;
  const delivery = order.deliveryFee ?? 0;
  const discount = Math.min(order.discount ?? 0, items + service + delivery);
  return { items, service, delivery, discount, total: items + service + delivery - discount };
}
