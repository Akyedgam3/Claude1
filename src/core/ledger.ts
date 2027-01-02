import { newId } from './ids';
import { recurringPayments } from './recurring';
import { validCollectPlan } from './collections';
import { applyCommerceEvent, buildInvoice, isMarketer, marketerTerms, convertOrder, orderTotals, piecesTotal, repairToInvoiceLines, rollRemaining, siteJobDeposits, siteJobToInvoiceLines, siteJobTotals, stoneBlockUsage, shipmentSummary, UNIT_NAMES, tailorDeposits, tailorToInvoiceLines, validateCommerceEvent, workOrderProgress, type InvoiceDraft, type InvoiceLineDraft } from './commerce';
import { ACTIVITIES } from './activities';
import { PARTNER_MOVE_NAMES, partnerSourceId, type PartnerMoveKind } from './partners';
import { feedRatesFor, type FeedRates } from './feed-rates';
import { accruedFor, EMPLOYEE_ACCOUNTS, EMPLOYEE_MOVE_NAMES, employeeSourceId, type EmployeeMoveKind } from './employees';
import { loadDemo } from './demo';
import { buildSchedule, installmentState } from './electronics';
import { cashAccountFor, SYSTEM_ACCOUNTS } from './chart-templates';
import { convertMinor, currencyProblem, formatMinor, type Currency } from './money';
import { invoiceMoves, roundQty } from './stock';
import { rebaseState } from './rebase';
import { costPlan } from './recost';
import { isBuiltinList } from './price-tiers';
import { balancesByCurrency, invoiceProfit, isCashBox, partyDebts } from './reports';
import { POULTRY_CUTS } from './poultry';
import { dealerStock, dealerUnitCost } from './dealers';
import { HALL_PERIODS, bookingDeposits, bookingToInvoiceLines, bookingTotals } from './halls';
import { addMonthsIso, renewalStart } from './netsubs';
import { fxMid, fxSide, newRemitCode } from './fx';
import { woodExpenseAccount, woodLotSales } from './woodlots';

/** حساب عمولات المسوّقين (بينعمل لحالو أول مرة). */
/** فك قفل الفترات كلها (حدث period.locked بهالتاريخ بيشيل التاريخ) */
const NO_LOCK = '0000-01-01';

export const COMMISSION_ACCOUNT = '5211';
import { printJobDeposits, printJobToInvoiceLines, printJobTotals } from './printshop';
import { solarDeposits, solarToInvoiceLines, solarTotals } from './solar';
import { DEALER_BOX_ID } from './dealerbox';
import {
  buildAdjustment,
  buildCount,
  buildRevalue,
  buildProduction,
  buildTransfer,
  type AdjustDraft,
  type CountDraft,
  type RevalueDraft,
  type OpsContext,
  type ProductionDraft,
  type TransferDraft,
} from './operations';
import { TRANSIT_WAREHOUSE, pendingShipments } from './warehouses';
import type {
  WoodExpense,
  WoodLot,
  Haul,
  Partner,
  Employee,
  PriceBoard,
  HallBooking,
  NetSub,
  FxBoardRate,
  FxDeal,
  Remittance,
  Dealer,
  DealerMove,
  DealerMoveKind,
  DealerSale,
  DealerSaleLine,
  PrintJob,
  SolarProject,
  Account,
  Appointment,
  CompanyEvent,
  DeletableKind,
  CompanyInfo,
  PriceBasis,
  PriceListDef,
  RecurringExpense,
  CompanyState,
  DiningTable,
  ExchangeRate,
  FabricRoll,
  InstallmentPlan,
  LengthUnit,
  Invoice,
  Item,
  ItemImport,
  JournalEntry,
  JournalLine,
  Order,
  Party,
  Production,
  RateKind,
  RepairOrder,
  Role,
  StockAdjustment,
  StockTransfer,
  Quote,
  SavedDraft,
  SiteJob,
  Shipment,
  StoneBlock,
  TailorOrder,
  Tax,
  User,
  Vehicle,
  Warehouse,
  WorkCut,
  WorkOrder,
  WorkStage,
} from './types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ROLES: Role[] = ['owner', 'manager', 'accountant', 'cashier', 'storekeeper', 'technician', 'viewer'];

export function emptyState(): CompanyState {
  return {
    info: null,
    currencies: {},
    accounts: {},
    rates: [],
    taxes: {},
    entries: [],
    voided: {},
    users: {},
    parties: {},
    items: {},
    warehouses: {},
    stock: {},
    invoices: [],
    adjustments: [],
    transfers: [],
    productions: [],
    vehicles: {},
    repairs: {},
    tables: {},
    orders: {},
    appointments: {},
    tailorOrders: {},
    siteJobs: {},
    partners: {},
    quotes: {},
    drafts: {},
    rolls: {},
    workOrders: {},
    installments: {},
    counters: {},
  };
}

// ───────────── التحقق من صحة الأحداث قبل تسجيلها ─────────────

function fail(message: string): never {
  throw new Error(message);
}

function validateAccount(state: CompanyState, account: Account): void {
  if (!account.id.trim()) fail('رمز الحساب مطلوب');
  if (!account.name.trim()) fail('اسم الحساب مطلوب');
  if (account.parentId !== null) {
    const parent = state.accounts[account.parentId] ?? fail(`الحساب الأب غير موجود: ${account.parentId}`);
    if (!parent.isGroup) fail(`الحساب الأب ${parent.id} ليس حساباً تجميعياً`);
    if (parent.type !== account.type) fail('نوع الحساب يجب أن يطابق نوع الحساب الأب');
    for (let p: Account | undefined = parent; p; p = p.parentId ? state.accounts[p.parentId] : undefined) {
      if (p.id === account.id) fail('لا يمكن جعل الحساب أباً لنفسه');
    }
  }
  if (account.currency && !state.currencies[account.currency]) fail(`عملة غير معرّفة: ${account.currency}`);
  const existing = state.accounts[account.id];
  if (existing && !existing.isGroup && account.isGroup && hasMovements(state, account.id)) {
    fail('لا يمكن تحويل حساب عليه حركات إلى حساب تجميعي');
  }
  if (existing?.isGroup && !account.isGroup && Object.values(state.accounts).some((a) => a.parentId === account.id)) {
    fail('لا يمكن تحويل حساب تجميعي له حسابات فرعية إلى حساب عادي');
  }
  if (existing && existing.type !== account.type) fail('لا يمكن تغيير نوع الحساب');
  // تثبيت عملة حساب عليه حركات مسموح إذا كل حركاته أصلاً بهالعملة (متل البنك بالليرة)، وفك التثبيت دايماً آمن
  if (existing && account.currency && existing.currency !== account.currency) {
    const other = state.entries.some((e) => e.lines.some((l) => l.accountId === account.id && l.currency !== account.currency));
    if (other) fail(`لا يمكن تثبيت عملة الحساب على ${state.currencies[account.currency]?.nameAr ?? account.currency}: عليه حركات بعملة تانية`);
  }
}

function validateEntry(state: CompanyState, entry: JournalEntry): void {
  const base = state.info?.baseCurrency ?? fail('يجب إنشاء الشركة أولاً');
  if (!DATE_RE.test(entry.date)) fail(`تاريخ غير صالح: ${entry.date}`);
  const locked = state.info?.lockedUntil;
  if (locked && entry.date <= locked && entry.source?.type !== 'closing') {
    fail(`الفترة حتى ${locked} مقفلة، لا يمكن تسجيل حركات بتاريخ ${entry.date}`);
  }
  if (entry.lines.length < 2) fail('القيد يحتاج سطرين على الأقل');
  if (state.entries.some((e) => e.id === entry.id)) fail('القيد مسجّل مسبقاً');

  let debit = 0;
  let credit = 0;
  entry.lines.forEach((line, i) => {
    const n = i + 1;
    const account = state.accounts[line.accountId] ?? fail(`السطر ${n}: الحساب غير موجود (${line.accountId})`);
    if (account.isGroup) fail(`السطر ${n}: لا يمكن الترحيل على حساب تجميعي (${account.name})`);
    // الحسابات الأساسية (تكلفة البضاعة، المبيعات، الصندوق...) البرنامج بيرحّل عليها لحالو: ما بتنمنع حتى لو انأرشفت بالغلط
    if (account.archived && !(Object.values(SYSTEM_ACCOUNTS) as string[]).includes(account.id)) fail(`السطر ${n}: الحساب مؤرشف (${account.name})`);
    if (!state.currencies[line.currency]) fail(`السطر ${n}: عملة غير معرّفة (${line.currency})`);
    if (account.currency && account.currency !== line.currency) {
      fail(`السطر ${n}: الحساب ${account.name} يقبل عملة ${account.currency} فقط`);
    }
    if (line.partyId && !state.parties[line.partyId]) fail(`السطر ${n}: الطرف غير موجود`);
    if (line.currency === base && line.rate !== 1) fail(`السطر ${n}: سعر صرف العملة الأساسية يجب أن يكون 1`);
    if (!(line.rate > 0) || !Number.isFinite(line.rate)) fail(`السطر ${n}: سعر صرف غير صالح`);
    for (const v of [line.debit, line.credit, line.baseDebit, line.baseCredit]) {
      if (!Number.isSafeInteger(v) || v < 0) fail(`السطر ${n}: مبلغ غير صالح`);
    }
    if ((line.debit > 0) === (line.credit > 0)) fail(`السطر ${n}: يجب إدخال مدين أو دائن (واحد فقط)`);
    debit += line.baseDebit;
    credit += line.baseCredit;
  });
  if (debit !== credit) fail(`القيد غير متوازن: المدين ${debit} ≠ الدائن ${credit}`);

  if (entry.voidOf) {
    const original = state.entries.find((e) => e.id === entry.voidOf) ?? fail('القيد المراد إلغاؤه غير موجود');
    if (original.voidOf) fail('لا يمكن إلغاء قيد عكسي');
    if (state.voided[original.id]) fail('القيد ملغى مسبقاً');
  }
}

function validateUser(state: CompanyState, user: User): void {
  if (!/^[\p{L}\p{N}._-]{2,32}$/u.test(user.username)) fail('اسم المستخدم من 2 إلى 32 حرفاً بدون مسافات');
  if (!user.displayName.trim()) fail('الاسم الظاهر مطلوب');
  if (!ROLES.includes(user.role)) fail('دور غير معروف');
  const others = Object.values(state.users).filter((u) => u.id !== user.id);
  if (others.some((u) => u.username.toLowerCase() === user.username.toLowerCase())) fail('اسم المستخدم مستخدم مسبقاً');
  const ownersLeft = others.filter((u) => u.role === 'owner' && u.active).length + (user.role === 'owner' && user.active ? 1 : 0);
  if (ownersLeft === 0) fail('يجب أن يبقى مالك واحد فعّال على الأقل');
  if (user.hiddenScreens !== undefined && (!Array.isArray(user.hiddenScreens) || user.hiddenScreens.length > 200 || user.hiddenScreens.some((k) => typeof k !== 'string' || k.length > 40))) fail('قائمة الأقسام المخفية غير صالحة');
  if (user.cashAccountId) {
    const a = state.accounts[user.cashAccountId];
    if (!a || a.isGroup || a.type !== 'asset') fail('الصندوق غير موجود');
  }
}

export function validateEvent(state: CompanyState, event: CompanyEvent): void {
  if (event.type !== 'company.created' && !state.info) fail('يجب إنشاء الشركة أولاً');
  switch (event.type) {
    case 'company.created':
      if (state.info) fail('الشركة منشأة مسبقاً');
      if (!event.info.name.trim()) fail('اسم الشركة مطلوب');
      if (!event.currencies.some((c) => c.code === event.info.baseCurrency)) fail('العملة الأساسية غير موجودة');
      for (const c of event.currencies) {
        const problem = currencyProblem(c);
        if (problem) fail(problem);
      }
      return;
    case 'company.updated':
      if (event.info.baseCurrency && event.info.baseCurrency !== state.info!.baseCurrency) {
        fail('لا يمكن تغيير العملة الأساسية بعد إنشاء الشركة');
      }
      if ('lockedUntil' in event.info) fail('استخدم إقفال الفترة لتغيير تاريخ الإقفال');
      if (event.info.print?.logo && event.info.print.logo.length > 400_000) fail('حجم الشعار كبير، اختر صورة أصغر من 300 كيلوبايت');
      if (event.info.print?.color && !/^#[0-9a-fA-F]{6}$/.test(event.info.print.color)) fail('لون غير صالح');
      if (event.info.collectPlan && !validCollectPlan(event.info.collectPlan)) fail('موعد المطالبة غير صالح');
      if (event.info.print?.terms && event.info.print.terms.length > 2000) fail('نص الشروط طويل جداً');
      if (event.info.activity !== undefined && !(event.info.activity in ACTIVITIES)) fail('نوع نشاط غير معروف');
      if (event.info.priceLists) {
        const names = new Set<string>();
        for (const l of event.info.priceLists) {
          if (!l.id || isBuiltinList(l.id)) fail('معرّف قائمة الأسعار غير صالح');
          if (!l.name?.trim()) fail('اكتب اسم قائمة الأسعار');
          if (!['cost', 'retail', 'wholesale', 'bulk', 'agent'].includes(l.basis)) fail('أساس قائمة الأسعار غير معروف');
          if (!Number.isFinite(l.percent) || l.percent <= -100 || l.percent > 10000) fail('نسبة قائمة الأسعار غير صالحة');
          const n = l.name.trim();
          if (!l.archived && names.has(n)) fail(`في قائمة أسعار اسمها «${n}»`);
          if (!l.archived) names.add(n);
        }
      }
      if (event.info.recurring) {
        for (const r of event.info.recurring) {
          if (!r.id || !r.name?.trim() || r.name.length > 80) fail('اكتب اسم المصروف');
          if (!Number.isSafeInteger(r.amount) || r.amount <= 0) fail('مبلغ المصروف غير صالح');
          if (!state.currencies[r.currency]) fail('العملة غير موجودة');
          const acc = state.accounts[r.accountId];
          if (!acc || acc.isGroup || acc.type !== 'expense') fail('اختار حساب مصروف');
          if (!Number.isInteger(r.day) || r.day < 1 || r.day > 28) fail('يوم الاستحقاق بين 1 و28');
        }
      }
      if (event.info.customize) {
        const c = event.info.customize;
        for (const list of [c.featuresOn, c.featuresOff, c.categories, c.units, c.attributes]) {
          if (list !== undefined && (!Array.isArray(list) || list.length > 500 || list.some((x) => typeof x !== 'string' || x.length > 80))) fail('قائمة تخصيص غير صالحة');
        }
      }
      return;
    case 'currency.saved':
      {
        const problem = currencyProblem(event.currency);
        if (problem) fail(problem);
        const existing = state.currencies[event.currency.code];
        if (existing && existing.decimals !== event.currency.decimals) fail('لا يمكن تغيير المنازل العشرية لعملة مستخدمة');
        if (event.currency.code === state.info!.baseCurrency && event.currency.hidden) fail('لا يمكن إخفاء العملة الأساسية');
        if (!existing && Object.keys(state.currencies).length >= 20) fail('الحد الأقصى 20 عملة');
      }
      return;
    case 'account.saved':
      return validateAccount(state, event.account);
    case 'account.deleted':
      if (!state.accounts[event.accountId]) fail('الحساب غير موجود');
      return;
    case 'record.deleted':
      if (!recordMap(state, event.kind)?.[event.id]) fail('السجل غير موجود');
      return;
    case 'rate.set':
      if (!DATE_RE.test(event.rate.date)) fail('تاريخ غير صالح');
      if (!state.currencies[event.rate.currency]) fail('عملة غير معرّفة');
      if (event.rate.currency === state.info!.baseCurrency) fail('لا حاجة لسعر صرف للعملة الأساسية');
      if (!(event.rate.rate > 0) || !Number.isFinite(event.rate.rate)) fail('سعر الصرف يجب أن يكون أكبر من صفر');
      return;
    case 'tax.saved':
      if (!(event.tax.percent >= 0 && event.tax.percent <= 100)) fail('نسبة الضريبة بين 0 و 100');
      {
        const acc = state.accounts[event.tax.accountId] ?? fail('حساب الضريبة غير موجود');
        if (acc.isGroup) fail('حساب الضريبة يجب ألا يكون تجميعياً');
      }
      return;
    case 'entry.posted':
      return validateEntry(state, event.entry);
    case 'period.locked':
      if (!DATE_RE.test(event.until)) fail('تاريخ غير صالح');
      if (event.entry) {
        if (event.entry.source?.type !== 'closing') fail('قيد الإقفال غير صالح');
        validateEntry(state, event.entry);
      }
      return;
    case 'user.saved':
      return validateUser(state, event.user);
    case 'invoice.posted':
    case 'invoice.voided':
      validateCommerceEvent(state, event);
      return validateEntry(state, event.entry);
    case 'invoice.repriced':
      validateCommerceEvent(state, event);
      validateEntry(state, event.voidEntry);
      validateEntry(state, event.entry);
      if (event.cogsEntry) validateEntry(state, event.cogsEntry);
      return;
    case 'stock.adjusted':
      validateCommerceEvent(state, event);
      if (event.entry) validateEntry(state, event.entry);
      return;
    case 'company.rebased':
      if (!state.currencies[event.to]) fail('العملة غير موجودة');
      if (event.to === state.info!.baseCurrency) fail('هي نفسها العملة الأساسية');
      if (!(event.rate > 0) || !Number.isFinite(event.rate)) fail('اكتب سعر الصرف');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(event.date)) fail('تاريخ غير صالح');
      return;
    case 'company.imported':
      if (state.entries.length || state.invoices.length) fail('الاسترجاع بس بشركة جديدة فاضية');
      if (!event.state?.info || !event.state.users) fail('بيانات الشركة ناقصة');
      return;
    case 'costs.corrected':
      validateCommerceEvent(state, event);
      for (const e of event.entries) validateEntry(state, e);
      return;
    default:
      return validateCommerceEvent(state, event);
  }
}

// ───────────── تصفير الشركة ─────────────

export type ResetMode = 'transactions' | 'all';

/**
 * أحداث شركة جديدة مبنية من الحالة الحالية: نفس الإعدادات والحسابات والمستخدمين، بدون أي حركة.
 * 'transactions' بيخلّي المواد والزباين والموردين والطاولات وسجل الأجهزة/السيارات وأسعار الصرف (أرصدتهم بترجع صفر).
 * 'all' بيرجّع الشركة متل أول يوم (الإعدادات والمستخدمين بس).
 */
export function resetEvents(state: CompanyState, mode: ResetMode): CompanyEvent[] {
  const info = state.info ?? fail('يجب إنشاء الشركة أولاً');
  const { lockedUntil: _locked, ...rest } = info;
  const events: CompanyEvent[] = [{ type: 'company.created', info: rest, currencies: Object.values(state.currencies) }];
  const accounts = Object.values(state.accounts).sort((a, b) => a.id.length - b.id.length || a.id.localeCompare(b.id));
  for (const account of accounts) events.push({ type: 'account.saved', account });
  for (const tax of Object.values(state.taxes)) events.push({ type: 'tax.saved', tax });
  for (const warehouse of Object.values(state.warehouses)) events.push({ type: 'warehouse.saved', warehouse });
  // المالك أولاً: لازم يضل مالك فعّال بكل لحظة
  const users = Object.values(state.users).sort((a, b) => Number(b.role === 'owner' && b.active) - Number(a.role === 'owner' && a.active));
  for (const user of users) events.push({ type: 'user.saved', user });
  if (mode === 'all') return events;
  for (const rate of state.rates) events.push({ type: 'rate.set', rate });
  for (const party of Object.values(state.parties)) events.push({ type: 'party.saved', party });
  for (const dealer of Object.values(state.dealers ?? {})) events.push({ type: 'dealer.saved', dealer });
  // المكوّنات قبل الأصناف اللي بتستعملها
  const pending = Object.values(state.items);
  const done = new Set<string>();
  while (pending.length) {
    const ready = pending.filter((i) => (i.recipe ?? []).every((r) => done.has(r.itemId) || !state.items[r.itemId]));
    const batch = ready.length ? ready : pending.slice();
    for (const item of batch) {
      const recipe = item.recipe?.filter((r) => state.items[r.itemId]);
      events.push({ type: 'item.saved', item: recipe ? { ...item, recipe } : item });
      done.add(item.id);
      pending.splice(pending.indexOf(item), 1);
    }
  }
  for (const table of Object.values(state.tables)) events.push({ type: 'table.saved', table });
  for (const vehicle of Object.values(state.vehicles)) if (state.parties[vehicle.partyId]) events.push({ type: 'vehicle.saved', vehicle });
  return events;
}

// ───────────── تطبيق الأحداث على الحالة (يُستخدم أيضاً عند إعادة التحميل من الملف) ─────────────

/** بيتتبّع المواد الجديدة اللي انحفظت دفعة وحدة (saveItems) مع كمياتها إذا إجت بعدها مباشرة. */
function trackItemBatch(state: CompanyState, event: CompanyEvent): void {
  const last = state.itemBatches?.[state.itemBatches.length - 1];
  if (event.type === 'item.saved' && event.checked) {
    if (state.items[event.item.id]) return;
    if (last?.open) last.itemIds.push(event.item.id);
    else (state.itemBatches ??= []).push({ itemIds: [event.item.id], open: true });
    return;
  }
  if (!last?.open) return;
  if (event.type === 'stock.adjusted' && event.adjustment.kind === 'opening') last.adjustmentId = event.adjustment.id;
  delete last.open;
}

export function applyEvent(state: CompanyState, event: CompanyEvent): CompanyState {
  trackItemBatch(state, event);
  switch (event.type) {
    case 'company.created':
      state.info = { ...event.info };
      for (const c of event.currencies) state.currencies[c.code] = { ...c };
      break;
    case 'company.imported': {
      const next = { ...emptyState(), ...structuredClone(event.state) };
      for (const k of Object.keys(state)) delete (state as unknown as Record<string, unknown>)[k];
      Object.assign(state, next);
      break;
    }
    case 'company.updated':
      state.info = { ...state.info!, ...event.info };
      break;
    case 'company.rebased':
      rebaseState(state, event);
      break;
    case 'currency.saved':
      state.currencies[event.currency.code] = { ...event.currency };
      break;
    case 'account.saved':
      state.accounts[event.account.id] = { ...event.account };
      break;
    case 'account.deleted':
      delete state.accounts[event.accountId];
      break;
    case 'record.deleted': {
      const m = recordMap(state, event.kind);
      if (m) delete m[event.id];
      break;
    }
    case 'rate.set': {
      const r = event.rate;
      const i = state.rates.findIndex((x) => x.date === r.date && x.currency === r.currency && x.kind === r.kind);
      if (i >= 0) state.rates[i] = { ...r };
      else state.rates.push({ ...r });
      break;
    }
    case 'tax.saved':
      state.taxes[event.tax.id] = { ...event.tax };
      break;
    case 'entry.posted':
      state.entries.push(event.entry);
      if (event.entry.voidOf) state.voided[event.entry.voidOf] = event.entry.id;
      break;
    case 'period.locked':
      if (event.entry) state.entries.push(event.entry);
      if (event.until === NO_LOCK) {
        const { lockedUntil: _l, ...rest } = state.info!;
        void _l;
        state.info = rest;
      } else state.info = { ...state.info!, lockedUntil: event.until };
      break;
    case 'user.saved':
      state.users[event.user.id] = { ...event.user };
      break;
    default:
      applyCommerceEvent(state, event);
  }
  return state;
}

function hasMovements(state: CompanyState, accountId: string): boolean {
  return state.entries.some((e) => e.lines.some((l) => l.accountId === accountId));
}

/** آخر سعر صرف مسجّل بالتاريخ المطلوب أو قبله (1 للعملة الأساسية). */
/** مواد المخزون بأسطر فاتورة (مع مكوّنات الأصناف المركّبة). */
function stockItemsOf(state: CompanyState, lines: { itemId?: string | null; components?: { itemId: string }[] }[]): Set<string> {
  const out = new Set<string>();
  for (const l of lines) {
    if (l.itemId && state.items[l.itemId]?.kind === 'stock') out.add(l.itemId);
    for (const c of l.components ?? []) if (state.items[c.itemId]?.kind === 'stock') out.add(c.itemId);
  }
  return out;
}

export function findRate(state: CompanyState, currency: string, date: string, kind: RateKind = 'market'): number | undefined {
  if (currency === state.info?.baseCurrency) return 1;
  let best: ExchangeRate | undefined;
  for (const r of state.rates) {
    if (r.currency === currency && r.kind === kind && r.date <= date && (!best || r.date > best.date)) best = r;
  }
  return best?.rate;
}

// ───────────── واجهة العمليات ─────────────

export interface LineDraft {
  accountId: string;
  debit?: number; // بأصغر وحدة من عملة السطر
  credit?: number;
  currency?: string; // الافتراضي: العملة الأساسية
  rate?: number; // الافتراضي: سعر الصرف المسجّل في تاريخ القيد
  memo?: string;
  costCenter?: string;
  partyId?: string;
}

export interface EntryDraft {
  date: string;
  memo: string;
  lines: LineDraft[];
  source?: { type: string; id: string };
  appliesTo?: string;
  applies?: { entryId: string; amount: number }[];
  createdBy?: string;
}

export interface HaulDraft {
  date: string;
  itemId: string;
  qty: number;
  gross?: number;
  tare?: number;
  vehicle?: string;
  driver?: string;
  ticket?: string;
  currency?: string;
  rate?: number;
  warehouseId?: string;
  supplierId?: string;
  buyPrice: number;
  supplierPaid?: number;
  customerId?: string;
  sellPrice: number;
  customerPaid?: number;
  cashAccountId?: string;
  freight?: number;
  freightPartyId?: string;
  notes?: string;
}

export interface VoucherDraft {
  kind: 'receipt' | 'payment'; // سند قبض / سند دفع
  /** داخلي: رقم السند (بالتعديل بيضل نفس الرقم) */
  number?: number;
  date: string;
  amount: number; // بأصغر وحدة من العملة
  currency?: string;
  rate?: number;
  partyId?: string; // إن وُجد يُرحَّل على حساب العملاء/الموردين
  accountId?: string; // الحساب المقابل (مصروف مثلاً) إن لم يكن طرفاً
  cashAccountId?: string;
  memo: string;
  createdBy?: string;
  /** داخلي: بادئة لمعرّف المصدر (مثلاً `rec:<id>:<YYYY-MM>` للمصاريف الثابتة) — بتضل مع التعديل */
  tag?: string;
  /** «قبض دفعة» من جوّا فاتورة: معرّف قيد الفاتورة، فالدفعة بتسدّها أول */
  appliesTo?: string;
  /** السند بيسدّ كذا فاتورة بمبالغ محددة (كلي أو جزئي)؛ الباقي بيروح على الأقدم */
  applies?: { entryId: string; amount: number }[];
}

/** دين بدون فاتورة: إلي على حدا (owed) أو علي لحدا (owe). */
export interface DebtDraft {
  direction: 'owed' | 'owe';
  partyId: string;
  date: string;
  amount: number; // بأصغر وحدة من العملة
  currency?: string;
  rate?: number;
  /** old: دين قديم من قبل البرنامج. cash: مصاري (سلفة/قرض) طلعت أو فاتت عالصندوق. goods: بضاعة أو خدمة بدون فاتورة. */
  reason: 'old' | 'cash' | 'goods';
  cashAccountId?: string;
  memo?: string;
  createdBy?: string;
}

/** تحويل دين: from دفع لـ to عن حسابنا (أو to قبض من from): الدين بينقص عن from وبيزيد على to، والصندوق ما بيتأثر. */
export interface DebtTransferDraft {
  fromId: string;
  toId: string;
  date: string;
  amount: number; // بأصغر وحدة من العملة
  currency?: string;
  rate?: number;
  memo?: string;
  createdBy?: string;
}

/** تسديد دين: قبضت من حدا أو دفعت لحدا. */
export interface DebtPaymentDraft {
  /** القبض من جوّا فاتورة: قيد الفاتورة، فبتنسدّ هي أول */
  appliesTo?: string;
  /** توزيع القبض/الدفع على فواتير محددة للطرف (بدل «الأقدم أول»)؛ بعملة الدين. */
  applies?: { entryId: string; amount: number }[];
  /**
   * الزبون دفع بعملة غير عملة الدين (دين بالدولار وقبضنا ليرات): `payCurrency`/`payAmount` = اللي فات عالصندوق،
   * و`currency`/`amount` = قديش نزل من الدين. الفرق عن سعر الصرف المسجّل بيروح على فروقات الصرف.
   */
  payCurrency?: string;
  payAmount?: number;
  direction: 'in' | 'out';
  partyId: string;
  date: string;
  amount: number;
  currency?: string;
  rate?: number;
  cashAccountId?: string;
  memo?: string;
  createdBy?: string;
}

export interface OpeningDraft {
  date: string;
  warehouseId?: string;
  accounts?: { accountId: string; debit?: number; credit?: number; currency?: string; rate?: number }[];
  /** amount موجب = الطرف مدين لنا، سالب = نحن مدينون له. */
  parties?: { partyId: string; amount: number; currency?: string; rate?: number }[];
  stock?: AdjustDraft['lines'];
  /** بيان عملية بضاعة أول المدة (الافتراضي «بضاعة أول المدة») */
  memo?: string;
}

/** سطر عميل/مورد من ملف Excel. balance بأصغر وحدة من currency: موجب = عليه (إلنا)، سالب = إلو (علينا). */
export interface PartyImportRow {
  name: string;
  kind?: Party['kind'];
  phone?: string;
  address?: string;
  notes?: string;
  vatNumber?: string;
  balance?: number;
  currency?: string;
}

/** استيراد مواد من ملف Excel: المواد الجديدة، اللي تحدّثت، والكميات (بضاعة أول المدة). */
export interface ImportDraft {
  name: string;
  date: string;
  items: Item[];
  updated?: Item[];
  stock?: AdjustDraft['lines'];
}

export interface CloseOrderOptions {
  date: string;
  paid?: number;
  cashAccountId?: string;
  discount?: number;
  taxIds?: string[];
  partyId?: string | null;
  /** عملة الحساب (الطلب مسعّر بعملة الشركة، فبنحوّله بسعر الصرف). */
  currency?: string;
  rate?: number;
}

/** يستقبل الحدث ليحفظه (على الملف مثلاً) قبل اعتماده في الذاكرة. */
export type EventSink = (event: CompanyEvent) => void;

const RECORD_MAPS: Record<DeletableKind, keyof CompanyState> = { employee: 'employees', partner: 'partners', warehouse: 'warehouses', vehicle: 'vehicles', user: 'users', item: 'items' };
function recordMap(state: CompanyState, kind: DeletableKind): Record<string, unknown> | undefined {
  return state[RECORD_MAPS[kind]] as Record<string, unknown> | undefined;
}

export class Ledger {
  /** اسم المستخدم الذي ينفّذ العمليات حالياً (يُسجَّل في كل مستند). */
  actor = 'system';
  /** فحص إضافي قبل تسجيل أي فاتورة (صلاحيات المستخدم الحالي: البيع بالدين...). بيحطه المنفّذ وقت العملية بس. */
  invoiceCheck?: (invoice: Invoice) => void;
  /**
   * تصحيح التكاليف التلقائي بعد أي عملية بتغيّر تكلفة اللي انباع (إلغاء، تعديل، شراء أو جرد بتاريخ قديم):
   * الأرباح بتضل صحيحة فوراً، مش بس لما تنفتح الشركة. (نسخ التجربة الداخلية بتطفيه)
   */
  autoRecost = true;
  private recostPaused = 0;
  private afterStockChange(itemIds?: Iterable<string>): void {
    if (!this.autoRecost || this.recostPaused) return;
    try {
      // بعد كل عملية مخزون: منتأكد من تكلفة موادها بس (سريع)؛ وبعد الإلغاء والتعديل: كل المواد
      this.recalculateCosts(itemIds ? new Set(itemIds) : undefined);
    } catch (e) {
      // العملية نفسها انحفظت؛ التصحيح بيرجع ينعمل لما تنفتح الشركة
      console.warn('recalculateCosts', e);
    }
  }

  constructor(
    private readonly sink: EventSink,
    public readonly state: CompanyState = emptyState(),
  ) {}

  /** يتحقق من الحدث، ثم يحفظه، ثم يطبّقه. إن فشل الحفظ تبقى الحالة كما هي. */
  emit(event: CompanyEvent): void {
    validateEvent(this.state, event);
    this.sink(event);
    applyEvent(this.state, event);
  }

  get base(): Currency {
    const code = this.state.info?.baseCurrency ?? fail('يجب إنشاء الشركة أولاً');
    return this.state.currencies[code]!;
  }

  private ops(): OpsContext {
    return { state: this.state, baseCode: this.base.code, actor: this.actor, buildEntry: (d) => this.buildEntry(d) };
  }

  createCompany(
    info: CompanyInfo,
    currencies: Currency[],
    accounts: Account[] = [],
    taxes: Tax[] = [],
    warehouses: Warehouse[] = [{ id: 'main', name: 'المستودع الرئيسي' }],
    owner?: User,
  ): void {
    this.emit({ type: 'company.created', info, currencies });
    // الآباء قبل الأبناء
    const sorted = [...accounts].sort((a, b) => a.id.length - b.id.length || a.id.localeCompare(b.id));
    for (const account of sorted) this.saveAccount(account);
    for (const tax of taxes) this.saveTax(tax);
    for (const warehouse of warehouses) this.saveWarehouse(warehouse);
    if (owner) this.saveUser(owner);
  }

  /** تغيير العملة الأساسية (الإعدادات ← الشركة). rate = سعر العملة الجديدة بالقديمة اليوم (كم ليرة بالدولار). */
  changeBaseCurrency(to: string, rate: number, date: string): void {
    this.emit({ type: 'company.rebased', to, rate, date, by: this.actor || undefined });
    this.recalculateCosts();
  }

  updateCompany(info: Partial<CompanyInfo>): void {
    this.emit({ type: 'company.updated', info });
  }

  /** قائمة أسعار جديدة أو تعديلها (الاسم والأساس والنسبة). بيرجّع القائمة. */
  savePriceList(def: { id?: string; name: string; basis: PriceBasis; percent: number }): PriceListDef {
    const lists = [...(this.state.info!.priceLists ?? [])];
    const name = (def.name ?? '').trim();
    const same = lists.find((l) => !l.archived && l.name.trim() === name && l.id !== def.id);
    if (same) fail(`في قائمة أسعار اسمها «${name}»`);
    const list: PriceListDef = { id: def.id || `pl-${lists.length + 1}-${Date.now().toString(36)}`, name, basis: def.basis, percent: Math.round((Number(def.percent) || 0) * 100) / 100 };
    const i = lists.findIndex((l) => l.id === list.id);
    if (i >= 0) lists[i] = list;
    else lists.push(list);
    this.emit({ type: 'company.updated', info: { priceLists: lists } });
    return list;
  }

  /** مصروف ثابت جديد أو تعديله. */
  saveRecurring(def: { id?: string; name: string; amount: number; currency?: string; accountId: string; day: number }): RecurringExpense {
    const list = [...(this.state.info!.recurring ?? [])];
    const name = (def.name ?? '').trim();
    if (list.some((r) => !r.archived && r.name.trim() === name && r.id !== def.id)) fail(`في مصروف ثابت اسمه «${name}»`);
    const r: RecurringExpense = { id: def.id || `rec-${list.length + 1}-${Date.now().toString(36)}`, name, amount: def.amount, currency: def.currency ?? this.base.code, accountId: def.accountId, day: Math.round(Number(def.day) || 1) };
    if (def.id && !list.some((x) => x.id === def.id)) fail('المصروف غير موجود');
    const i = list.findIndex((x) => x.id === r.id);
    if (i >= 0) list[i] = r;
    else list.push(r);
    this.emit({ type: 'company.updated', info: { recurring: list } });
    return r;
  }

  /** حذف مصروف ثابت: بينخفى (السندات اللي انسجّلت بتضل). */
  deleteRecurring(id: string): void {
    const list = this.state.info!.recurring ?? [];
    if (!list.some((r) => r.id === id && !r.archived)) fail('المصروف غير موجود');
    this.emit({ type: 'company.updated', info: { recurring: list.map((r) => (r.id === id ? { ...r, archived: true } : r)) } });
  }

  /** دفع مصروف ثابت عن شهر: سند دفع عادي على حساب المصروف (بيطلع بالسندات والصندوق والتقارير). */
  payRecurring(d: { id: string; month: string; date: string; amount?: number; cashAccountId?: string; memo?: string; createdBy?: string }): JournalEntry {
    const r = (this.state.info!.recurring ?? []).find((x) => x.id === d.id && !x.archived) ?? fail('المصروف غير موجود');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(d.month)) fail('الشهر غير صالح');
    if (recurringPayments(this.state, r.id, d.month).length) fail(`«${r.name}» مدفوع عن هالشهر`);
    const [y, m] = d.month.split('-');
    return this.postVoucher({
      kind: 'payment',
      date: d.date,
      amount: d.amount ?? r.amount,
      currency: r.currency,
      accountId: r.accountId,
      ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}),
      memo: `${r.name} عن شهر ${Number(m)}/${y}${d.memo?.trim() ? ` — ${d.memo.trim()}` : ''}`,
      tag: `rec:${r.id}:${d.month}`,
      ...(d.createdBy ? { createdBy: d.createdBy } : {}),
    });
  }

  /** حذف قائمة أسعار: بتنخفى، والزباين اللي عليها بيرجعوا لشريحتهم (مفرق/جملة...). */
  deletePriceList(id: string): void {
    const lists = this.state.info!.priceLists ?? [];
    if (!lists.some((l) => l.id === id && !l.archived)) fail('قائمة الأسعار غير موجودة');
    this.emit({ type: 'company.updated', info: { priceLists: lists.map((l) => (l.id === id ? { ...l, archived: true } : l)) } });
  }

  /** عملة جديدة أو تعديل اسمها ورمزها. العملة الجديدة بيتعمللها صندوق خاص فيها. */
  /** أسعار لوحة الإدارة (من feed.txt الموقّع): بتنسجّل لحالها. بيرجّع كم سعر انسجّل. */
  applyFeedRates(rates: FeedRates | null | undefined): number {
    const list = feedRatesFor(this.state, rates);
    for (const rate of list) this.emit({ type: 'rate.set', rate });
    return list.length;
  }

  saveCurrency(currency: Currency): Currency {
    const c: Currency = {
      code: String(currency?.code ?? '').trim().toUpperCase(),
      nameAr: String(currency?.nameAr ?? '').trim(),
      symbol: String(currency?.symbol ?? '').trim(),
      decimals: Number(currency?.decimals ?? 2),
      ...(currency?.rateInverted ? { rateInverted: true } : {}),
      ...(currency?.hidden ? { hidden: true } : {}),
    };
    const isNew = !this.state.currencies[c.code];
    this.emit({ type: 'currency.saved', currency: c });
    if (isNew && c.code !== this.base.code && !Object.values(this.state.accounts).some((a) => a.currency === c.code && !a.isGroup)) {
      const parent = this.state.accounts['11']?.isGroup ? '11' : null;
      let id = '';
      for (let n = 9; n < 100 && !id; n++) if (!this.state.accounts[`11${String(n).padStart(2, '0')}`]) id = `11${String(n).padStart(2, '0')}`;
      if (parent && id) this.emit({ type: 'account.saved', account: { id, name: `صندوق ${c.nameAr}`, type: 'asset', parentId: parent, isGroup: false, currency: c.code } });
    }
    return c;
  }

  saveAccount(account: Account): void {
    this.emit({ type: 'account.saved', account });
  }

  /**
   * حذف حساب من الدليل: بس إذا ما انستعمل أبداً (ولا حركة ولا إعداد بيأشّر عليه) وما تحته حسابات.
   * المستعمل بيضل بالأرشفة (إيقاف الاستخدام) حتى ما تخرب الأرصدة والتقارير القديمة.
   */
  deleteAccount(accountId: string): void {
    const a = this.state.accounts[accountId] ?? fail('الحساب غير موجود');
    if ((Object.values(SYSTEM_ACCOUNTS) as string[]).includes(accountId) || a.hidden) fail('هاد حساب أساسي بالبرنامج، ما بينحذف');
    if (Object.values(this.state.accounts).some((x) => x.parentId === accountId)) fail('تحته حسابات فرعية، احذفهن أو انقلهن أول');
    // أي ذكر للحساب بالحركات أو الإعدادات (فواتير، سندات، صناديق المستخدمين، مصاريف ثابتة...) = مستعمل
    const { accounts: _a, ...rest } = this.state;
    if (JSON.stringify(rest).includes(`"${accountId}"`)) fail('هالحساب انستعمل بحركات أو إعدادات، فما بينحذف حتى ما تخرب الأرصدة. فيك تأرشفه: افتحه وعلّم «مؤرشف (إيقاف الاستخدام)».');
    this.emit({ type: 'account.deleted', accountId });
  }

  /**
   * حذف نهائي لسجل (موظف، شريك، مستودع، سيارة/جهاز، مستخدم) بشرط ما يكون إلو أي ذكر بالحركات أو الإعدادات.
   * اللي انستعمل بيتوقف بدل ما ينحذف حتى ما تخرب الأرصدة والسجلات القديمة.
   */
  private deleteRecord(kind: DeletableKind, id: string, label: string, instead: string): void {
    const map = recordMap(this.state, kind) ?? {};
    if (!map[id]) fail(`${label} غير موجود`);
    const rest: Record<string, unknown> = { ...this.state, [RECORD_MAPS[kind]]: Object.fromEntries(Object.entries(map).filter(([k]) => k !== id)) };
    // المعرّف ممكن يكون جزء من مصدر مركّب (متل «موظف:سلفة:الشهر»)
    const used = new RegExp(`["|:]${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["|:]`);
    if (used.test(JSON.stringify(rest))) fail(`${label} إلو حركات بالبرنامج، فما بينحذف حتى ما تخرب الحسابات والسجلات. ${instead}`);
    this.emit({ type: 'record.deleted', kind, id });
  }

  deleteEmployee(id: string): void {
    this.deleteRecord('employee', id, 'الموظف', 'فيك توقفه: افتحه وشيل علامة «على رأس عمله».');
  }

  deletePartner(id: string): void {
    this.deleteRecord('partner', id, 'الشريك', 'فيك توقفه من «تعديل» وشيل علامة «فعّال».');
  }

  deleteWarehouse(id: string): void {
    if (Object.keys(this.state.warehouses).length <= 1) fail('لازم يضل مستودع واحد على الأقل');
    this.deleteRecord('warehouse', id, 'المستودع', 'انقل بضاعته لمستودع تاني وخليه بدون استعمال.');
  }

  deleteVehicle(id: string): void {
    this.deleteRecord('vehicle', id, 'السيارة/الجهاز', 'سجلات الصيانة القديمة مربوطة فيه.');
  }

  deleteUser(id: string): void {
    const u = this.state.users[id] ?? fail('المستخدم غير موجود');
    if (u.role === 'owner') fail('حساب المالك ما بينحذف');
    if (id === this.actor) fail('ما فيك تحذف حسابك وأنت داخل فيه');
    this.deleteRecord('user', id, 'المستخدم', 'فيك توقفه: افتحه وشيل علامة «فعّال».');
  }

  /** صندوق المورد الخاص (مخفي عن الصيدلية)، بينعمل مرة وحدة. */
  setupDealerBox(name = 'صندوق المورد'): Account {
    const existing = this.state.accounts[DEALER_BOX_ID];
    if (existing) return existing;
    const account: Account = { id: DEALER_BOX_ID, name, type: 'asset', parentId: null, isGroup: false, currency: this.base.code, hidden: true };
    this.emit({ type: 'account.saved', account });
    return account;
  }

  /** دين المورد للصيدلية عن فاتورة (داخلي، بينادى بعد فاتورة المورد). */
  setDealerDue(invoiceId: string, amount: number): void {
    this.emit({ type: 'dealerdue.set', invoiceId, amount });
  }

  /** تحويل مصاري بين صندوقين (متل حصة الصيدلية من صندوق المورد للصندوق المشترك). */
  transferBox(t: { date: string; from: string; to: string; amount: number; memo?: string; sourceId?: string; currency?: string }): JournalEntry {
    if (!(t.amount > 0) || !Number.isSafeInteger(t.amount)) fail('المبلغ يجب أن يكون أكبر من صفر');
    if (t.from === t.to) fail('اختار صندوقين مختلفين');
    for (const id of [t.from, t.to]) {
      const a = this.state.accounts[id] ?? fail('الصندوق غير موجود');
      if (a.isGroup || a.type !== 'asset') fail(`«${a.name}» مش صندوق`);
    }
    const from = this.state.accounts[t.from]!, to = this.state.accounts[t.to]!;
    // صندوق بعملة (دولار مثلاً): التحويل بعملته، وسعر الصرف المسجّل بتاريخه
    const currency = t.currency ?? from.currency ?? to.currency ?? this.base.code;
    for (const a of [from, to]) if (a.currency && a.currency !== currency) fail(`«${a.name}» بيقبل ${this.state.currencies[a.currency]?.nameAr ?? a.currency} بس`);
    const cur = currency !== this.base.code ? { currency } : {};
    return this.postEntry({
      date: t.date,
      memo: t.memo?.trim() || `تحويل من ${from.name} إلى ${to.name}`,
      lines: [
        { accountId: t.to, debit: t.amount, ...cur },
        { accountId: t.from, credit: t.amount, ...cur },
      ],
      source: { type: 'boxtransfer', id: t.sourceId ?? newId() },
      createdBy: this.actor,
    });
  }

  /**
   * صرف بين صندوقين بعملتين (ليرة ← دولار مثلاً): بيطلع `amount` من صندوق `from` بعملته وبيفوت `toAmount`
   * على صندوق `to` بعملته. الفرق عن سعر الصرف المسجّل بيروح على «فروقات الصرف» (ربح أو خسارة).
   */
  exchangeBoxes(d: { date: string; from: string; to: string; fromCurrency: string; amount: number; toCurrency: string; toAmount: number; memo?: string }): JournalEntry {
    for (const v of [d.amount, d.toAmount]) if (!(v > 0) || !Number.isSafeInteger(v)) fail('المبلغ يجب أن يكون أكبر من صفر');
    if (d.fromCurrency === d.toCurrency) fail('اختار عملتين مختلفتين (للتحويل بنفس العملة استعمل «تحويل»)');
    const from = this.state.accounts[d.from] ?? fail('الصندوق غير موجود');
    const to = this.state.accounts[d.to] ?? fail('الصندوق غير موجود');
    for (const a of [from, to]) if (a.isGroup || a.type !== 'asset') fail(`«${a.name}» مش صندوق`);
    if (from.currency && from.currency !== d.fromCurrency) fail(`«${from.name}» بيقبل ${this.state.currencies[from.currency]?.nameAr ?? from.currency} بس`);
    if (to.currency && to.currency !== d.toCurrency) fail(`«${to.name}» بيقبل ${this.state.currencies[to.currency]?.nameAr ?? to.currency} بس`);
    const base = this.base;
    const rateOf = (c: string) => (c === base.code ? 1 : (this.rateFor(c, d.date) ?? fail(`سجّل سعر ${this.state.currencies[c]?.nameAr ?? c} لهاليوم أول`)));
    const toBase = (c: string, v: number) => (c === base.code ? v : convertMinor(v, this.state.currencies[c] ?? fail('عملة غير معروفة'), base, rateOf(c)));
    const diff = toBase(d.toCurrency, d.toAmount) - toBase(d.fromCurrency, d.amount);
    const line = (c: string) => (c === base.code ? {} : { currency: c, rate: rateOf(c) });
    const name = (c: string) => this.state.currencies[c]?.nameAr ?? c;
    return this.postEntry({
      date: d.date,
      memo: d.memo?.trim() || `صرف ${name(d.fromCurrency)} بـ${name(d.toCurrency)}: من ${from.name} إلى ${to.name}`,
      lines: [
        { accountId: d.to, debit: d.toAmount, ...line(d.toCurrency) },
        { accountId: d.from, credit: d.amount, ...line(d.fromCurrency) },
        ...(diff > 0 ? [{ accountId: SYSTEM_ACCOUNTS.fxGain, credit: diff }] : diff < 0 ? [{ accountId: SYSTEM_ACCOUNTS.fxLoss, debit: -diff }] : []),
      ],
      source: { type: 'boxtransfer', id: newId() },
      createdBy: this.actor,
    });
  }

  /**
   * تسديد دين بعملة تانية (زبون عليه 35$ ودفع ليرات): الصندوق بعملة الدفع، وحساب الزبون بعملة الدين،
   * والفرق بين قيمتهم بسعر الصرف المسجّل بيروح على فروقات الصرف (4301/5301).
   */
  private settleDebtFx(d: DebtPaymentDraft): JournalEntry {
    const party = this.state.parties[d.partyId] ?? fail('الشخص غير موجود');
    const debtCur = d.currency ?? this.base.code;
    const payCur = d.payCurrency!;
    for (const v of [d.amount, d.payAmount ?? 0]) if (!(v > 0) || !Number.isSafeInteger(v)) fail('المبلغ يجب أن يكون أكبر من صفر');
    const base = this.base;
    const rateOf = (c: string) => (c === base.code ? 1 : (this.rateFor(c, d.date) ?? fail(`سجّل سعر ${this.state.currencies[c]?.nameAr ?? c} لهاليوم أول`)));
    const toBase = (c: string, v: number) => (c === base.code ? v : convertMinor(v, this.state.currencies[c] ?? fail('عملة غير معروفة'), base, rateOf(c)));
    const cash = d.cashAccountId ?? cashAccountFor(this.state, payCur);
    const box = this.state.accounts[cash] ?? fail('الصندوق غير موجود');
    if (box.currency && box.currency !== payCur) fail(`«${box.name}» بيقبل ${this.state.currencies[box.currency]?.nameAr ?? box.currency} بس`);
    const inflow = d.direction === 'in';
    const partyAcc = inflow ? SYSTEM_ACCOUNTS.customers : SYSTEM_ACCOUNTS.suppliers;
    const line = (c: string) => (c === base.code ? {} : { currency: c, rate: rateOf(c) });
    const cashBase = toBase(payCur, d.payAmount!);
    const debtBase = toBase(debtCur, d.amount);
    // القبض: الصندوق مدين والزبون دائن؛ إذا الصندوق أكتر من الدين بالقيمة = ربح صرف
    const gain = inflow ? cashBase - debtBase : debtBase - cashBase;
    const name = (c: string) => this.state.currencies[c]?.nameAr ?? c;
    return this.postEntry({
      date: d.date,
      memo: `${inflow ? 'قبض من' : 'دفع لـ'} ${party.name}: ${name(payCur)} عن دين ${name(debtCur)}${d.memo?.trim() ? ` — ${d.memo.trim()}` : ''}`,
      lines: [
        { accountId: cash, ...(inflow ? { debit: d.payAmount } : { credit: d.payAmount }), ...line(payCur) },
        { accountId: partyAcc, partyId: party.id, ...(inflow ? { credit: d.amount } : { debit: d.amount }), ...line(debtCur) },
        ...(gain > 0 ? [{ accountId: SYSTEM_ACCOUNTS.fxGain, credit: gain }] : gain < 0 ? [{ accountId: SYSTEM_ACCOUNTS.fxLoss, debit: -gain }] : []),
      ],
      source: { type: 'debtfx', id: newId() },
      ...(d.appliesTo ? { appliesTo: d.appliesTo } : {}),
      createdBy: d.createdBy ?? this.actor,
    });
  }

  /** المالك سحب مصاري من الصندوق لإلو (مسحوبات): بتطلع من الصندوق وبتنحسب على جاري المالك، ومش مصروف. */
  drawFromBox(d: { date: string; from: string; amount: number; memo?: string; currency?: string }): JournalEntry {
    if (!(d.amount > 0) || !Number.isSafeInteger(d.amount)) fail('المبلغ يجب أن يكون أكبر من صفر');
    const box = this.state.accounts[d.from] ?? fail('الصندوق غير موجود');
    if (box.isGroup || box.type !== 'asset') fail(`«${box.name}» مش صندوق`);
    const owner = this.partnerLeaf(this.state.accounts[SYSTEM_ACCOUNTS.partnersCurrent] ? SYSTEM_ACCOUNTS.partnersCurrent : fail('حساب جاري المالك غير موجود بدليل الحسابات'), 'المالك');
    const currency = d.currency ?? box.currency ?? this.base.code;
    if (box.currency && box.currency !== currency) fail(`«${box.name}» بيقبل ${box.currency} بس`);
    const cur = currency !== this.base.code ? { currency } : {};
    return this.postEntry({
      date: d.date,
      memo: d.memo?.trim() || `سحب المالك من ${box.name}`,
      lines: [
        { accountId: owner, debit: d.amount, ...cur },
        { accountId: d.from, credit: d.amount, ...cur },
      ],
      source: { type: 'boxtransfer', id: newId() },
      createdBy: this.actor,
    });
  }

  /** تصفير السالب: المالك بيحط مصاري بالصندوق (عكس السحب)، فالرصيد بيرجع صفر أو أكتر. */
  fillBox(d: { date: string; to: string; amount: number; memo?: string; currency?: string }): JournalEntry {
    if (!(d.amount > 0) || !Number.isSafeInteger(d.amount)) fail('المبلغ يجب أن يكون أكبر من صفر');
    const box = this.state.accounts[d.to] ?? fail('الصندوق غير موجود');
    if (box.isGroup || box.type !== 'asset') fail(`«${box.name}» مش صندوق`);
    const owner = this.partnerLeaf(this.state.accounts[SYSTEM_ACCOUNTS.partnersCurrent] ? SYSTEM_ACCOUNTS.partnersCurrent : fail('حساب جاري المالك غير موجود بدليل الحسابات'), 'المالك');
    const currency = d.currency ?? box.currency ?? this.base.code;
    if (box.currency && box.currency !== currency) fail(`«${box.name}» بيقبل ${box.currency} بس`);
    const cur = currency !== this.base.code ? { currency } : {};
    return this.postEntry({
      date: d.date,
      memo: d.memo?.trim() || `المالك حط مصاري بـ${box.name}`,
      lines: [
        { accountId: d.to, debit: d.amount, ...cur },
        { accountId: owner, credit: d.amount, ...cur },
      ],
      source: { type: 'boxtransfer', id: newId() },
      createdBy: this.actor,
    });
  }

  /**
   * الصندوق فيه أكتر من اللي بالدرج (عدّيت الدرج): الفرق بيطلع من الصندوق على رأس المال (المالك سحبهن)
   * أو على «فروقات الصناديق» (نقص ما بيعرف وين راح، مصروف).
   */
  shrinkBox(d: { date: string; from: string; amount: number; to: 'capital' | 'diff'; memo?: string; currency?: string }): JournalEntry {
    if (!(d.amount > 0) || !Number.isSafeInteger(d.amount)) fail('المبلغ يجب أن يكون أكبر من صفر');
    const box = this.state.accounts[d.from] ?? fail('الصندوق غير موجود');
    if (box.isGroup || box.type !== 'asset') fail(`«${box.name}» مش صندوق`);
    const currency = d.currency ?? box.currency ?? this.base.code;
    if (box.currency && box.currency !== currency) fail(`«${box.name}» بيقبل ${box.currency} بس`);
    const target = d.to === 'diff' ? this.boxDiffAccount() : SYSTEM_ACCOUNTS.capital;
    const cur = currency !== this.base.code ? { currency } : {};
    return this.postEntry({
      date: d.date,
      memo: d.memo?.trim() || (d.to === 'diff' ? `نقص بـ${box.name}` : `تعديل رصيد ${box.name} (سحب المالك)`),
      lines: [
        { accountId: target, debit: d.amount, ...cur },
        { accountId: d.from, credit: d.amount, ...cur },
      ],
      source: { type: 'boxtransfer', id: newId() },
      createdBy: this.actor,
    });
  }

  /**
   * تصفير الصناديق نهائياً (الإعدادات ← تصفير الشركة): رصيد كل صندوق (بكل عملة) بيطلع على حساب
   * «فروقات الصناديق» (مصروف) بنفس العملة والسعر، فالصندوق بيصير صفر وما بيروح لصندوق تاني.
   */
  zeroBoxes(d: { date: string; ids: string[]; memo?: string }): JournalEntry {
    if (!d.ids?.length) fail('اختار صندوق واحد على الأقل');
    const lines: EntryDraft['lines'] = [];
    let diffId: string | undefined;
    for (const id of d.ids) {
      const box = this.state.accounts[id] ?? fail('الصندوق غير موجود');
      if (box.isGroup || box.type !== 'asset') fail(`«${box.name}» مش صندوق`);
      const bal: Record<string, number> = {};
      for (const e of this.state.entries) for (const l of e.lines) if (l.accountId === id) bal[l.currency] = (bal[l.currency] ?? 0) + l.debit - l.credit;
      for (const [c, v] of Object.entries(bal)) {
        if (!v) continue;
        diffId ??= this.boxDiffAccount();
        const cur = c !== this.base.code ? { currency: c, rate: this.rateFor(c, d.date) ?? fail(`سجّل سعر ${this.state.currencies[c]?.nameAr ?? c} لهاليوم أول`) } : {};
        lines.push(v > 0 ? { accountId: id, credit: v, ...cur } : { accountId: id, debit: -v, ...cur });
        lines.push(v > 0 ? { accountId: diffId, debit: v, ...cur } : { accountId: diffId, credit: -v, ...cur });
      }
    }
    if (!lines.length) fail('الصناديق اللي اخترتها رصيدها صفر');
    return this.postEntry({
      date: d.date,
      memo: d.memo?.trim() || 'تصفير الصناديق',
      lines,
      source: { type: 'boxtransfer', id: newId() },
      createdBy: this.actor,
    });
  }

  /** حساب «فروقات الصناديق» (مصروف)، بينعمل لحالو أول مرة جنب «فروقات الجرد». */
  boxDiffAccount(): string {
    const found = Object.values(this.state.accounts).find((a) => a.type === 'expense' && !a.isGroup && !a.archived && a.name.startsWith('فروقات الصناديق'));
    if (found) return found.id;
    let n = 5405;
    while (this.state.accounts[String(n)]) n++;
    if (n > 5499) fail('ما في رقم فاضي لحساب «فروقات الصناديق» بدليل الحسابات');
    const parent = this.state.accounts['5402']?.parentId ?? (this.state.accounts['5'] ? '5' : null);
    this.saveAccount({ id: String(n), name: 'فروقات الصناديق', type: 'expense', parentId: parent, isGroup: false, currency: null });
    return String(n);
  }

  saveTax(tax: Tax): void {
    this.emit({ type: 'tax.saved', tax });
  }

  setRate(rate: ExchangeRate): void {
    // التعديل اليدوي بيشيل علامة «تلقائي»
    const { auto: _auto, ...manual } = rate;
    void _auto;
    this.emit({ type: 'rate.set', rate: manual });
  }

  saveUser(user: User): void {
    this.emit({ type: 'user.saved', user });
  }

  rateFor(currency: string, date: string, kind: RateKind = 'market'): number | undefined {
    return findRate(this.state, currency, date, kind);
  }

  postEntry(draft: EntryDraft): JournalEntry {
    const entry = this.buildEntry(draft);
    if (this.state.info?.noNegativeCash) this.guardCashOut(entry);
    this.emit({ type: 'entry.posted', entry });
    return entry;
  }

  /**
   * «منع الرصيد السالب للصناديق»: إذا القيد بيطلّع من صندوق كاش أكتر من الموجود فيه (بعملته) بيرفض.
   * بيمرق بس على العمليات الجديدة (postEntry)؛ قيود الإلغاء العكسية بتمرق من reversal مش من هون فما بتنمنع.
   * البنك (1102) مستثنى لأنه ممكن يكون عليه سحب.
   */
  private guardCashOut(entry: JournalEntry): void {
    const net = new Map<string, { boxId: string; cur: string; out: number }>(); // «معرّف الصندوق|العملة» ← صافي الطالع (دائن − مدين)
    for (const l of entry.lines) {
      const a = this.state.accounts[l.accountId];
      if (!a || a.id === '1102' || !isCashBox(a)) continue;
      const key = `${a.id}|${l.currency}`;
      const cur = net.get(key) ?? { boxId: a.id, cur: l.currency, out: 0 };
      cur.out += l.credit - l.debit;
      net.set(key, cur);
    }
    for (const { boxId, cur, out } of net.values()) {
      if (out <= 0) continue; // داخل أو ما تغيّر
      const box = this.state.accounts[boxId]!;
      const have = balancesByCurrency(this.state, boxId)[cur] ?? 0;
      if (have - out < 0) {
        const c = this.state.currencies[cur];
        const dec = c?.decimals ?? 2;
        const sym = c?.symbol ?? cur;
        fail(`ما في كفاية بـ«${box.name}»: الموجود ${formatMinor(have, dec)} ${sym} وبدك تطلّع ${formatMinor(out, dec)} ${sym}. وضع «منع الرصيد السالب للصناديق» شغّال — عدّل العملية أو أدخل الكاش أول.`);
      }
    }
  }

  /** يبني القيد ويحسب المقابل بالعملة الأساسية دون حفظه. */
  buildEntry(draft: EntryDraft): JournalEntry {
    const base = this.base;
    let inexact = false; // هل نتج عن التحويل كسور قُرّبت؟
    const lines: JournalLine[] = draft.lines.map((d, i) => {
      const currency = this.state.currencies[d.currency ?? base.code] ?? fail(`السطر ${i + 1}: عملة غير معرّفة`);
      const rate =
        currency.code === base.code
          ? 1
          : (d.rate ?? this.rateFor(currency.code, draft.date) ?? fail(`لا يوجد سعر صرف لـ ${currency.nameAr} بتاريخ ${draft.date}`));
      const debit = d.debit ?? 0;
      const credit = d.credit ?? 0;
      const scale = 10 ** (base.decimals - currency.decimals);
      if (rate !== 1 && [debit, credit].some((v) => v && !Number.isInteger(v * rate * scale))) inexact = true;
      return {
        accountId: d.accountId,
        currency: currency.code,
        rate,
        debit,
        credit,
        baseDebit: debit ? convertMinor(debit, currency, base, rate) : 0,
        baseCredit: credit ? convertMinor(credit, currency, base, rate) : 0,
        ...(d.memo ? { memo: d.memo } : {}),
        ...(d.costCenter ? { costCenter: d.costCenter } : {}),
        ...(d.partyId ? { partyId: d.partyId } : {}),
      };
    });
    if (inexact) absorbRounding(lines);

    return {
      id: newId(),
      number: this.state.entries.length + 1,
      date: draft.date,
      memo: draft.memo,
      lines,
      ...(draft.source ? { source: draft.source } : {}),
      ...(draft.appliesTo ? { appliesTo: draft.appliesTo } : {}),
      ...(draft.applies ? { applies: draft.applies } : {}),
      createdAt: new Date().toISOString(),
      createdBy: draft.createdBy ?? this.actor,
    };
  }

  /** لا يُحذف أي قيد؛ الإلغاء يكون بقيد عكسي يحفظ أثر العملية. */
  voidEntry(entryId: string, date: string): JournalEntry {
    const original = this.state.entries.find((e) => e.id === entryId) ?? fail('القيد غير موجود');
    const writeOff = original.source?.type === 'commission' && original.source.id.startsWith('over:');
    if (original.source && !writeOff && !['receipt', 'payment', 'manual', 'opening', 'work-adjust', 'debt', 'debtmove', 'boxtransfer', 'debtfx'].includes(original.source.type)) {
      fail('هذا القيد تابع لمستند؛ ألغِ المستند نفسه');
    }
    const entry = this.reversal(original, date);
    this.emit({ type: 'entry.posted', entry });
    return entry;
  }

  /** إلغاء قيد تابع لعملية الصرافة أو الحوالة (من جوّا العملية نفسها) */
  private voidOwnEntry(entryId: string, date: string): void {
    const original = this.state.entries.find((e) => e.id === entryId) ?? fail('القيد غير موجود');
    if (this.state.voided[entryId]) return;
    this.emit({ type: 'entry.posted', entry: this.reversal(original, date) });
  }

  private reversal(original: JournalEntry, date: string): JournalEntry {
    return {
      id: newId(),
      number: this.state.entries.length + 1,
      date,
      memo: `إلغاء: ${original.memo}`,
      lines: original.lines.map((l) => ({
        ...l,
        debit: l.credit,
        credit: l.debit,
        baseDebit: l.baseCredit,
        baseCredit: l.baseDebit,
      })),
      voidOf: original.id,
      ...(original.source ? { source: original.source } : {}),
      createdAt: new Date().toISOString(),
      createdBy: this.actor,
    };
  }

  // ───────────── إقفال الفترات ─────────────

  /** يمنع أي تعديل على الحركات حتى التاريخ المحدد (بعد تدقيق الشهر مثلاً). */
  lockPeriod(until: string): void {
    this.emit({ type: 'period.locked', until });
  }

  /**
   * فك قفل الفترة (تقرير 2.0.14: قفل اليوم كان يوقف البيع وما في زر يفكّه). ما بيرجع لقبل آخر إقفال سنة،
   * لأنو قيد الإقفال صفّر الإيرادات والمصاريف لهاد التاريخ. `until` = لوين يضل مقفول (فاضي = كلشي مفتوح).
   */
  unlockPeriod(until?: string): void {
    const floor = this.state.entries.filter((e) => e.source?.type === 'closing' && !this.state.voided[e.id]).reduce((d, e) => (e.date > d ? e.date : d), '');
    const target = until && until > floor ? until : floor;
    const cur = this.state.info?.lockedUntil ?? '';
    if (target && cur && target >= cur) fail('هالتاريخ مقفول أصلاً');
    if (until && floor && until < floor) fail(`ما بيصير تفك قبل إقفال السنة (${floor})`);
    this.emit({ type: 'period.locked', until: target || NO_LOCK });
  }

  /**
   * إقفال السنة المالية: تصفير حسابات الإيرادات والمصاريف في الأرباح المدوّرة،
   * ثم قفل الفترة حتى نهاية السنة.
   */
  closeYear(endDate: string): JournalEntry | undefined {
    if (!DATE_RE.test(endDate)) fail('تاريخ غير صالح');
    // نجمع كل الحركات حتى تاريخ الإقفال بما فيها قيود الإقفال السابقة، فيبقى فقط ما لم يُقفل بعد
    // (حتى لو أُقفلت أشهر من السنة سابقاً، أو أُعيد إقفال سنة مقفلة)
    const balances = new Map<string, number>();
    for (const e of this.state.entries) {
      if (e.date > endDate) continue;
      for (const l of e.lines) {
        const type = this.state.accounts[l.accountId]?.type;
        if (type === 'revenue' || type === 'expense') balances.set(l.accountId, (balances.get(l.accountId) ?? 0) + l.baseDebit - l.baseCredit);
      }
    }
    const lines: LineDraft[] = [];
    let net = 0; // مدين - دائن للحسابات المقفلة
    for (const [accountId, b] of balances) {
      if (b === 0) continue;
      net += b;
      lines.push({ accountId, ...(b > 0 ? { credit: b } : { debit: -b }) });
    }
    let entry: JournalEntry | undefined;
    if (lines.length) {
      // net > 0 يعني خسارة (المصاريف أكبر) فتُحمَّل على الأرباح المدوّرة
      lines.push({ accountId: SYSTEM_ACCOUNTS.retainedEarnings, ...(net > 0 ? { debit: net } : { credit: -net }) });
      entry = this.buildEntry({ date: endDate, memo: `إقفال السنة المالية حتى ${endDate}`, lines, source: { type: 'closing', id: endDate } });
    }
    this.emit({ type: 'period.locked', until: endDate, ...(entry ? { entry } : {}) });
    return entry;
  }

  // ───────────── التجارة ─────────────

  saveParty(party: Party): void {
    this.emit({ type: 'party.saved', party });
  }

  /**
   * استيراد عملاء وموردين من Excel (كله أو ولا شي): الاسم الجديد بينضاف ورصيدو بيصير «دين سابق»،
   * والاسم الموجود بتتحدّث بياناته (الهاتف، العنوان...) بس رصيدو ما بيتغيّر، فإعادة نفس الملف ما بتكرّر الديون.
   */
  importParties(rows: PartyImportRow[], date: string): { added: number; updated: number; balances: number } {
    if (!DATE_RE.test(date)) fail('تاريخ غير صالح');
    if (!rows.length) fail('الملف ما فيه أسماء');
    this.trialCopy().applyPartyImport(rows, date);
    return this.applyPartyImport(rows, date);
  }

  private applyPartyImport(rows: PartyImportRow[], date: string): { added: number; updated: number; balances: number } {
    const norm = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase();
    const byName = new Map(Object.values(this.state.parties).filter((p) => !p.archived).map((p) => [norm(p.name), p.id]));
    let added = 0, updated = 0, balances = 0;
    rows.forEach((r, i) => {
      const name = String(r.name ?? '').trim().slice(0, 120);
      if (!name) fail(`السطر ${i + 1}: الاسم فاضي`);
      const fields = {
        ...(r.phone?.trim() ? { phone: r.phone.trim().slice(0, 40) } : {}),
        ...(r.address?.trim() ? { address: r.address.trim().slice(0, 200) } : {}),
        ...(r.notes?.trim() ? { notes: r.notes.trim().slice(0, 500) } : {}),
        ...(r.vatNumber?.trim() ? { vatNumber: r.vatNumber.trim().slice(0, 40) } : {}),
      };
      const id = byName.get(norm(name));
      if (id) {
        const old = this.state.parties[id]!;
        const kind: Party['kind'] = r.kind && r.kind !== old.kind ? 'both' : old.kind;
        this.saveParty({ ...old, ...fields, kind });
        updated++;
        return;
      }
      const party: Party = { id: newId(), kind: r.kind ?? (r.balance && r.balance < 0 ? 'supplier' : 'customer'), name, ...fields };
      this.saveParty(party);
      byName.set(norm(name), party.id);
      added++;
      const amount = Math.round(r.balance ?? 0);
      if (!amount) return;
      const currency = r.currency || this.base.code;
      if (!this.state.currencies[currency]) fail(`السطر ${i + 1}: العملة ${currency} مش معرّفة`);
      this.postDebt({ direction: amount > 0 ? 'owed' : 'owe', partyId: party.id, date, amount: Math.abs(amount), currency, reason: 'old', memo: 'استيراد من Excel', ...(this.actor ? { createdBy: this.actor } : {}) });
      balances++;
    });
    return { added, updated, balances };
  }

  /**
   * الرقم الجاي لنوع فاتورة (المبيع يبلّش من 1000 مثلاً). ما بينزل تحت آخر رقم انعمل حتى ما يتكرّر رقم.
   */
  setInvoiceStart(kind: Invoice['kind'], next: number): void {
    if (!Number.isSafeInteger(next) || next < 1 || next > 1e9) fail('الرقم غير صالح');
    const last = Math.max(0, ...this.state.invoices.filter((x) => x.kind === kind).map((x) => x.number));
    if (next <= last) fail(`آخر فاتورة من هالنوع رقمها ${last}، فالرقم الجاي لازم يكون أكبر منو`);
    this.emit({ type: 'counter.set', key: kind, value: next - 1 });
  }

  /**
   * دمج شخص مكرر بشخص تاني: رصيده (لكل حساب وعملة) بينتقل بقيد واحد، والاسم المكرر بيتأرشف.
   * فواتيره وسنداته القديمة بتضل متل ما هي باسمه القديم.
   */
  mergeParty(fromId: string, toId: string, date: string): JournalEntry | null {
    const from = this.state.parties[fromId] ?? fail('الشخص غير موجود');
    const to = this.state.parties[toId] ?? fail('الشخص اللي بدك تدمج فيه غير موجود');
    if (fromId === toId) fail('اختار شخص تاني');
    if (to.archived) fail(`«${to.name}» محذوف`);
    const sums = new Map<string, { accountId: string; currency: string; cur: number; base: number }>();
    for (const e of this.state.entries) {
      for (const l of e.lines) {
        if (l.partyId !== fromId) continue;
        const k = `${l.accountId}|${l.currency}`;
        const g = sums.get(k) ?? { accountId: l.accountId, currency: l.currency, cur: 0, base: 0 };
        g.cur += l.debit - l.credit;
        g.base += l.baseDebit - l.baseCredit;
        sums.set(k, g);
      }
    }
    const lines: LineDraft[] = [];
    for (const g of sums.values()) {
      if (!g.cur) continue;
      const amt = Math.abs(g.cur);
      const rate = g.currency === this.base.code ? undefined : this.rateFor(g.currency, date) ?? undefined;
      const common = { accountId: g.accountId, currency: g.currency, ...(rate ? { rate } : {}) };
      lines.push({ ...common, partyId: fromId, ...(g.cur > 0 ? { credit: amt } : { debit: amt }) });
      lines.push({ ...common, partyId: toId, ...(g.cur > 0 ? { debit: amt } : { credit: amt }) });
    }
    const entry = lines.length ? this.postEntry({ date, memo: `دمج حساب «${from.name}» مع «${to.name}»`, lines, source: { type: 'merge', id: fromId } }) : null;
    this.saveParty({ ...from, archived: true });
    return entry;
  }

  saveItem(item: Item): void {
    // الصورة لازم تكون مضغوطة صغيرة (الواجهة بتصغّرها): لتحمي حجم البيانات والمزامنة
    if (item.image && item.image.length > 200_000) fail('صورة المادة كبيرة، اختر صورة أصغر');
    this.emit({ type: 'item.saved', item });
  }

  /**
   * تعديل اسم تصنيف أو حذفه (to = ''): بيتغيّر عكل المواد اللي عليه (حتى المحذوفة)
   * وبقائمة التصنيفات بالتخصيص إذا موجودة. بيرجّع عدد المواد اللي تغيّرت.
   */
  renameCategory(from: string, to: string): number {
    const old = (from ?? '').trim();
    const next = (to ?? '').trim();
    if (!old) fail('التصنيف غير موجود');
    if (next.length > 80) fail('اسم التصنيف طويل');
    if (old === next) return 0;
    let n = 0;
    for (const item of Object.values(this.state.items)) {
      if ((item.category ?? '').trim() !== old) continue;
      const { category: _c, ...rest } = item;
      this.emit({ type: 'item.saved', item: next ? { ...rest, category: next } : rest, checked: true });
      n++;
    }
    const info = this.state.info!;
    const c = info.customize ?? {};
    const current = c.categories ?? ACTIVITIES[info.activity ?? 'general']?.categories ?? [];
    let list = current.flatMap((x) => (x === old ? (next ? [next] : []) : [x]));
    if (next && !list.includes(next)) list = [...list, next];
    list = [...new Set(list)];
    if (list.join('\n') !== current.join('\n') || !c.categories) this.emit({ type: 'company.updated', info: { customize: { ...c, categories: list } } });
    return n;
  }

  /**
   * حذف مادة: بتختفي من المواد والبيع، وفواتيرها القديمة بتضل متل ما هي.
   * لازم رصيدها يكون صفر، وما تكون داخلة بوصفة مادة تانية.
   */
  deleteItem(itemId: string): void {
    const item = this.state.items[itemId] ?? fail('المادة غير موجودة');
    if (item.archived) fail('المادة محذوفة مسبقاً');
    // المادة اللي إلها رصيد بتنحذف من القوائم والبيع بس، وكميتها وقيمتها بيضلّوا بالحسابات (وبترجع من «المحذوفة»)
    const inRecipe = Object.values(this.state.items).find((i) => !i.archived && i.recipe?.some((r) => r.itemId === itemId));
    if (inRecipe) fail(`«${item.name}» داخلة بوصفة «${inRecipe.name}»؛ شيلها من الوصفة أول`);
    this.saveItem({ ...item, archived: true });
  }

  /**
   * حذف نهائي للمواد اللي ما إلها أي أثر بالبرنامج (ولا فاتورة ولا حركة مخزون ولا وصفة ولا رصيد ولا أي ذكر): بتنمسح كلياً
   * من غير ما يتأثر شي، ورمزها وباركودها بيتحرروا. اللي إلها أثر بتضل متل ما هي (فيك تحذفها عادي وبتنخفي).
   * ids فاضي = كل المواد (الظاهرة والمحذوفة). بيرجّع كم انحذف وكم ضل.
   */
  purgeUnusedItems(ids?: string[]): { deleted: number; kept: number } {
    const all = this.state.items;
    const wanted = (ids ?? Object.keys(all)).filter((id) => all[id]);
    // كل القيم والمفاتيح بالحالة (غير المواد نفسها) + وصفات وأسعار المواد التانية
    const { items: _i, itemBatches: _b, ...rest } = this.state;
    void _i;
    void _b;
    const refs = new Set<string>(JSON.stringify(rest).match(/[^"|:,{}[\]\s]+/g) ?? []);
    for (const it of Object.values(all)) for (const r of it.recipe ?? []) refs.add(r.itemId);
    let deleted = 0;
    for (const id of wanted) {
      if (refs.has(id)) continue;
      this.emit({ type: 'record.deleted', kind: 'item', id });
      deleted++;
    }
    return { deleted, kept: wanted.length - deleted };
  }

  /** استيراد ملف Excel: المواد + الكميات، وبينحفظ الملف حتى ينحذف لحالو بعدين إذا انستورد بالغلط. */
  importItems(d: ImportDraft): ItemImport {
    const name = String(d.name ?? '').trim().slice(0, 120) || 'ملف Excel';
    if (!DATE_RE.test(d.date)) fail('تاريخ غير صالح');
    if (d.items.length) this.saveItems(d.items);
    if (d.updated?.length) this.saveItems(d.updated);
    const adjustment = d.stock?.length ? this.postOpeningBalances({ date: d.date, stock: d.stock, memo: `استيراد: ${name}` }).adjustment : undefined;
    const imp: ItemImport = {
      id: newId(),
      name,
      date: d.date,
      at: new Date().toISOString(),
      ...(this.actor ? { by: this.actor } : {}),
      itemIds: d.items.map((i) => i.id),
      ...(d.updated?.length ? { updated: d.updated.length } : {}),
      ...(adjustment ? { adjustmentId: adjustment.id } : {}),
    };
    this.emit({ type: 'import.saved', imp });
    return imp;
  }

  /**
   * حذف ملف مستورد بالغلط: كمياتو بتنلغى (عملية بضاعة أول المدة) وموادو الجديدة بتنحذف.
   * المادة اللي صار عليها شغل تاني (فاتورة، وصفة...) بتضل متل ما هي. ملفات تانية ما بتتأثر.
   */
  undoImport(importId: string, date: string): { removed: number; kept: number } {
    const imp = this.state.imports?.[importId] ?? fail('الملف غير موجود');
    if (imp.undone) fail('هالملف انحذف من قبل');
    const r = this.removeImported(imp.adjustmentId, imp.itemIds, date);
    this.emit({ type: 'import.saved', imp: { ...imp, undone: { at: new Date().toISOString(), ...(this.actor ? { by: this.actor } : {}), ...r } } });
    return r;
  }

  /**
   * من سجل الجرد: عملية «بضاعة أول المدة» (استيراد قديم مثلاً) ← بتنلغى كمياتها وبتنحذف موادها
   * اللي ما إلها شغل غير هالعملية. إذا العملية تابعة لملف محفوظ بيمشي متل «حذف الملف».
   */
  undoOpening(adjustmentId: string, date: string): { removed: number; kept: number } {
    const adj = this.state.adjustments.find((a) => a.id === adjustmentId) ?? fail('العملية غير موجودة');
    if (adj.kind !== 'opening' || adj.voidOf) fail('هالعملية مش بضاعة أول المدة');
    const imp = Object.values(this.state.imports ?? {}).find((i) => i.adjustmentId === adjustmentId && !i.undone);
    if (imp) return this.undoImport(imp.id, date);
    return this.removeImported(adjustmentId, [...new Set(adj.lines.map((l) => l.itemId))], date);
  }

  /**
   * حذف استيراد قديم (قبل ما ينحفظ اسم الملف): دفعة مواد انضافت سوا، مع كمياتها إذا إلها.
   * `first` = معرّف أول مادة بالدفعة (ثابت حتى لو انحذفت مواد منها).
   */
  undoItemBatch(first: string, date: string): { removed: number; kept: number } {
    const b = (this.state.itemBatches ?? []).find((x) => x.itemIds[0] === first) ?? fail('الاستيراد غير موجود');
    const adj = b.adjustmentId ? this.state.adjustments.find((a) => a.id === b.adjustmentId) : undefined;
    const ids = new Set([...b.itemIds, ...(adj?.lines.map((l) => l.itemId) ?? [])]);
    return this.removeImported(adj && !adj.voidOf ? adj.id : undefined, [...ids], date);
  }

  private removeImported(adjustmentId: string | undefined, itemIds: string[], date: string): { removed: number; kept: number } {
    const skip = new Set<string>();
    if (adjustmentId) {
      const adj = this.state.adjustments.find((a) => a.id === adjustmentId);
      if (adj) {
        skip.add(adj.id);
        let undo = this.state.adjustments.find((a) => a.voidOf === adj.id);
        if (!undo) {
          try {
            undo = this.voidAdjustment(adj.id, date);
          } catch (e) {
            fail(`ما بينحذف: ${(e as Error).message}. في كميات من هالملف انباعت أو تحرّكت، ألغي حركاتها أول.`);
          }
        }
        skip.add(undo.id);
      }
    }
    // كل ذكر للمادة بالبرنامج غير المواد نفسها والرصيد وملفات الاستيراد وعملية هالملف
    const { items, stock: _s, imports: _im, itemBatches: _ib, adjustments, ...rest } = this.state;
    void _s;
    void _im;
    void _ib;
    const refs = new Set<string>(JSON.stringify([rest, adjustments.filter((a) => !skip.has(a.id))]).match(/[^"|:,{}[\]\s]+/g) ?? []);
    const wanted = new Set(itemIds);
    for (const it of Object.values(items)) if (!wanted.has(it.id)) for (const r of it.recipe ?? []) refs.add(r.itemId);
    const inAdj = new Set(adjustments.filter((a) => skip.has(a.id)).flatMap((a) => a.lines.map((l) => l.itemId)));
    const hide: Item[] = [];
    let removed = 0;
    let kept = 0;
    for (const id of wanted) {
      const it = items[id];
      if (!it || it.archived) continue;
      if (refs.has(id)) {
        kept++;
        continue;
      }
      removed++;
      // إلها حركة الملف وإلغاؤها: بتنحذف (مخفية)، وإلا بتنمسح نهائياً
      if (inAdj.has(id)) hide.push({ ...it, archived: true });
      else this.emit({ type: 'record.deleted', kind: 'item', id });
    }
    if (hide.length) this.saveItems(hide);
    return { removed, kept };
  }

  /** ترجيع مادة محذوفة (بكل رصيدها وفواتيرها). */
  restoreItem(itemId: string): void {
    const item = this.state.items[itemId] ?? fail('المادة غير موجودة');
    if (!item.archived) return;
    const { archived: _a, ...rest } = item;
    void _a;
    this.saveItem(rest);
  }

  /** حفظ مجموعة مواد دفعة واحدة (استيراد من Excel أو توليد مقاسات وألوان). */
  saveItems(items: Item[]): number {
    // فحص الرمز والباركود للدفعة كلها مرة وحدة (استيراد عشرات آلاف المواد كان ياخد دقايق)
    const batch = new Set(items.map((i) => i.id));
    const codes = new Map<string, string>();
    const barcodes = new Map<string, string>();
    for (const i of Object.values(this.state.items)) {
      if (i.archived || batch.has(i.id)) continue;
      codes.set(i.code, i.id);
      for (const b of [i.barcode, ...(i.units ?? []).map((u) => u.barcode)]) if (b) barcodes.set(b, i.id);
    }
    for (const item of items) {
      if (item.archived) continue;
      const c = codes.get(item.code);
      if (c !== undefined && c !== item.id) fail(`الرمز ${item.code} مستخدم لمادة أخرى`);
      codes.set(item.code, item.id);
      for (const b of [item.barcode, ...(item.units ?? []).map((u) => u.barcode)]) {
        if (!b) continue;
        const o = barcodes.get(b);
        if (o !== undefined && o !== item.id) fail(`الباركود ${b} مستخدم لمادة أخرى`);
        barcodes.set(b, item.id);
      }
    }
    for (const item of items) this.emit({ type: 'item.saved', item, checked: true });
    return items.length;
  }

  saveWarehouse(warehouse: Warehouse): void {
    this.emit({ type: 'warehouse.saved', warehouse });
  }

  private partyBaseBalance(partyId: string): number {
    let b = 0;
    for (const e of this.state.entries) for (const l of e.lines) if (l.partyId === partyId) b += l.baseDebit - l.baseCredit;
    return b;
  }

  /** حساب «رصيد الشحن» (المصاري اللي عند الموزّعين كرصيد): بينعمل أول مرة بينطلب. */
  topupAccount(): string {
    const found = Object.values(this.state.accounts).find((a) => (a.topup || a.name.startsWith('رصيد الشحن')) && !a.archived && !a.isGroup);
    if (found) return found.id;
    let n = 1109;
    while (this.state.accounts[String(n)]) n++;
    if (n > 1199) fail('ما في رقم فاضي لحساب «رصيد الشحن» بدليل الحسابات');
    this.saveAccount({ id: String(n), name: 'رصيد الشحن (عند الموزّعين)', type: 'asset', parentId: this.state.accounts['11'] ? '11' : null, isGroup: false, currency: null, topup: true });
    return String(n);
  }

  /** حساب «الخصم المكتسب» (إيراد)، بينعمل لحالو أول مرة جنب «الخصم المسموح به». */
  earnedDiscountAccount(): string {
    const found = Object.values(this.state.accounts).find((a) => a.type === 'revenue' && !a.isGroup && !a.archived && a.name.startsWith('الخصم المكتسب'));
    if (found) return found.id;
    let n = 4104;
    while (this.state.accounts[String(n)]) n++;
    if (n > 4199) fail('ما في رقم فاضي لحساب «الخصم المكتسب» بدليل الحسابات');
    const parent = this.state.accounts['4103']?.parentId ?? (this.state.accounts['41'] ? '41' : null);
    this.saveAccount({ id: String(n), name: 'الخصم المكتسب', type: 'revenue', parentId: parent, isGroup: false, currency: null });
    return String(n);
  }

  /** فاتورة شراء بخصم، والإعداد «خصم الشراء ربح» شغّال: الخصم على «الخصم المكتسب». */
  private discountIncome(draft: InvoiceDraft): InvoiceDraft {
    if (draft.kind !== 'purchase' || !draft.discount || draft.discountTo || !this.state.info?.print?.purchaseDiscountIncome) return draft;
    return { ...draft, discountTo: this.earnedDiscountAccount() };
  }

  /** رأس المال اليدوي: «topup» = حساب رصيد الشحن، وغير هيك لازم يكون صندوق. */
  private outsideFrom(draft: InvoiceDraft): InvoiceDraft {
    if (!draft.lines.some((l) => l.outCost)) return draft;
    return {
      ...draft,
      lines: draft.lines.map((l) => {
        if (!l.outCost) return l;
        if (l.outFrom === 'topup') return { ...l, outFrom: this.topupAccount() };
        if (l.outParty) return l;
        const a = l.outFrom ? this.state.accounts[l.outFrom] : undefined;
        if (!a || !(isCashBox(a) || a.topup)) fail('رأس المال لازم يطلع من صندوق أو من «رصيد الشحن»');
        return l;
      }),
    };
  }

  postInvoice(draft: InvoiceDraft, opts: { number?: number; replaces?: string } = {}): Invoice {
    draft = this.discountIncome(this.outsideFrom(draft));
    const { invoice, entry } = buildInvoice(
      {
        state: this.state,
        baseCode: this.base.code,
        resolveRate: (c, d) => this.rateFor(c, d),
        buildEntry: (d) => this.buildEntry(d),
        partyBalance: (id) => this.partyBaseBalance(id),
      },
      { ...draft, createdBy: draft.createdBy ?? this.actor },
      opts,
    );
    this.invoiceCheck?.(invoice);
    if (draft.marketerId) {
      const m = this.state.parties[draft.marketerId];
      if (!isMarketer(m)) fail('المسوّق غير موجود أو ما إلو عمولة');
      if (invoice.kind !== 'sale') fail('المسوّق بس لفواتير المبيع');
    }
    this.emit({ type: 'invoice.posted', invoice, entry });
    if (invoice.marketerId) this.postCommission(invoice);
    this.afterStockChange(stockItemsOf(this.state, invoice.lines));
    return invoice;
  }

  /**
   * عمولة المسوّق عن فاتورة، مع قواعد المستخدم: فاتورة منشال عنها العمولة، زبون موقّف عنه العمولة من تاريخ،
   * و«بس عالمقبوض» (العمولة × المقبوض من الفاتورة ÷ إجماليها).
   */
  private commissionAmount(invoice: Invoice, m: Party, debts?: Map<string, ReturnType<typeof partyDebts>>): number {
    if (this.state.commissionOff?.[invoice.id]) return 0;
    const stop = invoice.partyId ? m.commissionStops?.[invoice.partyId] : undefined;
    if (stop && invoice.date >= stop) return 0;
    const full = this.fullCommission(invoice, m);
    if (!m.commissionOnPaid || !full) return full;
    const ratio = this.paidRatio(invoice, debts);
    return Math.max(0, Math.round(full * ratio));
  }

  /** قديش انقبض من الفاتورة (0..1): الزبون النقدي = كلها، وإلا الإجمالي ناقص الباقي عليها (توزيع الدفعات عالفواتير). */
  private paidRatio(invoice: Invoice, cache?: Map<string, ReturnType<typeof partyDebts>>): number {
    if (!invoice.partyId || invoice.total <= 0) return 1;
    let d = cache?.get(invoice.partyId);
    if (!d) {
      d = partyDebts(this.state, invoice.partyId);
      cache?.set(invoice.partyId, d);
    }
    let remaining = 0;
    for (const c of d) for (const o of c.open) if (o.source?.type === 'invoice' && o.source.id === invoice.id && o.remaining > 0) remaining += o.remaining;
    return Math.min(1, Math.max(0, (invoice.total - remaining) / invoice.total));
  }

  /** عمولة المسوّق عن فاتورة = ربحها (سعر البيع ناقص تكلفة البضاعة، بعملة الفاتورة) × نسبته. إذا ما في ربح ما في عمولة. */
  private fullCommission(invoice: Invoice, m: Party): number {
    // المسوّق اشترى لحالو (هو الزبون): ما في عمولة، وإلا بتنخصم من دينه على نفس الفاتورة
    if (invoice.partyId && invoice.partyId === m.id) return 0;
    const baseCurrency = this.state.currencies[this.base.code]!;
    const invCurrency = this.state.currencies[invoice.currency] ?? baseCurrency;
    if (m.commissionMode === 'fixed') {
      // مبلغ ثابت بالعملة الأساسية ← بعملة الفاتورة
      const fixed = m.commissionFixed ?? 0;
      if (!fixed) return 0;
      return invoice.currency === this.base.code || !invoice.rate ? fixed : Math.max(0, Math.round(fixed / (invoice.rate * 10 ** (baseCurrency.decimals - invCurrency.decimals))));
    }
    if (m.commissionMode === 'total') return Math.max(0, Math.round(((invoice.subtotal - invoice.discount) * (m.marketerRate ?? 0)) / 100));
    const posted = this.state.invoices.find((i) => i.id === invoice.id) ?? invoice;
    const baseCur = this.state.currencies[this.base.code]!;
    const cur = this.state.currencies[invoice.currency] ?? baseCur;
    // نفس تكلفة «ربح الفاتورة» اللي بيشوفها المستخدم (تكلفة الوصفة محسوبة بسطرها، ومصاريف الشحنة إذا في)
    const costBase = invoiceProfit(this.state, posted).cost;
    const costInv = invoice.rate ? costBase / (invoice.rate * 10 ** (baseCur.decimals - cur.decimals)) : costBase;
    const profit = Math.round(invoice.subtotal - invoice.discount - costInv);
    return Math.max(0, Math.round((profit * (m.marketerRate ?? 0)) / 100));
  }

  /**
   * إعادة حساب عمولات مسوّق من ربح فواتيره: للفواتير القديمة اللي انحسبت عمولتها من قيمة الفاتورة (قبل 1.2.72)،
   * أو بعد تغيير النسبة. العمولة القديمة بتنلغى بقيد عكسي وبتنسجّل الجديدة. بيرجّع عدد الفواتير اللي تغيّرت والفرق.
   */
  recalcCommissions(marketerId: string, date: string): { changed: number; before: number; after: number } {
    const m = this.state.parties[marketerId];
    if (!isMarketer(m)) fail('المسوّق غير موجود أو ما إلو عمولة');
    let changed = 0;
    let before = 0;
    let after = 0;
    const locked = this.state.info?.lockedUntil;
    for (const inv of [...this.state.invoices]) {
      if (inv.marketerId !== marketerId || inv.kind !== 'sale' || inv.voidEntryId) continue;
      const olds = this.state.entries.filter((e) => e.source?.type === 'commission' && e.source.id === inv.id && !this.state.voided[e.id] && !e.voidOf);
      const old = olds.reduce((t, e) => t + e.lines.filter((l) => l.partyId === marketerId).reduce((x, l) => x + l.credit - l.debit, 0), 0);
      const next = this.commissionAmount(inv, m);
      before += old;
      after += next;
      if (old === next) continue;
      changed++;
      const when = locked && inv.date <= locked ? date : inv.date;
      for (const e of olds) this.emit({ type: 'entry.posted', entry: this.reversal(e, when) });
      this.postCommission(locked && inv.date <= locked ? { ...inv, date } : inv);
    }
    return { changed, before, after };
  }

  /**
   * تصحيح تلقائي لمرة وحدة (من 1.2.75): كل عمولات المسوّقين المسجّلة بتنحسب من جديد من صافي ربح كل فاتورة،
   * حتى الفواتير القديمة اللي انحسبت من قيمة الفاتورة. بيتعلّم بالشركة إنه انعمل، فما بيتكرر.
   */
  fixCommissionsOnce(date: string): number {
    if (!this.state.info || this.state.info.commissionsFromProfit) return 0;
    let changed = 0;
    for (const m of Object.values(this.state.parties)) {
      if (!isMarketer(m)) continue;
      if (!this.state.invoices.some((i) => i.marketerId === m.id)) continue;
      changed += this.recalcCommissions(m.id, date).changed;
    }
    this.updateCompany({ commissionsFromProfit: true });
    return changed;
  }

  /** تصحيح لمرة وحدة (2.0.1): العمولات القديمة اللي ما لحقت تصحيح التكلفة بتنحسب من الربح الصح. */
  syncCommissionsOnce(): number {
    if (!this.state.info || this.state.info.commissionsCostSynced) return 0;
    const n = this.syncCommissions();
    this.updateCompany({ commissionsCostSynced: true });
    return n;
  }

  /**
   * «صفّر الزيادة»: المسوّق أخد أكتر من عمولته (مثلاً انعطى حسب الحساب القديم من قيمة الفاتورة).
   * بدل ما تضل دين عليه، بتنسجّل مصروف عمولة إضافية فبيرجع حسابه صفر. كل عملة لحالها.
   */
  writeOffMarketerOver(marketerId: string, date: string): number {
    const m = this.state.parties[marketerId];
    if (!isMarketer(m)) fail('المسوّق غير موجود أو ما إلو عمولة');
    const by: Record<string, number> = {};
    for (const e of this.state.entries) for (const l of e.lines) if (l.partyId === marketerId) by[l.currency] = (by[l.currency] ?? 0) + l.debit - l.credit;
    let n = 0;
    for (const [currency, over] of Object.entries(by)) {
      if (over <= 0) continue;
      if (!this.state.accounts[COMMISSION_ACCOUNT]) {
        const parent = this.state.accounts['52'] ? '52' : this.state.accounts['5'] ? '5' : null;
        this.saveAccount({ id: COMMISSION_ACCOUNT, name: 'عمولات المسوّقين', type: 'expense', parentId: parent, isGroup: false, currency: null });
      }
      const cur = currency !== this.base.code ? { currency } : {};
      this.postEntry({
        date,
        memo: `تصفير الزيادة اللي أخدها ${m.name} (انحسبت عمولة إضافية)`,
        lines: [
          { accountId: COMMISSION_ACCOUNT, debit: over, ...cur },
          { accountId: SYSTEM_ACCOUNTS.suppliers, credit: over, partyId: m.id, ...cur },
        ],
        source: { type: 'commission', id: `over:${newId()}` },
      });
      n++;
    }
    if (!n) fail('ما أخد زيادة، ما في شي يتصفّر');
    return n;
  }

  /** تراجع عن «صفّر الزيادة»: الزيادة بترجع دين على المسوّق (بتنخصم من عمولاته الجاية) وبتنشال من المصاريف. */
  undoMarketerWriteOff(marketerId: string, date: string): number {
    const list = this.state.entries.filter((e) => e.source?.type === 'commission' && e.source.id.startsWith('over:') && !e.voidOf && !this.state.voided[e.id] && e.lines.some((l) => l.partyId === marketerId));
    if (!list.length) fail('ما في تصفير زيادة لهالمسوّق');
    for (const e of list) this.emit({ type: 'entry.posted', entry: this.reversal(e, date) });
    return list.length;
  }

  /** إعادة تسجيل عمولة فاتورة وحدة إذا تغيّرت (القديم بينعكس بتاريخ الفاتورة، أو `date` إذا الفترة مقفلة). */
  private resyncCommission(inv: Invoice, m: Party, date: string, debts?: Map<string, ReturnType<typeof partyDebts>>): boolean {
    const locked = this.state.info?.lockedUntil;
    const olds = this.state.entries.filter((e) => e.source?.type === 'commission' && e.source.id === inv.id && !this.state.voided[e.id] && !e.voidOf);
    const old = olds.reduce((t, e) => t + e.lines.filter((l) => l.partyId === m.id).reduce((x, l) => x + l.credit - l.debit, 0), 0);
    const next = this.commissionAmount(inv, m, debts);
    if (old === next) return false;
    const when = locked && inv.date <= locked ? date : inv.date;
    for (const e of olds) this.emit({ type: 'entry.posted', entry: this.reversal(e, when) });
    this.postCommission(when === inv.date ? inv : { ...inv, date: when });
    return true;
  }

  /** انبعتت مطالبة بالدين عالواتساب لهالشخص (المطالبة الجماعية): بتنحفظ حتى ما تنعاد بنفس اليوم. */
  markReminded(partyId: string, at: string): void {
    if (!this.state.parties[partyId]) fail('الشخص غير موجود');
    if (!/^\d{4}-\d{2}-\d{2}T/.test(at)) fail('وقت غير صالح');
    this.emit({ type: 'party.reminded', partyId, at, by: this.actor });
  }

  /** المطالبة المجدولة اشتغلت (حتى ما تنعاد من جهاز تاني لنفس الموعد). */
  markCollectRan(at: string): void {
    if (!/^\d{4}-\d{2}-\d{2}T/.test(at)) fail('وقت غير صالح');
    this.emit({ type: 'collect.ran', at });
  }

  /** «بدون عمولة» / «رجّع العمولة» لفاتورة مبيع وحدة من فواتير المسوّق. */
  setInvoiceCommission(invoiceId: string, on: boolean, date: string): number {
    const inv = this.state.invoices.find((i) => i.id === invoiceId) ?? fail('الفاتورة غير موجودة');
    if (inv.voidEntryId) fail('الفاتورة ملغاة');
    const m = inv.marketerId ? this.state.parties[inv.marketerId] : undefined;
    if (!isMarketer(m)) fail('الفاتورة ما إلها مسوّق');
    if (!on === !!this.state.commissionOff?.[inv.id]) return 0;
    this.emit({ type: 'commission.toggled', invoiceId: inv.id, off: !on });
    return this.resyncCommission(inv, m, date) ? 1 : 0;
  }

  /**
   * بعد تغيير قواعد مسوّق (زباين موقّفين، بس عالمقبوض): فواتيره بتنحسب من جديد. `partyIds` = بس فواتير هالزباين.
   * بيرجّع عدد الفواتير اللي تغيّرت عمولتها.
   */
  resyncMarketer(marketerId: string, date: string, partyIds?: string[]): number {
    const m = this.state.parties[marketerId];
    if (!isMarketer(m)) fail('المسوّق غير موجود أو ما إلو عمولة');
    const only = partyIds ? new Set(partyIds) : null;
    const debts = new Map<string, ReturnType<typeof partyDebts>>();
    let n = 0;
    for (const inv of [...this.state.invoices]) {
      if (inv.marketerId !== m.id || inv.kind !== 'sale' || inv.voidEntryId) continue;
      if (only && !(inv.partyId && only.has(inv.partyId))) continue;
      if (this.resyncCommission(inv, m, date, debts)) n++;
    }
    return n;
  }

  /**
   * بعد كل عملية: مسوّقين «بس عالمقبوض» عمولتهم بتلحق دفعات الزبون (سند قبض، إلغاء دفعة، تعديل فاتورة).
   * سريع إذا ما في حدا هيك. الفترات المقفلة ما بتتغيّر.
   */
  syncPaidCommissions(): number {
    const ms = new Set(Object.values(this.state.parties).filter((p) => p.commissionOnPaid && isMarketer(p)).map((p) => p.id));
    if (!ms.size) return 0;
    const locked = this.state.info?.lockedUntil;
    const debts = new Map<string, ReturnType<typeof partyDebts>>();
    let n = 0;
    for (const inv of [...this.state.invoices]) {
      if (!inv.marketerId || !ms.has(inv.marketerId) || inv.kind !== 'sale' || inv.voidEntryId) continue;
      if (locked && inv.date <= locked) continue;
      if (this.resyncCommission(inv, this.state.parties[inv.marketerId]!, inv.date, debts)) n++;
    }
    return n;
  }

  /**
   * عمولات فواتير المسوّقين (نظام «من الربح») بتتبع تكلفة الفاتورة: إذا التكلفة تصحّحت بعد الحفظ (بيع قبل إدخال الشراء،
   * تعديل سعر الشراء، إلغاء أو تعديل فاتورة شراء) القيد القديم بينعكس بتاريخ الفاتورة وبتنسجّل العمولة الصح. الفترات المقفلة ما بتتغيّر.
   */
  syncCommissions(ids?: Set<string>): number {
    if (ids && !ids.size) return 0;
    const locked = this.state.info?.lockedUntil;
    let n = 0;
    for (const inv of [...this.state.invoices]) {
      if ((ids && !ids.has(inv.id)) || !inv.marketerId || inv.kind !== 'sale' || inv.voidEntryId) continue;
      if (locked && inv.date <= locked) continue;
      const m = this.state.parties[inv.marketerId];
      if (!isMarketer(m) || (m.commissionMode && m.commissionMode !== 'profit')) continue;
      const olds = this.state.entries.filter((e) => e.source?.type === 'commission' && e.source.id === inv.id && !this.state.voided[e.id] && !e.voidOf);
      const old = olds.reduce((t, e) => t + e.lines.filter((l) => l.partyId === m.id).reduce((x, l) => x + l.credit - l.debit, 0), 0);
      const next = this.commissionAmount(inv, m);
      if (old === next) continue;
      for (const e of olds) this.emit({ type: 'entry.posted', entry: this.reversal(e, inv.date) });
      this.postCommission(inv);
      n++;
    }
    return n;
  }

  /** عمولة المسوّق عن فاتورة: مصروف «عمولات المسوّقين» ودين إلو (بيتصفّى بسند دفع). */
  private postCommission(invoice: Invoice): void {
    const m = this.state.parties[invoice.marketerId!];
    if (!m || !isMarketer(m)) return;
    const amount = this.commissionAmount(invoice, m);
    if (amount <= 0) return;
    if (!this.state.accounts[COMMISSION_ACCOUNT]) {
      const parent = this.state.accounts['52'] ? '52' : this.state.accounts['5'] ? '5' : null;
      this.saveAccount({ id: COMMISSION_ACCOUNT, name: 'عمولات المسوّقين', type: 'expense', parentId: parent, isGroup: false, currency: null });
    }
    const cur = invoice.currency !== this.base.code ? { currency: invoice.currency, rate: invoice.rate } : {};
    this.postEntry({
      date: invoice.date,
      memo: `عمولة ${m.name} (${marketerTerms(m)}) عن فاتورة مبيع رقم ${invoice.number}${invoice.partyId ? ` — ${this.state.parties[invoice.partyId]?.name ?? ''}` : ''}`,
      lines: [
        { accountId: COMMISSION_ACCOUNT, debit: amount, ...cur },
        { accountId: SYSTEM_ACCOUNTS.suppliers, credit: amount, partyId: m.id, ...cur },
      ],
      source: { type: 'commission', id: invoice.id },
    });
  }

  /**
   * تعديل فاتورة: بتنلغى القديمة (بتاريخها) وبتنسجّل الجديدة بنفس الرقم. السجل بيضل محفوظ (القديمة ملغاة ومربوطة بالجديدة).
   * منجرّب العملية كاملة على نسخة أول، فإذا في شي غلط ما بيتغيّر شي.
   */
  replaceInvoice(invoiceId: string, draft: InvoiceDraft): Invoice {
    const old = this.state.invoices.find((i) => i.id === invoiceId) ?? fail('الفاتورة غير موجودة');
    if (old.voidEntryId) fail('الفاتورة ملغاة؛ ما بتتعدّل');
    if (old.source) fail('هالفاتورة طالعة من طلب أو مشروع أو أمر صيانة؛ عدّلها من هناك (ألغِ الفاتورة وعدّل المستند)');
    if (draft.kind !== old.kind) fail('ما بيصير تغيّر نوع الفاتورة');
    if (this.state.invoices.some((i) => i.replaces === old.id)) fail('هالفاتورة معدّلة من قبل');
    const next: InvoiceDraft = this.discountIncome({ ...draft });
    delete next.source;
    // فاتورة شراء نفس البضاعة والكميات (تعديل سعر أو مورد أو ملاحظات): ما منحرّك المخزون، لأنو ممكن انباع منها أو انتقلت لمستودع تاني
    if (old.kind === 'purchase' && this.sameStock(old, next)) return this.repriceInvoice(old, next);
    const trial = new Ledger(() => {}, structuredClone(this.state));
    trial.actor = this.actor;
    trial.autoRecost = false;
    if (this.invoiceCheck) trial.invoiceCheck = this.invoiceCheck;
    // فاتورة شراء انباع جزء منها: إلغاؤها لحالو بيطلّع أكتر من الموجود، فمنحكم على النتيجة (القديمة ملغاة + الجديدة):
    // المهم ما يصير المخزون سالب بالآخر (إلا إذا كان سالب من قبل).
    let net = false;
    try {
      trial.voidInvoice(old.id, old.date);
    } catch (e) {
      // المواد بالدفعات/التسلسلي ما منحسبها بالصافي، إلا إذا سطورها نفسها ما تغيّرت (بتنلغى وبترجع متل ما هي)
      const simple = old.kind === 'purchase' && this.trackedLinesSame(old, next);
      if (!simple) {
        if (old.kind !== 'purchase') throw e;
        fail(`${(e as Error).message}. لتعدّل السعر بس خلّي المواد والكميات متل ما هي. ولتغيّر الكمية: رجّع البضاعة للمستودع الأصلي (إلغاء التحويل)، أو اعمل مرتجع شراء بالفرق.`);
      }
      net = true;
      trial.withNegativeStock(() => trial.voidInvoice(old.id, old.date));
    }
    trial.postInvoice(next, { number: old.number, replaces: old.id });
    if (net && !this.state.info?.allowNegativeStock) {
      for (const m of invoiceMoves(this.state, old)) {
        const before = this.state.stock[m.itemId]?.qty[m.warehouseId] ?? 0;
        const after = trial.state.stock[m.itemId]?.qty[m.warehouseId] ?? 0;
        if (after < Math.min(0, before) - 1e-9) {
          const item = this.state.items[m.itemId];
          fail(`لا يمكن: اللي طلع من "${item?.name ?? m.itemId}" (بيع أو إنتاج أو تحويل) أكتر من الكمية الجديدة، فالمخزون بيصير ${roundQty(after)} ${item?.unit ?? ''}. زيد الكمية بالفاتورة، أو اعمل مرتجع شراء بالفرق.`);
        }
      }
    }
    this.recostPaused++;
    let result: Invoice;
    try {
      const run = () => this.voidInvoice(old.id, old.date);
      if (net) this.withNegativeStock(run);
      else run();
      result = this.postInvoice(next, { number: old.number, replaces: old.id });
    } finally {
      this.recostPaused--;
    }
    this.afterStockChange(new Set([...stockItemsOf(this.state, old.lines), ...stockItemsOf(this.state, result.lines)]));
    // «بدون عمولة» على الفاتورة القديمة بيضل على المعدّلة
    if (this.state.commissionOff?.[old.id] && result.marketerId && isMarketer(this.state.parties[result.marketerId])) {
      this.emit({ type: 'commission.toggled', invoiceId: result.id, off: true });
      this.resyncCommission(result, this.state.parties[result.marketerId]!, result.date);
    }
    return result;
  }

  /** بينفّذ عملية والمخزون السالب مسموح مؤقتاً (للتعديل اللي المهم فيه النتيجة النهائية). */
  withNegativeStock<T>(fn: () => T): T {
    const info = this.state.info;
    if (!info || info.allowNegativeStock) return fn();
    info.allowNegativeStock = true;
    try {
      return fn();
    } finally {
      delete this.state.info!.allowNegativeStock;
    }
  }

  /**
   * حذف فاتورة انعملت بالغلط: بتنلغى بتاريخها نفسه (فأرباح وصندوق هداك اليوم بيرجعوا متل ما كانوا)
   * وبتختفي من سجل الفواتير. إذا فترتها مقفلة بتنلغى بتاريخ اليوم. القيود بتضل محفوظة للمراجعة.
   */
  deleteInvoice(invoiceId: string, today: string): void {
    const invoice = this.state.invoices.find((i) => i.id === invoiceId) ?? fail('الفاتورة غير موجودة');
    if (invoice.voidEntryId) fail('الفاتورة ملغاة مسبقاً');
    const locked = this.state.info?.lockedUntil;
    this.voidInvoice(invoiceId, locked && invoice.date <= locked ? today : invoice.date, { deleted: true });
  }

  /** نفس المواد والكميات والوحدات والأرقام التسلسلية والدفعات والمستودع؟ */
  /** سطور فاتورة الشراء اللي إلها دفعة أو أرقام تسلسلية: نفسها بالتعديل (نفس المادة والكمية والوحدة والدفعة والصلاحية والأرقام). */
  private trackedLinesSame(old: Invoice, d: InvoiceDraft): boolean {
    const wh = d.warehouseId ?? Object.keys(this.state.warehouses)[0];
    const ser = (s?: string[]) => [...(s ?? [])].map((x) => x.trim()).filter(Boolean).sort().join('|');
    const a = old.lines
      .filter((l) => l.itemId && (l.serials?.length || l.batches?.some((b) => b.batch)))
      .map((l) => [l.itemId, roundQty(l.qty), l.unit ?? '', l.batches?.[0]?.batch ?? '', l.batches?.[0]?.expiry ?? '', ser(l.serials)].join('~'))
      .sort();
    if (!a.length) return true;
    if (wh !== old.warehouseId) return false;
    const tracked = (id: string | null | undefined) => {
      const it = id ? this.state.items[id] : undefined;
      return !!it && (!!it.trackExpiry || !!it.trackSerial);
    };
    const b = d.lines
      .filter((l) => l.itemId && (tracked(l.itemId) || l.serials?.length || l.batch?.trim()))
      .map((l) => [l.itemId, roundQty(l.qty), l.unit ?? '', l.batch?.trim() || l.expiry || '', l.expiry ?? '', ser(l.serials)].join('~'))
      .sort();
    return a.length === b.length && a.every((x, i) => x === b[i]);
  }

  private sameStock(old: Invoice, d: InvoiceDraft): boolean {
    const wh = d.warehouseId ?? Object.keys(this.state.warehouses)[0];
    if (wh !== old.warehouseId) return false;
    const a = old.lines.filter((l) => l.itemId);
    const b = d.lines.filter((l) => l.itemId);
    if (a.length !== b.length) return false;
    const ser = (s?: string[]) => [...(s ?? [])].map((x) => x.trim()).filter(Boolean).sort().join('|');
    return a.every((x, i) => {
      const y = b[i]!;
      const batch = x.batches?.[0];
      return (
        x.itemId === y.itemId &&
        Math.abs(x.qty - y.qty) < 1e-9 &&
        (x.unit ?? '') === (y.unit ?? '') &&
        ser(x.serials) === ser(y.serials) &&
        (batch?.batch ?? '') === (y.batch?.trim() || (batch ? y.expiry ?? '' : '')) &&
        (batch?.expiry ?? '') === (batch ? y.expiry ?? '' : '')
      );
    });
  }

  /**
   * تعديل فاتورة شراء بدون تحريك البضاعة: منحسب الفاتورة الجديدة كأنو القديمة ما كانت، ومنعكس قيدها.
   * فرق تكلفة كل مادة بيروح على قيمة المخزون للكمية اللي لسا موجودة، والباقي (المنباع) على تكلفة المبيعات.
   */
  private repriceInvoice(old: Invoice, d: InvoiceDraft): Invoice {
    const clone = structuredClone(this.state);
    for (const m of invoiceMoves(clone, old)) {
      const lvl = clone.stock[m.itemId];
      if (!lvl) continue;
      lvl.qty[m.warehouseId] = (lvl.qty[m.warehouseId] ?? 0) - m.qty;
      lvl.totalQty -= m.qty;
      lvl.value -= m.value;
      for (const s of m.serials ?? []) delete lvl.serials?.[s];
      for (const b of m.batches ?? []) {
        const k = `${m.warehouseId}|${b.batch}`;
        if (lvl.batches?.[k]) lvl.batches[k]!.qty -= b.qty;
      }
    }
    const { invoice, entry } = buildInvoice(
      { state: clone, baseCode: this.base.code, resolveRate: (c, dt) => this.rateFor(c, dt), buildEntry: (e) => this.buildEntry(e), partyBalance: (id) => this.partyBaseBalance(id) },
      { ...d, createdBy: d.createdBy ?? this.actor },
      { number: old.number, replaces: old.id, reprice: true },
    );
    // الشراء القديم كان مغطّي بضاعة انباعت قبل (رصيد سالب): التغطية بتضل متل ما هي على الفاتورة الجديدة،
    // وإلا القيد العكسي بيرجّعها لحساب المخزون وقيمة البضاعة ما بتتغيّر (الحساب بيختلف عن المخزون)
    const oldItems = old.lines.filter((l) => l.itemId);
    const newItems = invoice.lines.filter((l) => l.itemId);
    let keptShortfall = 0;
    oldItems.forEach((l, i) => {
      const n = newItems[i];
      if (!l.shortfall || !n) return;
      n.shortfall = l.shortfall;
      keptShortfall += l.shortfall;
    });
    if (keptShortfall) {
      const extra = this.buildEntry({
        date: invoice.date,
        memo: entry.memo,
        lines: [
          { accountId: SYSTEM_ACCOUNTS.cogs, ...(keptShortfall > 0 ? { debit: keptShortfall } : { credit: -keptShortfall }) },
          { accountId: SYSTEM_ACCOUNTS.inventory, ...(keptShortfall > 0 ? { credit: keptShortfall } : { debit: -keptShortfall }) },
        ],
      });
      entry.lines.push(...extra.lines);
    }
    const voidEntry = this.reversal(this.state.entries.find((e) => e.id === old.entryId)!, old.date);
    const costs = new Map<string, { old: number; next: number; qty: number }>();
    for (const l of old.lines) if (l.itemId) { const c = costs.get(l.itemId) ?? { old: 0, next: 0, qty: 0 }; c.old += l.cost ?? 0; c.qty += l.qty * (l.factor ?? 1); costs.set(l.itemId, c); }
    for (const l of invoice.lines) if (l.itemId) { const c = costs.get(l.itemId) ?? { old: 0, next: 0, qty: 0 }; c.next += l.cost ?? 0; costs.set(l.itemId, c); }
    const adjust: { itemId: string; warehouseId: string; value: number }[] = [];
    let sold = 0;
    for (const [itemId, c] of costs) {
      const delta = c.next - c.old;
      if (!delta) continue;
      const now = Math.max(0, this.state.stock[itemId]?.totalQty ?? 0);
      const inStock = c.qty > 0 && now < c.qty ? Math.round((delta * now) / c.qty) : delta;
      if (inStock) adjust.push({ itemId, warehouseId: old.warehouseId, value: inStock });
      sold += delta - inStock;
    }
    const n = this.state.entries.length;
    voidEntry.number = n + 1;
    entry.number = n + 2;
    const cogsEntry = sold
      ? {
          ...this.buildEntry({
            date: invoice.date,
            memo: `فرق سعر الشراء على البضاعة المباعة — فاتورة شراء رقم ${old.number}`,
            lines: [
              { accountId: SYSTEM_ACCOUNTS.cogs, ...(sold > 0 ? { debit: sold } : { credit: -sold }) },
              { accountId: SYSTEM_ACCOUNTS.inventory, ...(sold > 0 ? { credit: sold } : { debit: -sold }) },
            ],
            source: { type: 'reprice', id: invoice.id },
          }),
          number: n + 3,
        }
      : undefined;
    // قيود «تصحيح التكلفة» القديمة على هالفاتورة بتنعكس معها (الأرقام المصحّحة صارت بأسطرها)
    this.voidCostFixes(old.id, old.date);
    const m = this.state.entries.length;
    if (m !== n) {
      voidEntry.number = m + 1;
      entry.number = m + 2;
      if (cogsEntry) cogsEntry.number = m + 3;
    }
    this.emit({ type: 'invoice.repriced', invoiceId: old.id, voidEntry, invoice, entry, adjust, ...(cogsEntry ? { cogsEntry } : {}) });
    this.afterStockChange(stockItemsOf(this.state, old.lines));
    return invoice;
  }

  /** إلغاء الفاتورة: قيد عكسي وإرجاع حركة المخزون كما كانت. */
  voidInvoice(invoiceId: string, date: string, opts: { deleted?: boolean } = {}): void {
    const invoice = this.state.invoices.find((i) => i.id === invoiceId) ?? fail('الفاتورة غير موجودة');
    const original = this.state.entries.find((e) => e.id === invoice.entryId)!;
    this.emit({ type: 'invoice.voided', invoiceId, entry: this.reversal(original, date), ...(opts.deleted ? { deleted: true } : {}) });
    this.voidCostFixes(invoiceId, date);
    // عمولة المسوّق عن هالفاتورة بتنلغى معها
    for (const c of this.state.entries.filter((e) => e.source?.type === 'commission' && e.source.id === invoiceId && !this.state.voided[e.id] && !e.voidOf))
      this.emit({ type: 'entry.posted', entry: this.reversal(c, date) });
    // إعادة فتح المستند المرتبط إن وُجد لتعديله وفوترته من جديد
    const src = invoice.source;
    if (src?.type === 'repair') {
      const r = this.state.repairs[src.id];
      if (r?.invoiceId === invoice.id) this.emit({ type: 'repair.saved', repair: { ...withoutInvoice(r), status: 'done' } });
    } else if (src?.type === 'appointment') {
      const a = this.state.appointments[src.id];
      if (a?.invoiceId === invoice.id) this.emit({ type: 'appointment.saved', appointment: { ...withoutInvoice(a), status: 'arrived' } });
    } else if (src?.type === 'quote') {
      const q = this.state.quotes[src.id];
      if (q?.invoiceId === invoice.id) this.emit({ type: 'quote.saved', quote: { ...withoutInvoice(q), status: 'accepted' } });
    } else if (src?.type === 'tailor') {
      const o = this.state.tailorOrders[src.id];
      if (o?.invoiceId === invoice.id) this.emit({ type: 'tailor.saved', order: { ...withoutInvoice(o), status: 'ready' } });
    } else if (src?.type === 'booking') {
      const b = this.state.bookings?.[src.id];
      if (b?.invoiceId === invoice.id) {
        const { invoiceId: _i, ...rest } = b;
        this.emit({ type: 'booking.saved', booking: { ...rest, status: 'done' } });
      }
    } else if (src?.type === 'solar') {
      const p = this.state.solarProjects?.[src.id];
      if (p?.invoiceId === invoice.id) {
        const { invoiceId: _i, ...rest } = p;
        this.emit({ type: 'solar.saved', project: { ...rest, status: 'installed' } });
      }
    } else if (src?.type === 'printjob') {
      const j = this.state.printJobs?.[src.id];
      if (j?.invoiceId === invoice.id) {
        const { invoiceId: _i, ...rest } = j;
        this.emit({ type: 'printjob.saved', job: { ...rest, status: 'delivered' } });
      }
    } else if (src?.type === 'sitejob') {
      const j = this.state.siteJobs[src.id];
      if (j?.invoiceId === invoice.id) this.emit({ type: 'sitejob.saved', job: { ...withoutInvoice(j), status: 'done' } });
    } else if (src?.type === 'shipment') {
      const s = this.state.shipments?.[src.id];
      if (s?.invoiceId === invoice.id) this.emit({ type: 'shipment.saved', shipment: { ...withoutInvoice(s), status: 'delivered' } });
    } else if (src?.type === 'stoneblock') {
      // إلغاء فاتورة شراء الكتلة (قبل قصّها) بيلغي الكتلة
      const b = this.state.stoneBlocks?.[src.id];
      if (b && !b.closed) this.emit({ type: 'stoneblock.saved', block: { ...b, closed: true, notes: [b.notes, 'انلغت فاتورة شرائها'].filter(Boolean).join(' — ') } });
    } else if (src?.type === 'workorder') {
      // إلغاء فاتورة دفعة التسليم بيرجّع القطع جاهزة للتسليم
      const o = this.state.workOrders[src.id];
      if (o) this.emit({ type: 'workorder.saved', order: { ...o, status: o.status === 'done' ? 'open' : o.status, deliveries: o.deliveries.filter((d) => d.invoiceId !== invoice.id) } });
    }
    this.afterStockChange(stockItemsOf(this.state, invoice.lines));
  }

  /** سند قبض (من زبون مثلاً) أو سند دفع (لمورد أو مصروف). */
  /**
   * «يومية الصندوق»: كذا قبض ودفع مع بعض. بتنجرّب كلها على نسخة أول، فإذا سطر غلط ما بينسجّل ولا واحد.
   * كل سطر بيصير سند عادي (بيطلع بالسندات وبكشف حساب صاحبه).
   */
  postVouchers(list: VoucherDraft[]): JournalEntry[] {
    if (!Array.isArray(list) || !list.length) fail('ما في ولا سطر');
    if (list.length > 500) fail('السطور كتير، قسّمها على أكتر من يومية');
    const trial = new Ledger(() => {}, structuredClone(this.state));
    trial.actor = this.actor;
    trial.autoRecost = false;
    list.forEach((v, i) => {
      try {
        trial.postVoucher(v);
      } catch (e) {
        fail(`السطر ${i + 1}: ${(e as Error).message}`);
      }
    });
    return list.map((v) => this.postVoucher(v));
  }

  // ───────── التعديل: إلغاء القديم بتاريخه + تسجيل الجديد (بنفس الرقم)، بعد ما ينجرّب على نسخة ─────────

  private editable(entryId: string, types: string[]): JournalEntry {
    const e = this.state.entries.find((x) => x.id === entryId) ?? fail('القيد غير موجود');
    if (e.voidOf) fail('هاد قيد إلغاء، ما بيتعدّل');
    if (this.state.voided[e.id]) fail('هالحركة ملغاة، ما بتتعدّل');
    if (!e.source || !types.includes(e.source.type)) fail('هالحركة ما بتتعدّل من هون');
    return e;
  }
  private trialCopy(): Ledger {
    const t = new Ledger(() => {}, structuredClone(this.state));
    t.actor = this.actor;
    t.autoRecost = false;
    return t;
  }

  /** تعديل سند قبض أو دفع (أو تسديد دين أو سطر من يومية الصندوق): بيضل نفس رقم السند. */
  editVoucher(entryId: string, v: VoucherDraft): JournalEntry {
    const e = this.editable(entryId, ['receipt', 'payment']);
    const num = Number(/رقم (\d+):/.exec(e.memo)?.[1]) || undefined;
    // سند مصروف ثابت: بيضل مربوط بشهره بعد التعديل
    const tag = e.source!.id.includes(':') ? e.source!.id.slice(0, e.source!.id.lastIndexOf(':')) : undefined;
    const next: VoucherDraft = { ...v, ...(num && v.kind === e.source!.type ? { number: num } : {}), ...(tag && !v.tag ? { tag } : {}), ...(e.appliesTo && !v.appliesTo && !v.applies && v.partyId ? { appliesTo: e.appliesTo } : {}), ...(e.applies && !v.applies && !v.appliesTo && v.partyId ? { applies: e.applies } : {}) };
    const trial = this.trialCopy();
    trial.voidEntry(e.id, e.date);
    trial.postVoucher(next);
    this.voidEntry(e.id, e.date);
    return this.postVoucher(next);
  }

  /** تحويل دين من شخص لشخص (زبون دفع لزبون تاني أو لمندوب عن حسابنا). */
  transferDebt(d: DebtTransferDraft): JournalEntry {
    if (!(d.amount > 0) || !Number.isSafeInteger(d.amount)) fail('المبلغ يجب أن يكون أكبر من صفر');
    const from = this.state.parties[d.fromId] ?? fail('اختار اللي دفع');
    const to = this.state.parties[d.toId] ?? fail('اختار اللي قبض');
    if (from.id === to.id) fail('اختار شخصين مختلفين');
    const currency = d.currency ?? this.base.code;
    const fx = { currency, ...(d.rate ? { rate: d.rate } : {}) };
    const acc = (p: Party) => (p.kind === 'supplier' ? SYSTEM_ACCOUNTS.suppliers : SYSTEM_ACCOUNTS.customers);
    const note = d.memo?.trim() ? `: ${d.memo.trim()}` : '';
    return this.postEntry({
      date: d.date,
      memo: `تحويل دين من ${from.name} إلى ${to.name}${note}`,
      lines: [
        { accountId: acc(to), debit: d.amount, ...fx, partyId: to.id, memo: `تحويل دين: قبض من ${from.name} عن حسابنا${note}` },
        { accountId: acc(from), credit: d.amount, ...fx, partyId: from.id, memo: `تحويل دين: دفع لـ ${to.name} عن حسابه${note}` },
      ],
      source: { type: 'debtmove', id: newId() },
      ...(d.createdBy ? { createdBy: d.createdBy } : {}),
    });
  }

  editDebtTransfer(entryId: string, d: DebtTransferDraft): JournalEntry {
    const e = this.editable(entryId, ['debtmove']);
    const trial = this.trialCopy();
    trial.voidEntry(e.id, e.date);
    trial.transferDebt(d);
    this.voidEntry(e.id, e.date);
    return this.transferDebt(d);
  }

  /** تعديل دين مسجّل مباشرة (دين قديم، سلفة، بضاعة بدون فاتورة). */
  editDebt(entryId: string, d: DebtDraft): JournalEntry {
    const e = this.editable(entryId, ['debt']);
    const trial = this.trialCopy();
    trial.voidEntry(e.id, e.date);
    trial.postDebt(d);
    this.voidEntry(e.id, e.date);
    return this.postDebt(d);
  }

  /**
   * تعديل رصيد افتتاحي لزبون/مورد واحد من «الأرصدة الافتتاحية» (قيد واحد فيه كل الناس):
   * إلغاء القيد بتاريخه وقيد جديد بنفس الأسطر، بس سطر هالشخص بالمبلغ الجديد (موجب = لنا عليه، 0 = بلا رصيد).
   */
  editOpeningParty(entryId: string, partyId: string, amount: number, currency?: string): JournalEntry | null {
    const e = this.editable(entryId, ['opening']);
    const party = this.state.parties[partyId] ?? fail('الطرف غير موجود');
    if (!Number.isInteger(amount)) fail('مبلغ غير صالح');
    const base = this.state.info!.baseCurrency;
    const old = e.lines.find((l) => l.partyId === partyId);
    const cur = currency ?? old?.currency ?? base;
    const keep = (l: JournalEntry['lines'][number]): LineDraft => ({
      accountId: l.accountId,
      ...(l.partyId ? { partyId: l.partyId } : {}),
      ...(l.debit ? { debit: l.debit } : {}),
      ...(l.credit ? { credit: l.credit } : {}),
      currency: l.currency,
      rate: l.rate,
      ...(l.memo ? { memo: l.memo } : {}),
      ...(l.costCenter ? { costCenter: l.costCenter } : {}),
    });
    const lines = e.lines.filter((l) => l.partyId !== partyId && l.accountId !== SYSTEM_ACCOUNTS.openingBalances).map(keep);
    if (amount) {
      lines.push({
        accountId: party.kind === 'supplier' ? SYSTEM_ACCOUNTS.suppliers : SYSTEM_ACCOUNTS.customers,
        partyId,
        ...(amount > 0 ? { debit: amount } : { credit: -amount }),
        currency: cur,
        ...(old && old.currency === cur ? { rate: old.rate } : {}),
      });
    }
    const post = (l: Ledger): JournalEntry | null => {
      l.voidEntry(e.id, e.date);
      if (!lines.length) return null;
      const draft = l.buildEntry({ date: e.date, memo: e.memo, lines: [...lines] });
      const diff = draft.lines.reduce((sum, x) => sum + x.baseDebit - x.baseCredit, 0);
      const all = diff ? [...lines, { accountId: SYSTEM_ACCOUNTS.openingBalances, ...(diff > 0 ? { credit: diff } : { debit: -diff }) }] : lines;
      return l.postEntry({ date: e.date, memo: e.memo, lines: all, source: { type: 'opening', id: newId() } });
    };
    post(this.trialCopy());
    return post(this);
  }

  /** تعديل قيد يدوي. */
  editEntry(entryId: string, draft: EntryDraft): JournalEntry {
    const e = this.editable(entryId, ['manual']);
    const next: EntryDraft = { ...draft, source: { type: 'manual', id: newId() } };
    const trial = this.trialCopy();
    trial.voidEntry(e.id, e.date);
    trial.postEntry(next);
    this.voidEntry(e.id, e.date);
    return this.postEntry(next);
  }

  /** تعديل عملية مخزون (رصيد افتتاحي، تالف، استهلاك): إلغاء بتاريخها + عملية جديدة. */
  editAdjustment(adjustmentId: string, d: AdjustDraft): StockAdjustment {
    const a = this.state.adjustments.find((x) => x.id === adjustmentId) ?? fail('العملية غير موجودة');
    if (a.kind === 'count' || a.kind === 'revalue') fail('الجرد وتعديل سعر الشراء ما بيتعدّلوا: ألغِهن واعمل جديد');
    if (d.kind !== a.kind) fail('ما بيصير تغيّر نوع العملية');
    // الرصيد بيتفحص على الفرق بس (القديم − الجديد لكل مادة): مادة انباعت منها وما تغيّرت كميتها ما بتمنع تعديل باقي الأسطر
    // (كان الإلغاء الكامل يرفض «فات منها 1 وهلق موجود 0» حتى لو الزبون عم يعدّل سعر سطر تاني)
    if (!this.state.info?.allowNegativeStock) {
      const net: Record<string, number> = {};
      for (const l of a.lines) if (l.qty > 0) net[`${a.warehouseId}|${l.itemId}`] = (net[`${a.warehouseId}|${l.itemId}`] ?? 0) + l.qty;
      const wh = d.warehouseId ?? a.warehouseId;
      for (const l of d.lines) if (l.qty > 0) net[`${wh}|${l.itemId}`] = (net[`${wh}|${l.itemId}`] ?? 0) - l.qty;
      for (const [k, out] of Object.entries(net)) {
        const [w, itemId] = k.split('|') as [string, string];
        const have = this.state.stock[itemId]?.qty[w] ?? 0;
        if (out > have + 1e-9) fail(`ما بيصير تنقّص «${this.state.items[itemId]?.name}» ${out}: الموجود منها هلق ${have} بس (انباع منها). خلّي كميتها ${Math.max(0, Math.round((out - have) * 1000) / 1000)} على الأقل`);
      }
    }
    const trial = this.trialCopy();
    trial.voidAdjustmentInner(a.id, a.date, false);
    trial.adjustStock(d);
    this.recostPaused++;
    let res: StockAdjustment;
    try {
      this.voidAdjustmentInner(a.id, a.date, false);
      res = this.adjustStock(d);
    } finally {
      this.recostPaused--;
    }
    this.afterStockChange([...a.lines.map((l) => l.itemId), ...d.lines.map((l) => l.itemId)]);
    return res;
  }

  postVoucher(v: VoucherDraft): JournalEntry {
    if (v.accountId === 'topup') v = { ...v, accountId: this.topupAccount() };
    if (!(v.amount > 0) || !Number.isSafeInteger(v.amount)) fail('المبلغ يجب أن يكون أكبر من صفر');
    const party = v.partyId ? (this.state.parties[v.partyId] ?? fail('الطرف غير موجود')) : null;
    const counter =
      v.accountId ??
      (party
        ? party.kind === 'supplier' || (party.kind === 'both' && v.kind === 'payment')
          ? SYSTEM_ACCOUNTS.suppliers
          : SYSTEM_ACCOUNTS.customers
        : fail('اختر الحساب المقابل أو العميل/المورد'));
    const currency = v.currency ?? this.base.code;
    const cash = v.cashAccountId ?? cashAccountFor(this.state, currency);
    const fx = { currency, ...(v.rate ? { rate: v.rate } : {}) };
    const inflow = v.kind === 'receipt';
    const number = v.number ?? this.state.entries.filter((e) => e.source?.type === v.kind && !e.voidOf).length + 1;
    return this.postEntry({
      date: v.date,
      memo: `${inflow ? 'سند قبض' : 'سند دفع'} رقم ${number}: ${v.memo}`,
      lines: [
        { accountId: cash, ...(inflow ? { debit: v.amount } : { credit: v.amount }), ...fx },
        {
          accountId: counter,
          ...(inflow ? { credit: v.amount } : { debit: v.amount }),
          ...fx,
          ...(party ? { partyId: party.id } : {}),
        },
      ],
      source: { type: v.kind, id: v.tag ? `${v.tag}:${newId()}` : newId() },
      // «قبض دفعة» من جوّا فاتورة: الدفعة بتسدّ هالفاتورة أول (كانت تروح عالأقدم والفاتورة تضل متل ما هي)
      ...(v.appliesTo && party && this.state.entries.some((e) => e.id === v.appliesTo && e.lines.some((l) => l.partyId === party.id)) ? { appliesTo: v.appliesTo } : {}),
      ...(this.validApplies(v, party)),
      ...(v.createdBy ? { createdBy: v.createdBy } : {}),
    });
  }

  /** توزيع السند على فواتير الطرف: بس فواتيرو، ومجموع المبالغ ما بيزيد عن مبلغ السند. */
  private validApplies(v: VoucherDraft, party: { id: string } | null | undefined): { applies?: { entryId: string; amount: number }[] } {
    if (!v.applies?.length || !party) return {};
    const seen = new Set<string>();
    let sum = 0;
    const out: { entryId: string; amount: number }[] = [];
    for (const a of v.applies) {
      if (!Number.isInteger(a.amount) || a.amount <= 0 || seen.has(a.entryId)) continue;
      if (!this.state.entries.some((e) => e.id === a.entryId && e.lines.some((l) => l.partyId === party.id))) continue;
      seen.add(a.entryId);
      sum += a.amount;
      out.push({ entryId: a.entryId, amount: a.amount });
    }
    if (sum > v.amount) throw new Error('مجموع المبالغ الموزّعة على الفواتير أكبر من مبلغ السند');
    return out.length ? { applies: out } : {};
  }

  // ───────────── الديون ─────────────

  /** يسجّل دين بدون فاتورة على حساب الزبون/المورد. */
  postDebt(d: DebtDraft): JournalEntry {
    if (!(d.amount > 0) || !Number.isSafeInteger(d.amount)) fail('المبلغ يجب أن يكون أكبر من صفر');
    const party = this.state.parties[d.partyId] ?? fail('الشخص غير موجود');
    if (!['old', 'cash', 'goods'].includes(d.reason)) fail('سبب الدين غير معروف');
    const currency = d.currency ?? this.base.code;
    const fx = { currency, ...(d.rate ? { rate: d.rate } : {}) };
    const owed = d.direction === 'owed';
    const cash = d.cashAccountId ?? cashAccountFor(this.state, currency);
    const counter =
      d.reason === 'old' ? SYSTEM_ACCOUNTS.openingBalances : d.reason === 'cash' ? cash : owed ? SYSTEM_ACCOUNTS.serviceRevenue : SYSTEM_ACCOUNTS.miscExpenses;
    const partyAccount = owed ? SYSTEM_ACCOUNTS.customers : SYSTEM_ACCOUNTS.suppliers;
    const why = d.reason === 'old' ? 'دين سابق' : d.reason === 'cash' ? (owed ? 'سلفة نقدية' : 'قرض نقدي') : 'بضاعة أو خدمة دون فاتورة';
    return this.postEntry({
      date: d.date,
      memo: `${owed ? 'دين لنا على' : 'دين علينا لـ'} ${party.name} — ${why}${d.memo?.trim() ? `: ${d.memo.trim()}` : ''}`,
      lines: [
        { accountId: partyAccount, ...(owed ? { debit: d.amount } : { credit: d.amount }), ...fx, partyId: party.id },
        { accountId: counter, ...(owed ? { credit: d.amount } : { debit: d.amount }), ...fx },
      ],
      source: { type: 'debt', id: newId() },
      ...(d.createdBy ? { createdBy: d.createdBy } : {}),
    });
  }

  /** قبضت من حدا (in) أو دفعت لحدا (out). بيسكّر الدين من الحساب اللي عليه الرصيد. */
  settleDebt(d: DebtPaymentDraft): JournalEntry {
    if (d.payCurrency && d.payCurrency !== (d.currency ?? this.base.code)) return this.settleDebtFx(d);
    const party = this.state.parties[d.partyId] ?? fail('الشخص غير موجود');
    const balance = (acc: string) =>
      this.state.entries.reduce((s, e) => s + e.lines.reduce((x, l) => x + (l.partyId === party.id && l.accountId === acc ? l.baseDebit - l.baseCredit : 0), 0), 0);
    // القبض بيسكّر دين الزبون أولاً؛ الدفع بيسكّر دين المورد أولاً
    const accountId =
      d.direction === 'in'
        ? balance(SYSTEM_ACCOUNTS.customers) > 0 || balance(SYSTEM_ACCOUNTS.suppliers) >= 0
          ? SYSTEM_ACCOUNTS.customers
          : SYSTEM_ACCOUNTS.suppliers
        : balance(SYSTEM_ACCOUNTS.suppliers) < 0 || balance(SYSTEM_ACCOUNTS.customers) <= 0
          ? SYSTEM_ACCOUNTS.suppliers
          : SYSTEM_ACCOUNTS.customers;
    return this.postVoucher({
      kind: d.direction === 'in' ? 'receipt' : 'payment',
      date: d.date,
      amount: d.amount,
      partyId: party.id,
      accountId,
      memo: `${d.direction === 'in' ? 'تسديد من' : 'تسديد لـ'} ${party.name}${d.memo?.trim() ? ` — ${d.memo.trim()}` : ''}`,
      ...(d.currency ? { currency: d.currency } : {}),
      ...(d.rate ? { rate: d.rate } : {}),
      ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}),
      ...(d.createdBy ? { createdBy: d.createdBy } : {}),
      ...(d.applies?.length ? { applies: d.applies } : d.appliesTo ? { appliesTo: d.appliesTo } : {}),
    });
  }

  // ───────────── المخزون ─────────────

  /** الأرصدة الافتتاحية: حسابات + ديون العملاء والموردين + بضاعة أول المدة. */
  postOpeningBalances(d: OpeningDraft): { entry?: JournalEntry; adjustment?: StockAdjustment } {
    const lines: LineDraft[] = [];
    for (const a of d.accounts ?? []) {
      if (a.accountId === SYSTEM_ACCOUNTS.openingBalances) continue;
      lines.push({
        accountId: a.accountId,
        ...(a.debit ? { debit: a.debit } : {}),
        ...(a.credit ? { credit: a.credit } : {}),
        ...(a.currency ? { currency: a.currency } : {}),
        ...(a.rate ? { rate: a.rate } : {}),
      });
    }
    for (const p of d.parties ?? []) {
      if (!p.amount) continue;
      const party = this.state.parties[p.partyId] ?? fail('الطرف غير موجود');
      const accountId = party.kind === 'supplier' ? SYSTEM_ACCOUNTS.suppliers : SYSTEM_ACCOUNTS.customers;
      lines.push({
        accountId,
        partyId: party.id,
        ...(p.amount > 0 ? { debit: p.amount } : { credit: -p.amount }),
        ...(p.currency ? { currency: p.currency } : {}),
        ...(p.rate ? { rate: p.rate } : {}),
      });
    }
    let entry: JournalEntry | undefined;
    if (lines.length) {
      // الطرف المقابل: حساب الأرصدة الافتتاحية بالعملة الأساسية بقيمة الفرق
      const draft = this.buildEntry({ date: d.date, memo: 'أرصدة افتتاحية', lines });
      const diff = draft.lines.reduce((s, l) => s + l.baseDebit - l.baseCredit, 0);
      if (diff !== 0) lines.push({ accountId: SYSTEM_ACCOUNTS.openingBalances, ...(diff > 0 ? { credit: diff } : { debit: -diff }) });
      entry = this.postEntry({ date: d.date, memo: 'أرصدة افتتاحية', lines, source: { type: 'opening', id: newId() } });
    }
    let adjustment: StockAdjustment | undefined;
    if (d.stock?.length) {
      adjustment = this.adjustStock({
        kind: 'opening',
        date: d.date,
        lines: d.stock,
        memo: d.memo?.trim() || 'بضاعة أول المدة',
        ...(d.warehouseId ? { warehouseId: d.warehouseId } : {}),
      });
    }
    return { ...(entry ? { entry } : {}), ...(adjustment ? { adjustment } : {}) };
  }

  adjustStock(d: AdjustDraft): StockAdjustment {
    const { adjustment, entry } = buildAdjustment(this.ops(), d);
    this.emit({ type: 'stock.adjusted', adjustment, ...(entry ? { entry } : {}) });
    this.afterStockChange(adjustment.lines.map((l) => l.itemId));
    return adjustment;
  }

  /** تعديل سعر الشراء من بطاقة المادة (وتكلفة الرصيد الموجود إذا بدك). */
  revalueItem(d: RevalueDraft): StockAdjustment {
    const { adjustment: built, entry } = buildRevalue(this.ops(), d);
    const adjustment = entry ? built : { ...built, seq: this.state.entries.length + 0.5 };
    this.emit({ type: 'stock.adjusted', adjustment, ...(entry ? { entry } : {}) });
    this.afterStockChange([d.itemId]);
    return adjustment;
  }
  countStock(d: CountDraft): StockAdjustment {
    const { adjustment, entry } = buildCount(this.ops(), d);
    this.emit({ type: 'stock.adjusted', adjustment, ...(entry ? { entry } : {}) });
    this.afterStockChange(adjustment.lines.map((l) => l.itemId));
    return adjustment;
  }

  /**
   * إلغاء عملية جرد أو إضافة كمية أو تالف انعملت بالغلط (متل إضافة بسعر شراء غلط): نفس الكميات والقيمة بالعكس،
   * وقيدها بينلغى، فالربح والمخزون بيرجعوا متل قبلها. ما بتنلغى إذا البضاعة اللي فاتت فيها انباعت.
   */
  voidAdjustment(adjustmentId: string, date: string): StockAdjustment {
    return this.voidAdjustmentInner(adjustmentId, date, true);
  }

  /** داخلي: `checkStock` = false بالتعديل (الفحص هناك على الفرق بين القديم والجديد) */
  private voidAdjustmentInner(adjustmentId: string, date: string, checkStock: boolean): StockAdjustment {
    const a = this.state.adjustments.find((x) => x.id === adjustmentId) ?? fail('العملية غير موجودة');
    if (a.voidOf) fail('هي عملية إلغاء، ما بتنلغى');
    if (this.state.adjustments.some((x) => x.voidOf === a.id)) fail('العملية ملغاة مسبقاً');
    if (a.lines.some((l) => l.serials?.length)) fail('عمليات الأرقام التسلسلية ما بتنلغى؛ اعمل جرد جديد');
    const need: Record<string, number> = {};
    for (const l of a.lines) if (l.qty > 0) need[l.itemId] = (need[l.itemId] ?? 0) + l.qty;
    if (checkStock && !this.state.info?.allowNegativeStock)
      for (const [itemId, qty] of Object.entries(need)) {
        const have = this.state.stock[itemId]?.qty[a.warehouseId] ?? 0;
        if (qty > have + 1e-9) fail(`ما بتنلغى: «${this.state.items[itemId]?.name}» فات منها ${qty} وهلق موجود ${have} بس (انباع منها). ألغِ الجرد اللي بعدها أو اعمل جرد جديد`);
      }
    const orig = a.entryId ? this.state.entries.find((e) => e.id === a.entryId) : undefined;
    const entry = orig && !this.state.voided[orig.id] ? this.reversal(orig, date) : undefined;
    const adjustment: StockAdjustment = {
      id: newId(),
      number: (this.state.counters['adjustment'] ?? 0) + 1,
      kind: a.kind,
      date,
      warehouseId: a.warehouseId,
      lines: a.lines.map((l) => ({ ...l, qty: -l.qty, cost: -l.cost, ...(l.shortfall ? { shortfall: -l.shortfall } : {}) })),
      memo: `إلغاء ${a.memo}`,
      ...(entry ? { entryId: entry.id } : {}),
      createdBy: this.actor,
      createdAt: new Date().toISOString(),
      voidOf: a.id,
    };
    this.emit({ type: 'stock.adjusted', adjustment, ...(entry ? { entry } : {}) });
    this.voidCostFixes(a.id, date);
    this.afterStockChange(a.lines.map((l) => l.itemId));
    return adjustment;
  }

  /** استرجاع بيانات محل كاملة بشركة جديدة فاضية (آخر نسخة من الاتصال عن بعد). */
  importCompany(state: CompanyState): void {
    this.emit({ type: 'company.imported', state });
  }

  /** قيود «تصحيح التكلفة» لمستند انلغى بتنلغى معه. */
  private voidCostFixes(docId: string, date: string): void {
    for (const e of this.state.entries.filter((x) => x.source?.type === 'recost' && x.source.id === docId && !this.state.voided[x.id] && !x.voidOf))
      this.emit({ type: 'entry.posted', entry: this.reversal(e, date) });
  }

  /**
   * تصحيح التكاليف التلقائي (recost.ts): بيعيد حساب تكلفة المبيعات والتالف من أول حركة،
   * وبيصحّح أي فرق بقيد بتاريخ المستند. بيرجّع عدد المستندات اللي اتصحّحت (صفر إذا كل شي مزبوط).
   */
  /**
   * تسوية لمرة وحدة: نسخ قديمة (تعديل فاتورة شراء كانت مغطّية بيع بالسالب، أو تكلفة سالبة) كانت تخلّي
   * رصيد حساب المخزون غير قيمة البضاعة الفعلية. منسجّل الفرق على تكلفة المبيعات بقيد واضح، وبعدها بيضلوا متطابقين.
   */
  repairInventoryGap(today: string): number {
    const inv = SYSTEM_ACCOUNTS.inventory;
    let account = 0;
    for (const e of this.state.entries) for (const l of e.lines) if (l.accountId === inv) account += l.baseDebit - l.baseCredit;
    const value = Object.values(this.state.stock).reduce((s, x) => s + x.value, 0);
    const gap = account - value;
    if (!gap) return 0;
    const locked = this.state.info?.lockedUntil ?? '';
    if (today <= locked) return 0;
    this.postEntry({
      date: today,
      memo: 'تسوية تلقائية: فرق بين حساب المخزون وقيمة البضاعة (من نسخة قديمة)',
      lines: [
        { accountId: SYSTEM_ACCOUNTS.cogs, ...(gap > 0 ? { debit: gap } : { credit: -gap }) },
        { accountId: inv, ...(gap > 0 ? { credit: gap } : { debit: -gap }) },
      ],
      source: { type: 'recost', id: 'inventory-gap' },
    });
    return gap;
  }

  recalculateCosts(only?: Set<string>): number {
    if (only && !only.size) return 0;
    const plan = costPlan(this.state, only);
    if (!plan.lines.length && !plan.docs.length) return 0;
    const entries = plan.docs.map((d, k) => ({
      ...this.buildEntry({
        date: d.date,
        memo: d.memo,
        lines: [
          { accountId: d.account, ...(d.diff > 0 ? { debit: d.diff } : { credit: -d.diff }) },
          { accountId: SYSTEM_ACCOUNTS.inventory, ...(d.diff > 0 ? { credit: d.diff } : { debit: -d.diff }) },
        ],
        source: { type: 'recost', id: d.id },
      }),
      number: this.state.entries.length + 1 + k,
    }));
    this.emit({ type: 'costs.corrected', lines: plan.lines, entries, stock: plan.stock });
    // عمولة المسوّق (من الربح) بتلحق التكلفة المصحّحة، وإلا بتضل محسوبة على تكلفة غلط (أو صفر)
    this.syncCommissions(new Set(plan.lines.filter((l) => l.doc === 'invoice').map((l) => l.id)));
    return new Set(plan.docs.map((d) => d.id)).size;
  }

  transferStock(d: TransferDraft): StockTransfer {
    const transfer = buildTransfer(this.ops(), d);
    this.emit({ type: 'stock.transferred', transfer });
    return transfer;
  }

  /** شحنة من مستودع (خارج القطر) لمستودع تاني: إذا لسا بالطريق بتروح على «بضاعة بالطريق» لحد ما توصل */
  shipStock(d: TransferDraft & { arrived?: boolean }): StockTransfer {
    if (d.arrived) return this.transferStock({ ...d, dest: undefined });
    if (!this.state.warehouses[d.to]) fail('اختار المستودع اللي رايحة عليه');
    if (!this.state.warehouses[TRANSIT_WAREHOUSE]) this.saveWarehouse({ id: TRANSIT_WAREHOUSE, name: 'بضاعة بالطريق', transit: true });
    const from = this.state.warehouses[d.from];
    return this.transferStock({ ...d, to: TRANSIT_WAREHOUSE, dest: d.to, memo: d.memo?.trim() || `شحنة من ${from?.name ?? ''} لـ ${this.state.warehouses[d.to]!.name}` });
  }

  /** الشحنة وصلت: البضاعة بتنتقل من «بضاعة بالطريق» للمستودع اللي رايحة عليه بنفس الكميات والأرقام */
  receiveShipment(transferId: string, date: string): StockTransfer {
    const t = pendingShipments(this.state).find((x) => x.id === transferId) ?? fail('الشحنة مش موجودة أو وصلت من قبل');
    if (!this.state.warehouses[t.dest!]) fail('المستودع اللي رايحة عليه انحذف');
    const lines = t.lines.flatMap((l): TransferDraft['lines'] =>
      l.batches?.length ? l.batches.map((b) => ({ itemId: l.itemId, qty: b.qty, batch: b.batch })) : [{ itemId: l.itemId, qty: l.qty, ...(l.serials?.length ? { serials: l.serials } : {}) }],
    );
    return this.transferStock({ date, from: TRANSIT_WAREHOUSE, to: t.dest!, lines, arrivalOf: t.id, memo: `وصول شحنة رقم ${t.number}` });
  }

  /** إلغاء تحويل انعمل بالغلط: البضاعة بترجع للمستودع الأصلي بنفس كمياتها ودفعاتها وأرقامها. */
  voidTransfer(transferId: string, date: string): StockTransfer {
    this.emit({ type: 'transfer.voided', transferId, date, by: this.actor });
    return this.state.transfers.find((t) => t.id === transferId)!;
  }

  postProduction(d: ProductionDraft, edit?: { number: number; replaces: string }): Production {
    const built = buildProduction(this.ops(), d);
    const extrasTotal = (built.extras ?? []).reduce((s, x) => s + x.amount, 0);
    // التكاليف الإضافية (كهربا، أجار...): مدين المخزون (دخلت بتكلفة المنتج)، دائن الحساب اللي انختار
    const entry =
      extrasTotal > 0
        ? this.buildEntry({
            date: built.date,
            memo: `تكاليف إضافية على ${d.memo?.trim() || `إنتاج رقم ${edit?.number ?? built.number}`}`,
            source: { type: 'production', id: built.id },
            lines: [
              { accountId: SYSTEM_ACCOUNTS.inventory, debit: extrasTotal },
              ...built.extras!.filter((x) => x.amount > 0).map((x) => ({ accountId: x.accountId, credit: x.amount, ...(x.memo ? { memo: x.memo } : {}) })),
            ],
          })
        : null;
    const production: Production = { ...built, ...(edit ? { number: edit.number, replaces: edit.replaces, memo: d.memo?.trim() || `إنتاج رقم ${edit.number}` } : {}), ...(entry ? { entryId: entry.id } : {}), seq: this.state.entries.length + 0.5 };
    this.emit({ type: 'production.posted', production });
    if (entry) this.emit({ type: 'entry.posted', entry });
    this.afterStockChange([...production.inputs.map((i) => i.itemId), ...production.outputs.map((o) => o.itemId)]);
    return production;
  }

  /** إلغاء عملية إنتاج: المواد الأولية بترجع للمخزون والمنتج بيطلع (لازم يكون لسا موجود). */
  voidProduction(productionId: string, date?: string): Production {
    const p = this.state.productions.find((x) => x.id === productionId) ?? fail('عملية الإنتاج غير موجودة');
    this.emit({ type: 'production.voided', productionId, date: date ?? p.date, by: this.actor });
    if (p.entryId) this.voidOwnEntry(p.entryId, date ?? p.date);
    this.afterStockChange([...p.inputs.map((i) => i.itemId), ...p.outputs.map((o) => o.itemId)]);
    return this.state.productions.find((x) => x.id === productionId)!;
  }

  /** تعديل عملية إنتاج: إلغاء القديمة + جديدة (بعد ما تنجرّب على نسخة). */
  editProduction(productionId: string, d: ProductionDraft): Production {
    const p = this.state.productions.find((x) => x.id === productionId) ?? fail('عملية الإنتاج غير موجودة');
    const trial = this.trialCopy();
    // انباع جزء من المنتج: إلغاء العملية لحالو بيطلّع أكتر من الموجود، فمنحكم على النتيجة (القديمة ملغاة + الجديدة):
    // المهم ما يصير المخزون سالب بالآخر (إلا إذا كان سالب من قبل). متل تعديل فاتورة الشراء.
    let net = false;
    try {
      trial.voidProduction(p.id);
    } catch {
      net = true;
      trial.withNegativeStock(() => trial.voidProduction(p.id));
    }
    const edit = { number: p.number, replaces: p.id };
    trial.postProduction(d, edit);
    if (net && !this.state.info?.allowNegativeStock) {
      for (const o of p.outputs) {
        const st = this.state.stock[o.itemId], ts = trial.state.stock[o.itemId];
        const item = this.state.items[o.itemId];
        const before = st?.qty[p.warehouseId] ?? 0, after = ts?.qty[p.warehouseId] ?? 0;
        if (after < Math.min(0, before) - 1e-9)
          fail(`لا يمكن: اللي انباع أو طلع من "${item?.name ?? o.itemId}" أكتر من الكمية الجديدة، فالمخزون بيصير ${roundQty(after)} ${item?.unit ?? ''}. خلّي الكمية ${roundQty(o.qty - before)} أو أكتر.`);
        if (o.batch) {
          const k = `${p.warehouseId}|${o.batch}`;
          const bb = st?.batches?.[k]?.qty ?? 0, ba = ts?.batches?.[k]?.qty ?? 0;
          if (ba < Math.min(0, bb) - 1e-9) fail(`لا يمكن: الدفعة ${o.batch} من "${item?.name ?? ''}" انباع منها أكتر من الكمية الجديدة`);
        }
      }
    }
    this.recostPaused++;
    let res: Production;
    try {
      const run = () => this.emit({ type: 'production.voided', productionId, date: p.date, by: this.actor });
      if (net) this.withNegativeStock(run);
      else run();
      if (p.entryId) this.voidOwnEntry(p.entryId, p.date);
      res = this.postProduction(d, edit);
    } finally {
      this.recostPaused--;
    }
    this.afterStockChange([...p.inputs.map((i) => i.itemId), ...res.outputs.map((o) => o.itemId), ...res.inputs.map((i) => i.itemId)]);
    return res;
  }

  // ───────────── الصيانة ─────────────

  saveVehicle(vehicle: Vehicle): void {
    this.emit({ type: 'vehicle.saved', vehicle });
  }

  /** حفظ أمر إصلاح جديد أو تعديله. الرقم يُعطى تلقائياً للأوامر الجديدة. */
  saveRepair(repair: Omit<RepairOrder, 'number'> & { number?: number }): RepairOrder {
    const existing = this.state.repairs[repair.id];
    if (existing?.status === 'invoiced') fail('أمر الإصلاح مفوتر؛ ألغِ الفاتورة أولاً لتعديله');
    if (repair.status === 'invoiced') fail('استخدم "تسليم وفوترة" لإصدار الفاتورة');
    const full: RepairOrder = { ...repair, number: existing?.number ?? (this.state.counters['repair'] ?? 0) + 1 };
    this.emit({ type: 'repair.saved', repair: full });
    return full;
  }

  /** يحوّل أمر الإصلاح إلى فاتورة مبيع (قطع + أجور يد) ويعلّمه كمفوتر. */
  invoiceRepair(
    repairId: string,
    opts: Pick<InvoiceDraft, 'date' | 'paid' | 'cashAccountId' | 'taxIds' | 'discount' | 'rate' | 'warehouseId' | 'split'>,
  ): Invoice {
    const repair = this.state.repairs[repairId] ?? fail('أمر الإصلاح غير موجود');
    if (repair.status === 'invoiced') fail('أمر الإصلاح مفوتر مسبقاً');
    if (repair.status === 'cancelled') fail('أمر الإصلاح ملغى');
    if (repair.parts.length + repair.labor.length === 0) fail('أمر الإصلاح فارغ');
    const v = this.state.vehicles[repair.vehicleId]!;
    const invoice = this.postInvoice({
      ...opts,
      kind: 'sale',
      partyId: repair.partyId,
      currency: repair.currency,
      // رأس مال القطع من برّا بيطلع من نفس الصندوق اللي بتنزل فيه المصاري
      lines: repairToInvoiceLines(this.state, repair, opts.cashAccountId ?? cashAccountFor(this.state, repair.currency)),
      notes: `أمر صيانة رقم ${repair.number} — ${v.make} ${v.model}${v.plate ? ` (${v.plate})` : ''}`,
      source: { type: 'repair', id: repair.id },
    });
    this.emit({ type: 'repair.saved', repair: { ...repair, status: 'invoiced', invoiceId: invoice.id } });
    return invoice;
  }

  // ───────────── المطعم ─────────────

  saveTable(table: DiningTable): void {
    this.emit({ type: 'table.saved', table });
  }

  saveOrder(order: Omit<Order, 'number' | 'openedAt'> & { number?: number; openedAt?: string }): Order {
    const existing = this.state.orders[order.id];
    if (order.status === 'closed') fail('استخدم إغلاق الطلب لإصدار الفاتورة');
    const full: Order = {
      ...order,
      number: existing?.number ?? (this.state.counters['order'] ?? 0) + 1,
      openedAt: existing?.openedAt ?? order.openedAt ?? new Date().toISOString(),
    };
    this.emit({ type: 'order.saved', order: full });
    return full;
  }

  /** يغلق الطلب بفاتورة مبيع (تُنقص مكوّنات الوجبات من المخزون). الخدمة والتوصيل أسطر خدمة بالفاتورة. */
  closeOrder(orderId: string, opts: CloseOrderOptions): Invoice {
    const order = this.state.orders[orderId] ?? fail('الطلب غير موجود');
    if (order.status !== 'open') fail('الطلب مغلق مسبقاً');
    if (order.lines.length === 0) fail('الطلب فارغ');
    const table = order.tableId ? this.state.tables[order.tableId] : null;
    const partyId = opts.partyId ?? order.partyId ?? null;
    // الزبون بدو يدفع بعملة تانية: منحوّل أسعار الطلب من عملة الشركة قبل الحساب
    const currency = opts.currency ?? this.base.code;
    const fx = currency === this.base.code ? null : (this.state.currencies[currency] ?? fail('عملة غير معرّفة'));
    const rate = fx ? (opts.rate ?? this.rateFor(currency, opts.date) ?? fail(`لا يوجد سعر صرف لـ ${fx.nameAr} بتاريخ ${opts.date}`)) : 1;
    const priced = fx ? convertOrder(order, (minor) => Math.round((minor / rate) * 10 ** (fx.decimals - this.base.decimals))) : order;
    const t = orderTotals(priced);
    const extra: InvoiceLineDraft[] = [];
    if (t.service > 0) extra.push({ description: `خدمة ${order.servicePercent}%`, qty: 1, price: t.service });
    if (t.delivery > 0) extra.push({ description: 'أجور توصيل', qty: 1, price: t.delivery });
    const discount = (opts.discount ?? 0) + t.discount;
    const who = [order.customerName, order.phone, order.address].filter(Boolean).join(' — ');
    const invoice = this.postInvoice({
      kind: 'sale',
      date: opts.date,
      partyId,
      ...(fx ? { currency, rate } : {}),
      lines: [...priced.lines.map((l) => ({ itemId: l.itemId, qty: l.qty, price: l.price, ...(l.note ? { note: l.note } : {}) })), ...extra],
      ...(discount ? { discount } : {}),
      ...(opts.taxIds ? { taxIds: opts.taxIds } : {}),
      ...(opts.paid !== undefined ? { paid: opts.paid } : {}),
      ...(opts.cashAccountId ? { cashAccountId: opts.cashAccountId } : {}),
      notes: `طلب رقم ${order.number}${table ? ` — ${table.name}` : ''}${who ? ` — ${who}` : ''}`,
      source: { type: 'order', id: order.id },
    });
    this.emit({ type: 'order.saved', order: { ...order, ...(partyId ? { partyId } : {}), status: 'closed', closedAt: new Date().toISOString(), invoiceId: invoice.id } });
    return invoice;
  }

  /** نقل طلب لطاولة تانية (فاضية). */
  moveOrder(orderId: string, tableId: string): Order {
    const order = this.state.orders[orderId] ?? fail('الطلب غير موجود');
    if (order.status !== 'open') fail('الطلب مغلق');
    return this.saveOrder({ ...order, tableId, type: 'dine_in' });
  }

  /** دمج طلب بطلب تاني (طاولتين صاروا وحدة). */
  mergeOrders(fromId: string, intoId: string): Order {
    const from = this.state.orders[fromId] ?? fail('الطلب غير موجود');
    const into = this.state.orders[intoId] ?? fail('الطلب غير موجود');
    if (fromId === intoId) fail('اختار طلب تاني');
    if (from.status !== 'open' || into.status !== 'open') fail('الطلب مغلق');
    this.emit({ type: 'order.saved', order: { ...from, status: 'cancelled', lines: [], notes: `دُمج بالطلب رقم ${into.number}` } });
    return this.saveOrder({ ...into, lines: [...into.lines, ...from.lines], ...(from.guests || into.guests ? { guests: (from.guests ?? 0) + (into.guests ?? 0) } : {}) });
  }

  // ───────────── المواعيد ─────────────

  saveAppointment(appointment: Appointment): void {
    if (appointment.invoiceId !== this.state.appointments[appointment.id]?.invoiceId) fail('لا يمكن تعديل فاتورة الموعد');
    this.emit({ type: 'appointment.saved', appointment });
  }

  invoiceAppointment(id: string, opts: { date: string; paid?: number; cashAccountId?: string; lines?: InvoiceLineDraft[] }): Invoice {
    const a = this.state.appointments[id] ?? fail('الموعد غير موجود');
    if (a.invoiceId) fail('الموعد مفوتر مسبقاً');
    const service = a.itemId ? this.state.items[a.itemId] : undefined;
    const lines = opts.lines ?? (service ? [{ itemId: service.id, qty: 1, price: service.price }] : fail('حدد الخدمة'));
    const invoice = this.postInvoice({
      kind: 'sale',
      date: opts.date,
      partyId: a.partyId,
      lines,
      ...(opts.paid !== undefined ? { paid: opts.paid } : {}),
      ...(opts.cashAccountId ? { cashAccountId: opts.cashAccountId } : {}),
      notes: `موعد ${a.date} ${a.time}${a.staff ? ` — ${a.staff}` : ''}`,
      source: { type: 'appointment', id: a.id },
    });
    this.emit({ type: 'appointment.saved', appointment: { ...a, status: 'done', invoiceId: invoice.id } });
    return invoice;
  }

  // ───────────── عروض الأسعار ─────────────

  /** حفظ فاتورة مسودة (جديدة أو تعديل): ما بتحرّك مخزون ولا حسابات. */
  saveDraft(d: Omit<SavedDraft, 'number' | 'createdBy' | 'createdAt' | 'updatedAt' | 'updatedBy'>): SavedDraft {
    const existing = this.state.drafts?.[d.id];
    if (existing && existing.kind !== d.kind) fail('ما بيصير تغيّر نوع المسودة');
    const now = new Date().toISOString();
    const draft: SavedDraft = {
      ...d,
      number: existing?.number ?? (this.state.counters['draft'] ?? 0) + 1,
      createdBy: existing?.createdBy ?? this.actor,
      createdAt: existing?.createdAt ?? now,
      ...(existing ? { updatedBy: this.actor } : {}),
      updatedAt: now,
    };
    this.emit({ type: 'draft.saved', draft });
    return draft;
  }

  /** حذف مسودة (أو بعد ما تنعتمد فاتورة: invoiceId). */
  deleteDraft(id: string, kind?: string, invoiceId?: string): void {
    const d = this.state.drafts?.[id] ?? fail('المسودة غير موجودة');
    if (kind && kind !== d.kind) fail('نوع المسودة غير مطابق');
    this.emit({ type: 'draft.deleted', id, ...(invoiceId ? { invoiceId } : {}) });
  }

  saveQuote(draft: QuoteDraft): Quote {
    const existing = this.state.quotes[draft.id];
    if (existing?.invoiceId) fail('العرض تحوّل إلى فاتورة؛ ألغِ الفاتورة أولاً لتعديله');
    if (draft.status === 'converted') fail('استخدم "تحويل إلى فاتورة"');
    if (draft.lines.length === 0) fail('أضف سطراً واحداً على الأقل');
    const quote: Quote = { ...draft, number: existing?.number ?? (this.state.counters['quote'] ?? 0) + 1, createdBy: existing?.createdBy ?? this.actor };
    this.emit({ type: 'quote.saved', quote });
    return quote;
  }

  /** يحوّل العرض إلى فاتورة مبيع (تنقص البضاعة من المخزون وتُرحَّل القيود). */
  convertQuote(id: string, opts: { date: string; paid?: number; cashAccountId?: string; warehouseId?: string; rate?: number }): Invoice {
    const q = this.state.quotes[id] ?? fail('العرض غير موجود');
    if (q.invoiceId) fail('العرض تحوّل إلى فاتورة مسبقاً');
    if (q.status === 'rejected') fail('العرض مرفوض');
    const invoice = this.postInvoice({
      kind: 'sale',
      date: opts.date,
      partyId: q.partyId,
      currency: q.currency,
      lines: q.lines.map((l) => ({ itemId: l.itemId ?? null, description: l.description, qty: l.qty, price: l.price, ...(l.unit ? { unit: l.unit } : {}), ...(l.discount ? { discount: l.discount } : {}) })),
      ...(q.discount ? { discount: q.discount } : {}),
      taxIds: q.taxIds,
      ...(opts.paid !== undefined ? { paid: opts.paid } : {}),
      ...(opts.cashAccountId ? { cashAccountId: opts.cashAccountId } : {}),
      ...(opts.warehouseId ? { warehouseId: opts.warehouseId } : {}),
      ...(opts.rate ? { rate: opts.rate } : {}),
      notes: `عرض سعر رقم ${q.number}${q.customerName && !q.partyId ? ` — ${q.customerName}` : ''}`,
      source: { type: 'quote', id: q.id },
    });
    this.emit({ type: 'quote.saved', quote: { ...q, status: 'converted', invoiceId: invoice.id } });
    return invoice;
  }

  // ───────────── الخياطة والتفصيل ─────────────

  /** حفظ طلب تفصيل جديد أو تعديله. العربون والفاتورة لا يُعدَّلان من هنا. */
  saveTailorOrder(draft: TailorOrderDraft): TailorOrder {
    const existing = this.state.tailorOrders[draft.id];
    if (existing?.invoiceId) fail('الطلب مسلّم ومفوتر؛ ألغِ الفاتورة أولاً لتعديله');
    if (draft.status === 'delivered') fail('استخدم "تسليم وفوترة" لتسليم الطلب');
    if (existing && existing.status !== 'cancelled' && draft.status === 'cancelled' && tailorDeposits(this.state, existing) > 0) {
      fail('على الطلب عربون؛ أرجع العربون (ألغِ سند القبض) قبل إلغاء الطلب');
    }
    if (draft.garments.length + draft.fabrics.length === 0) fail('أضف قطعة واحدة على الأقل');
    if (existing && tailorDeposits(this.state, existing) > 0 && (draft.currency !== existing.currency || draft.partyId !== existing.partyId)) {
      fail('على الطلب عربون؛ لا يمكن تغيير الزبون أو العملة');
    }
    const order: TailorOrder = {
      ...draft,
      number: existing?.number ?? (this.state.counters['tailor'] ?? 0) + 1,
      deposits: existing?.deposits ?? [],
    };
    this.emit({ type: 'tailor.saved', order });
    return order;
  }

  /** تسجيل عربون على الطلب: سند قبض على حساب الزبون. */
  addTailorDeposit(orderId: string, d: { date: string; amount: number; cashAccountId?: string; rate?: number }): TailorOrder {
    const o = this.state.tailorOrders[orderId] ?? fail('الطلب غير موجود');
    if (o.invoiceId || o.status === 'cancelled') fail('لا يمكن إضافة عربون على طلب مسلّم أو ملغى');
    const entry = this.postVoucher({
      kind: 'receipt',
      date: d.date,
      amount: d.amount,
      currency: o.currency,
      partyId: o.partyId,
      memo: `عربون طلب تفصيل رقم ${o.number}`,
      ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}),
      ...(d.rate ? { rate: d.rate } : {}),
      createdBy: this.actor,
    });
    const order: TailorOrder = { ...o, deposits: [...o.deposits, { entryId: entry.id, amount: d.amount, date: d.date }] };
    this.emit({ type: 'tailor.saved', order });
    return order;
  }

  /** تسليم الطلب للزبون: فاتورة مبيع بأجور الخياطة والأقمشة، والعربون يُخصم من المطلوب. */
  deliverTailorOrder(orderId: string, opts: TailorDeliverOptions): Invoice {
    const o = this.state.tailorOrders[orderId] ?? fail('الطلب غير موجود');
    if (o.invoiceId) fail('الطلب مسلّم مسبقاً');
    if (o.status === 'cancelled') fail('الطلب ملغى');
    const draft: InvoiceDraft = {
      kind: 'sale',
      date: opts.date,
      partyId: o.partyId,
      currency: o.currency,
      lines: tailorToInvoiceLines(this.state, o),
      ...(opts.rate ? { rate: opts.rate } : {}),
      ...(opts.warehouseId ? { warehouseId: opts.warehouseId } : {}),
      ...(opts.discount ? { discount: opts.discount } : {}),
      ...(opts.taxIds ? { taxIds: opts.taxIds } : {}),
      ...(opts.cashAccountId ? { cashAccountId: opts.cashAccountId } : {}),
      notes: `طلب تفصيل رقم ${o.number}`,
      source: { type: 'tailor', id: o.id },
    };
    let paid = opts.paid;
    if (paid === undefined) {
      // حساب المجموع النهائي (مع الخصم والضريبة) دون تسجيل شيء، ثم دفع المتبقي بعد العربون
      const { invoice: preview } = buildInvoice(
        { state: this.state, baseCode: this.base.code, resolveRate: (c, dt) => this.rateFor(c, dt), buildEntry: (e) => this.buildEntry(e), partyBalance: () => -Infinity },
        { ...draft, paid: 0 },
      );
      paid = Math.max(0, preview.total - tailorDeposits(this.state, o));
    }
    const invoice = this.postInvoice({ ...draft, paid });
    this.emit({ type: 'tailor.saved', order: { ...o, status: 'delivered', invoiceId: invoice.id } });
    return invoice;
  }

  // ───────────── مشاريع التنفيذ (جبسين وديكور) ─────────────

  /** حفظ مشروع (كشف) جديد أو تعديله. الدفعات والفاتورة ما بتتعدّل من هون. */
  // ───────────── الشركاء والمساهمين ─────────────

  savePartner(p: Omit<Partner, 'createdAt' | 'active'> & { active?: boolean }): Partner {
    const prev = this.state.partners?.[p.id];
    const partner: Partner = {
      id: p.id || newId(),
      name: String(p.name ?? '').trim(),
      ...(p.phone?.trim() ? { phone: p.phone.trim() } : {}),
      ...(p.notes?.trim() ? { notes: p.notes.trim() } : {}),
      ...(p.profitPercent !== undefined && p.profitPercent !== null && String(p.profitPercent) !== '' ? { profitPercent: Number(p.profitPercent) } : {}),
      active: p.active ?? prev?.active ?? true,
      createdAt: prev?.createdAt ?? new Date().toISOString(),
    };
    this.emit({ type: 'partner.saved', partner });
    return partner;
  }

  /**
   * حركة شريك: إيداع رأس مال (صندوق ← رأس المال)، سحب من رأس المال (العكس)،
   * سحب أرباح (جاري الشركاء ← صندوق)، أو توزيع أرباح (الأرباح المدوّرة ← جاري الشريك).
   */
  partnerMove(d: { partnerId: string; kind: PartnerMoveKind; amount: number; date: string; memo?: string; cashAccountId?: string }): JournalEntry {
    const partner = this.state.partners?.[d.partnerId] ?? fail('الشريك غير موجود');
    if (!(d.kind in PARTNER_MOVE_NAMES)) fail('نوع الحركة غير معروف');
    if (!(d.amount > 0) || !Number.isSafeInteger(d.amount)) fail('المبلغ يجب أن يكون أكبر من صفر');
    const need = (id: string) => this.partnerLeaf(this.state.accounts[id] ? id : fail('حسابات رأس المال وجاري الشركاء غير موجودة بدليل الحسابات'), partner.name);
    const cash = d.cashAccountId ?? cashAccountFor(this.state, this.base.code);
    const [debit, credit] =
      d.kind === 'capital_in' ? [cash, need(SYSTEM_ACCOUNTS.capital)]
      : d.kind === 'capital_out' ? [need(SYSTEM_ACCOUNTS.capital), cash]
      : d.kind === 'profit_out' ? [need(SYSTEM_ACCOUNTS.partnersCurrent), cash]
      : [need(SYSTEM_ACCOUNTS.retainedEarnings), need(SYSTEM_ACCOUNTS.partnersCurrent)];
    return this.postEntry({
      date: d.date,
      memo: `${PARTNER_MOVE_NAMES[d.kind]} — ${partner.name}${d.memo?.trim() ? `: ${d.memo.trim()}` : ''}`,
      lines: [
        { accountId: debit, debit: d.amount },
        { accountId: credit, credit: d.amount },
      ],
      source: { type: 'partner', id: partnerSourceId(partner.id, d.kind) },
    });
  }

  /**
   * الزبون خلّى «رأس المال» (أو جاري الشركاء) حساب تجميعي وعمل تحته حسابات (مثلاً لكل شريك):
   * منرحّل على الحساب الفرعي اللي باسم الشريك، وإذا ما في منعملّه واحد («رأس المال — أحمد»).
   */
  private partnerLeaf(id: string, partnerName: string): string {
    const acc = this.state.accounts[id]!;
    if (!acc.isGroup) return id;
    const all = Object.values(this.state.accounts);
    const leaves: Account[] = [];
    const walk = (pid: string) => {
      for (const a of all) if (a.parentId === pid && !a.archived) a.isGroup ? walk(a.id) : leaves.push(a);
    };
    walk(id);
    const name = partnerName.trim();
    const mine = leaves.find((a) => a.name.includes(name));
    if (mine) return mine.id;
    let code = '';
    for (let n = 1; n < 1000 && !code; n++) if (!this.state.accounts[`${id}${String(n).padStart(2, '0')}`]) code = `${id}${String(n).padStart(2, '0')}`;
    if (!code) fail(`الحساب ${acc.name} تجميعي: اعمل تحته حساب للشريك ${name}`);
    this.emit({ type: 'account.saved', account: { id: code, name: `${acc.name} — ${name}`, type: acc.type, parentId: id, isGroup: false, currency: null } });
    return code;
  }

  /** إلغاء حركة شريك (قيد عكسي بتاريخ الإلغاء). */
  voidPartnerMove(entryId: string, date: string): JournalEntry {
    const e = this.state.entries.find((x) => x.id === entryId) ?? fail('الحركة غير موجودة');
    if (e.source?.type !== 'partner') fail('هذا القيد مش حركة شريك');
    if (this.state.entries.some((x) => x.voidOf === e.id)) fail('الحركة ملغاة من قبل');
    const entry = this.reversal(e, date);
    this.emit({ type: 'entry.posted', entry });
    return entry;
  }

  // ───────────── الموظفين والرواتب ─────────────

  saveEmployee(e: Omit<Employee, 'createdAt' | 'active'> & { active?: boolean }): Employee {
    const prev = this.state.employees?.[e.id];
    const t = (v?: string) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
    const employee: Employee = {
      id: e.id || newId(),
      name: String(e.name ?? '').trim(),
      ...(t(e.phone) ? { phone: t(e.phone)! } : {}),
      ...(t(e.jobTitle) ? { jobTitle: t(e.jobTitle)! } : {}),
      ...(t(e.nationalId) ? { nationalId: t(e.nationalId)! } : {}),
      ...(t(e.address) ? { address: t(e.address)! } : {}),
      salary: Number(e.salary ?? 0),
      payPeriod: e.payPeriod ?? 'monthly',
      ...(t(e.startDate) ? { startDate: t(e.startDate)! } : {}),
      ...(t(e.notes) ? { notes: t(e.notes)! } : {}),
      active: e.active ?? prev?.active ?? true,
      createdAt: prev?.createdAt ?? new Date().toISOString(),
    };
    this.emit({ type: 'employee.saved', employee });
    return employee;
  }

  private employeeAccount(key: keyof typeof EMPLOYEE_ACCOUNTS): string {
    const a = EMPLOYEE_ACCOUNTS[key];
    if (!this.state.accounts[a.id]) {
      const parent = a.parents.find((p) => this.state.accounts[p]?.isGroup) ?? null;
      this.saveAccount({ id: a.id, name: a.name, type: a.type, parentId: parent, isGroup: false, currency: null });
    }
    return a.id;
  }

  /** حركة على موظف (راتب، مكافأة، خصم، دفع، سلفة، خصم سلفة). */
  employeeMove(d: { employeeId: string; kind: EmployeeMoveKind; amount: number; date: string; memo?: string; period?: string; cashAccountId?: string }): JournalEntry {
    const emp = this.state.employees?.[d.employeeId] ?? fail('الموظف غير موجود');
    if (!(d.kind in EMPLOYEE_MOVE_NAMES)) fail('نوع الحركة غير معروف');
    if (!(d.amount > 0) || !Number.isSafeInteger(d.amount)) fail('المبلغ يجب أن يكون أكبر من صفر');
    const period = d.kind === 'accrual' ? (d.period && /^\d{4}-\d{2}(-\d{2})?$/.test(d.period) ? d.period : d.date.slice(0, 7)) : undefined;
    if (period && emp.payPeriod === 'monthly' && accruedFor(this.state, emp.id, period)) fail(`راتب ${emp.name} عن ${period} مستحق من قبل`);
    const cash = d.cashAccountId ?? cashAccountFor(this.state, this.base.code);
    const sal = () => this.employeeAccount('salaries');
    const pay = () => this.employeeAccount('payable');
    const adv = () => this.employeeAccount('advances');
    const [debit, credit] =
      d.kind === 'accrual' || d.kind === 'bonus' ? [sal(), pay()]
      : d.kind === 'deduction' ? [pay(), sal()]
      : d.kind === 'payment' ? [pay(), cash]
      : d.kind === 'advance' ? [adv(), cash]
      : [pay(), adv()];
    return this.postEntry({
      date: d.date,
      memo: `${EMPLOYEE_MOVE_NAMES[d.kind]}${period ? ` ${period}` : ''} — ${emp.name}${d.memo?.trim() ? `: ${d.memo.trim()}` : ''}`,
      lines: [
        { accountId: debit, debit: d.amount },
        { accountId: credit, credit: d.amount },
      ],
      source: { type: 'employee', id: employeeSourceId(emp.id, d.kind, period) },
    });
  }

  /** استحقاق رواتب الشهر لكل الموظفين الشهريين الفعّالين (اللي ما انسجّللهم بعد). بيرجّع عدد اللي انسجلوا. */
  accrueSalaries(d: { period: string; date: string }): number {
    if (!/^\d{4}-\d{2}$/.test(d.period)) fail('الشهر غير صالح');
    let n = 0;
    for (const emp of Object.values(this.state.employees ?? {})) {
      if (!emp.active || emp.payPeriod !== 'monthly' || emp.salary <= 0 || accruedFor(this.state, emp.id, d.period)) continue;
      this.employeeMove({ employeeId: emp.id, kind: 'accrual', amount: emp.salary, date: d.date, period: d.period });
      n++;
    }
    return n;
  }

  /** تعديل حركة موظف (راتب مدفوع، سلفة...): بتنلغى القديمة بتاريخها وبتنسجّل الجديدة بنفس النوع والصندوق. */
  editEmployeeMove(entryId: string, d: { amount: number; date: string; memo?: string; cashAccountId?: string }): JournalEntry {
    const e = this.state.entries.find((x) => x.id === entryId) ?? fail('الحركة غير موجودة');
    if (e.source?.type !== 'employee' || e.voidOf) fail('هذا القيد مش حركة موظف');
    if (this.state.entries.some((x) => x.voidOf === e.id)) fail('الحركة ملغاة، ما بتتعدّل');
    if (!(d.amount > 0) || !Number.isSafeInteger(d.amount)) fail('المبلغ يجب أن يكون أكبر من صفر');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) fail('التاريخ غير صالح');
    const [employeeId, kind, , period] = e.source.id.split('|') as [string, EmployeeMoveKind, string, string | undefined];
    if (!this.state.employees?.[employeeId]) fail('الموظف غير موجود');
    // الصندوق: نفس اللي انسجّلت عليه إلا إذا انختار غيره (للدفع والسلفة)
    const oldCash = kind === 'payment' || kind === 'advance' ? e.lines.find((l) => l.baseCredit > 0)?.accountId : undefined;
    const cash = d.cashAccountId ?? oldCash;
    if (cash && !this.state.accounts[cash]) fail('الصندوق غير موجود');
    this.voidEmployeeMove(entryId, e.date);
    return this.employeeMove({ employeeId, kind, amount: d.amount, date: d.date, ...(d.memo?.trim() ? { memo: d.memo } : {}), ...(period ? { period } : {}), ...(cash ? { cashAccountId: cash } : {}) });
  }

  voidEmployeeMove(entryId: string, date: string): JournalEntry {
    const e = this.state.entries.find((x) => x.id === entryId) ?? fail('الحركة غير موجودة');
    if (e.source?.type !== 'employee') fail('هذا القيد مش حركة موظف');
    if (this.state.entries.some((x) => x.voidOf === e.id)) fail('الحركة ملغاة من قبل');
    const entry = this.reversal(e, date);
    this.emit({ type: 'entry.posted', entry });
    return entry;
  }

  saveSiteJob(draft: SiteJobDraft): SiteJob {
    const existing = this.state.siteJobs[draft.id];
    if (existing?.invoiceId) fail('المشروع مفوتر؛ ألغِ الفاتورة أولاً لتعديله');
    if (draft.status === 'invoiced') fail('استخدم "فوترة" لإصدار فاتورة المشروع');
    const paid = existing ? siteJobDeposits(this.state, existing) : 0;
    if (existing && existing.status !== 'cancelled' && draft.status === 'cancelled' && paid > 0) fail('على المشروع دفعات؛ أرجعها (ألغِ سندات القبض) قبل إلغاء المشروع');
    if (paid > 0 && (draft.currency !== existing!.currency || draft.partyId !== existing!.partyId)) fail('على المشروع دفعات؛ ما بيصير تغيّر الزبون أو العملة');
    const job: SiteJob = {
      ...draft,
      costs: draft.costs ?? [],
      number: existing?.number ?? (this.state.counters['sitejob'] ?? 0) + 1,
      deposits: existing?.deposits ?? [],
    };
    this.emit({ type: 'sitejob.saved', job });
    return job;
  }

  /** دفعة على المشروع (عربون أو دفعة أثناء الشغل): سند قبض على حساب الزبون. */
  addSiteJobDeposit(jobId: string, d: { date: string; amount: number; cashAccountId?: string; rate?: number }): SiteJob {
    const j = this.state.siteJobs[jobId] ?? fail('المشروع غير موجود');
    if (j.invoiceId || j.status === 'cancelled') fail('ما بيصير دفعة على مشروع مفوتر أو ملغى');
    const entry = this.postVoucher({
      kind: 'receipt',
      date: d.date,
      amount: d.amount,
      currency: j.currency,
      partyId: j.partyId,
      memo: `دفعة على المشروع رقم ${j.number}${j.title ? ` (${j.title})` : ''}`,
      ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}),
      ...(d.rate ? { rate: d.rate } : {}),
      createdBy: this.actor,
    });
    const job: SiteJob = { ...j, deposits: [...j.deposits, { entryId: entry.id, amount: d.amount, date: d.date }] };
    this.emit({ type: 'sitejob.saved', job });
    return job;
  }

  /** فوترة المشروع: فاتورة مبيع ببنود الكشف، والدفعات بتنخصم من المطلوب. */
  deliverSiteJob(jobId: string, opts: TailorDeliverOptions): Invoice {
    const j = this.state.siteJobs[jobId] ?? fail('المشروع غير موجود');
    if (j.invoiceId) fail('المشروع مفوتر من قبل');
    if (j.status === 'cancelled') fail('المشروع ملغى');
    const lines = siteJobToInvoiceLines(j);
    if (!lines.length) fail('المشروع فاضي');
    const t = siteJobTotals(j);
    const discount = (opts.discount ?? 0) + t.discount;
    const draft: InvoiceDraft = {
      kind: 'sale',
      date: opts.date,
      partyId: j.partyId,
      currency: j.currency,
      lines,
      ...(opts.rate ? { rate: opts.rate } : {}),
      ...(discount ? { discount } : {}),
      ...(opts.taxIds ? { taxIds: opts.taxIds } : {}),
      ...(opts.cashAccountId ? { cashAccountId: opts.cashAccountId } : {}),
      notes: `مشروع رقم ${j.number}${j.title ? ` — ${j.title}` : ''}${j.address ? ` — ${j.address}` : ''}`,
      source: { type: 'sitejob', id: j.id },
    };
    let paid = opts.paid;
    if (paid === undefined) {
      const { invoice: preview } = buildInvoice(
        { state: this.state, baseCode: this.base.code, resolveRate: (c, dt) => this.rateFor(c, dt), buildEntry: (e) => this.buildEntry(e), partyBalance: () => -Infinity },
        { ...draft, paid: 0 },
      );
      paid = Math.max(0, preview.total - siteJobDeposits(this.state, j));
    }
    const invoice = this.postInvoice({ ...draft, paid });
    this.emit({ type: 'sitejob.saved', job: { ...j, status: 'invoiced', invoiceId: invoice.id } });
    return invoice;
  }

  // ───────────── صالات الأفراح ─────────────

  saveBooking(draft: Omit<HallBooking, 'number' | 'deposits' | 'invoiceId' | 'createdAt'>): HallBooking {
    const existing = this.state.bookings?.[draft.id];
    if (existing?.invoiceId) fail('الحجز مفوتر؛ ألغِ الفاتورة أولاً لتعديله');
    if (draft.status === 'invoiced') fail('استخدم «فوترة» لإصدار فاتورة الحجز');
    const paid = existing ? bookingDeposits(this.state, existing) : 0;
    if (existing && existing.status !== 'cancelled' && draft.status === 'cancelled' && paid > 0) fail('على الحجز عربون؛ رجّعه (ألغِ سند القبض) قبل إلغاء الحجز');
    if (paid > 0 && (draft.currency !== existing!.currency || draft.partyId !== existing!.partyId)) fail('على الحجز عربون؛ ما بيصير تغيّر الزبون أو العملة');
    const booking: HallBooking = {
      ...draft,
      number: existing?.number ?? (this.state.counters['booking'] ?? 0) + 1,
      deposits: existing?.deposits ?? [],
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    this.emit({ type: 'booking.saved', booking });
    return booking;
  }

  /** حذف حجز (غلط أو انلغى نهائياً). إذا عليه عربون ولازم يرجع: voidDeposits بيلغي سندات القبض. */
  deleteBooking(bookingId: string, opts: { date: string; voidDeposits?: boolean }): void {
    const b = this.state.bookings?.[bookingId] ?? fail('الحجز غير موجود');
    const live = b.deposits.filter((d) => !this.state.voided[d.entryId]);
    if (b.invoiceId && !this.state.invoices.find((i) => i.id === b.invoiceId)?.voidEntryId) fail('الحجز مفوتر؛ ألغِ الفاتورة أولاً لتحذفه');
    if (live.length && !opts.voidDeposits) fail('على الحجز عربون؛ لازم يرجع (إلغاء سند القبض) قبل الحذف');
    for (const d of live) this.voidEntry(d.entryId, opts.date);
    this.emit({ type: 'booking.deleted', bookingId });
  }

  /** عربون الحجز: سند قبض على حساب الزبون، بينخصم من الفاتورة. */
  addBookingDeposit(bookingId: string, d: { date: string; amount: number; cashAccountId?: string; rate?: number }): HallBooking {
    const b = this.state.bookings?.[bookingId] ?? fail('الحجز غير موجود');
    if (b.invoiceId || b.status === 'cancelled') fail('ما بيصير عربون على حجز مفوتر أو ملغى');
    const entry = this.postVoucher({
      kind: 'receipt',
      date: d.date,
      amount: d.amount,
      currency: b.currency,
      partyId: b.partyId,
      memo: `عربون حجز رقم ${b.number} — ${b.eventType} ${b.date}`,
      ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}),
      ...(d.rate ? { rate: d.rate } : {}),
      createdBy: this.actor,
    });
    const booking: HallBooking = { ...b, status: b.status === 'tentative' ? 'confirmed' : b.status, deposits: [...b.deposits, { entryId: entry.id, amount: d.amount, date: d.date }] };
    this.emit({ type: 'booking.saved', booking });
    return booking;
  }

  /** فاتورة الحجز: الخدمات كلها، والعربون بينخصم من المطلوب. */
  invoiceBooking(bookingId: string, opts: TailorDeliverOptions): Invoice {
    const b = this.state.bookings?.[bookingId] ?? fail('الحجز غير موجود');
    if (b.invoiceId) fail('الحجز مفوتر من قبل');
    if (b.status === 'cancelled') fail('الحجز ملغى');
    const lines = bookingToInvoiceLines(b);
    if (!lines.length) fail('ضيف خدمة وحدة عالأقل');
    const discount = (opts.discount ?? 0) + bookingTotals(b).discount;
    const draft: InvoiceDraft = {
      kind: 'sale',
      date: opts.date,
      partyId: b.partyId,
      currency: b.currency,
      lines,
      ...(opts.rate ? { rate: opts.rate } : {}),
      ...(discount ? { discount } : {}),
      ...(opts.taxIds ? { taxIds: opts.taxIds } : {}),
      ...(opts.cashAccountId ? { cashAccountId: opts.cashAccountId } : {}),
      notes: `${b.eventType}${b.title ? ` — ${b.title}` : ''} · ${b.hall} · ${b.date} (${HALL_PERIODS[b.period]})${b.extras ? ` · ${b.extras}` : ''}${b.guests ? ` · ${b.guests} ضيف` : ''}`,
      source: { type: 'booking', id: b.id },
    };
    let paid = opts.paid;
    if (paid === undefined) {
      const { invoice: preview } = buildInvoice(
        { state: this.state, baseCode: this.base.code, resolveRate: (c, dt) => this.rateFor(c, dt), buildEntry: (e) => this.buildEntry(e), partyBalance: () => -Infinity },
        { ...draft, paid: 0 },
      );
      paid = Math.max(0, preview.total - bookingDeposits(this.state, b));
    }
    const invoice = this.postInvoice({ ...draft, paid });
    this.emit({ type: 'booking.saved', booking: { ...b, status: 'invoiced', invoiceId: invoice.id } });
    return invoice;
  }

  // ───────────── الصرافة والحوالات ─────────────

  /** صندوق العملة: إذا ما في صندوق إلها منعمله («صندوق اليورو») */
  currencyBox(currency: string): string {
    const mainCur = this.state.accounts[SYSTEM_ACCOUNTS.cash]?.currency;
    if (currency === this.base.code && (!mainCur || mainCur === currency)) return SYSTEM_ACCOUNTS.cash;
    if (currency === mainCur) return SYSTEM_ACCOUNTS.cash;
    const found = cashAccountFor(this.state, currency);
    if (found !== SYSTEM_ACCOUNTS.cash) return found;
    const cur = this.state.currencies[currency] ?? fail('عملة غير معروفة');
    let n = 1109;
    while (this.state.accounts[String(n)]) n++;
    if (n > 1199) fail('ما في رقم فاضي لصندوق جديد بدليل الحسابات');
    this.saveAccount({ id: String(n), name: `صندوق ${cur.nameAr}`, type: 'asset', parentId: this.state.accounts['11'] ? '11' : null, isGroup: false, currency });
    return String(n);
  }

  /** نشرة الأسعار: شراء ومبيع لكل عملة. سعر الوسط بيصير سعر الصرف بالبرنامج لهاليوم. */
  saveFxBoard(rates: FxBoardRate[], date: string): void {
    this.emit({ type: 'fxboard.saved', board: { date, updatedAt: new Date().toISOString(), rates } });
    for (const r of rates) this.emit({ type: 'rate.set', rate: { date, currency: r.currency, kind: 'market', rate: fxMid(r) } });
  }

  /**
   * عملية تصريف: الزبون بيعطي give وبياخد take. كل عملة من صندوقها، والفرق عن سعر الصرف (الوسط)
   * بيصير «أرباح الصرافة» (أو خسارة إذا بعت أرخص من الوسط).
   */
  postFx(d: { date: string; give: { currency: string; amount: number }; take: { currency: string; amount: number }; partyId?: string; customer?: string; idNo?: string }): FxDeal {
    for (const x of [d.give, d.take]) if (!Number.isSafeInteger(x.amount) || x.amount <= 0) fail('المبلغ لازم يكون أكبر من صفر');
    if (d.give.currency === d.take.currency) fail('اختار عملتين مختلفتين');
    const base = this.base;
    const rateOf = (c: string) => (c === base.code ? 1 : (this.rateFor(c, d.date) ?? fail(`حط سعر ${this.state.currencies[c]?.nameAr ?? c} بالنشرة أول`)));
    const toBase = (x: { currency: string; amount: number }) => (x.currency === base.code ? x.amount : convertMinor(x.amount, this.state.currencies[x.currency] ?? fail('عملة غير معروفة'), base, rateOf(x.currency)));
    const profit = toBase(d.give) - toBase(d.take);
    const inBox = this.currencyBox(d.give.currency);
    const outBox = this.currencyBox(d.take.currency);
    const line = (x: { currency: string; amount: number }) => (x.currency === base.code ? {} : { currency: x.currency, rate: rateOf(x.currency) });
    const side = fxSide(base.code, d.give.currency, d.take.currency);
    const number = (this.state.counters['fxdeal'] ?? 0) + 1;
    const who = d.customer?.trim() || (d.partyId ? this.state.parties[d.partyId]?.name : '') || '';
    const name = (c: string) => this.state.currencies[c]?.nameAr ?? c;
    const entry = this.postEntry({
      date: d.date,
      memo: `صرافة رقم ${number}: ${side === 'buy' ? `شراء ${name(d.give.currency)}` : side === 'sell' ? `مبيع ${name(d.take.currency)}` : `${name(d.give.currency)} بـ${name(d.take.currency)}`}${who ? ` — ${who}` : ''}`,
      lines: [
        { accountId: inBox, debit: d.give.amount, ...line(d.give) },
        { accountId: outBox, credit: d.take.amount, ...line(d.take) },
        ...(profit > 0 ? [{ accountId: SYSTEM_ACCOUNTS.fxGain, credit: profit }] : profit < 0 ? [{ accountId: SYSTEM_ACCOUNTS.fxLoss, debit: -profit }] : []),
      ],
      source: { type: 'fx', id: newId() },
      createdBy: this.actor,
    });
    const deal: FxDeal = {
      id: entry.source!.id,
      number,
      date: d.date,
      createdAt: new Date().toISOString(),
      side,
      give: { ...d.give },
      take: { ...d.take },
      profit,
      ...(d.partyId ? { partyId: d.partyId } : {}),
      ...(d.customer?.trim() ? { customer: d.customer.trim() } : {}),
      ...(d.idNo?.trim() ? { idNo: d.idNo.trim() } : {}),
      entryId: entry.id,
      createdBy: this.actor,
    };
    this.emit({ type: 'fxdeal.saved', deal });
    return deal;
  }

  /** إلغاء عملية تصريف (المصاري بترجع للصناديق) */
  voidFx(dealId: string, date: string): FxDeal {
    const deal = this.state.fxDeals?.[dealId] ?? fail('العملية غير موجودة');
    if (deal.voided) fail('العملية ملغاة من قبل');
    this.voidOwnEntry(deal.entryId, date);
    const next = { ...deal, voided: true };
    this.emit({ type: 'fxdeal.saved', deal: next });
    return next;
  }

  /**
   * حوالة جديدة. صادرة: الزبون بيدفع المبلغ + العمولة بالصندوق، والمبلغ بيصير دين علينا للمكتب لحتى يسلّمه.
   * واردة: بتنسجّل معلّقة بدون حركة، وبالتسليم المصاري بتطلع من الصندوق على حساب المكتب.
   */
  saveRemittance(d: Omit<Remittance, 'id' | 'number' | 'createdAt' | 'status' | 'code' | 'entryId' | 'deliverEntryId' | 'deliveredAt'> & { id?: string; code?: string }): Remittance {
    if (d.id && this.state.remittances?.[d.id]) fail('الحوالة موجودة');
    const corr = this.state.parties[d.correspondentId] ?? fail('اختار المكتب (الوكيل)');
    if (!Number.isSafeInteger(d.amount) || d.amount <= 0) fail('مبلغ الحوالة لازم يكون أكبر من صفر');
    if (!Number.isSafeInteger(d.fee) || d.fee < 0) fail('العمولة غير صالحة');
    const number = (this.state.counters['remit'] ?? 0) + 1;
    const r: Remittance = {
      ...d,
      id: d.id ?? newId(),
      number,
      createdAt: new Date().toISOString(),
      status: 'pending',
      code: d.code?.trim() || newRemitCode(this.state),
      createdBy: this.actor,
    };
    if (d.direction === 'out') {
      const fx = d.currency === this.base.code ? {} : { currency: d.currency };
      const entry = this.postEntry({
        date: d.date,
        memo: `حوالة صادرة رقم ${number}: ${d.sender} ← ${d.receiver}${d.destination ? ` (${d.destination})` : ''} عن طريق ${corr.name}`,
        lines: [
          { accountId: this.currencyBox(d.currency), debit: d.amount + d.fee, ...fx },
          { accountId: SYSTEM_ACCOUNTS.suppliers, credit: d.amount, partyId: corr.id, ...fx },
          ...(d.fee ? [{ accountId: SYSTEM_ACCOUNTS.serviceRevenue, credit: d.fee, ...fx }] : []),
        ],
        source: { type: 'remit', id: r.id },
        createdBy: this.actor,
      });
      r.entryId = entry.id;
    }
    this.emit({ type: 'remit.saved', remit: r });
    return r;
  }

  /** تسليم: الصادرة = المكتب سلّمها (بس علامة). الواردة = سلّمناها للمستلم (المصاري بتطلع من الصندوق) */
  deliverRemittance(id: string, date: string): Remittance {
    const r = this.state.remittances?.[id] ?? fail('الحوالة غير موجودة');
    if (r.status !== 'pending') fail(r.status === 'delivered' ? 'الحوالة انسلّمت من قبل' : 'الحوالة ملغاة');
    const next: Remittance = { ...r, status: 'delivered', deliveredAt: new Date().toISOString() };
    if (r.direction === 'in') {
      const corr = this.state.parties[r.correspondentId] ?? fail('المكتب غير موجود');
      const fx = r.currency === this.base.code ? {} : { currency: r.currency };
      const entry = this.postEntry({
        date,
        memo: `تسليم حوالة واردة رقم ${r.number}: ${r.receiver} (من ${r.sender}) عن طريق ${corr.name}`,
        lines: [
          { accountId: SYSTEM_ACCOUNTS.suppliers, debit: r.amount + r.fee, partyId: corr.id, ...fx },
          { accountId: this.currencyBox(r.currency), credit: r.amount, ...fx },
          ...(r.fee ? [{ accountId: SYSTEM_ACCOUNTS.serviceRevenue, credit: r.fee, ...fx }] : []),
        ],
        source: { type: 'remit', id: `${r.id}:deliver` },
        createdBy: this.actor,
      });
      next.deliverEntryId = entry.id;
    }
    this.emit({ type: 'remit.saved', remit: next });
    return next;
  }

  /** إلغاء حوالة معلّقة: الصادرة بترجع المصاري للزبون (إلغاء القيد) */
  cancelRemittance(id: string, date: string): Remittance {
    const r = this.state.remittances?.[id] ?? fail('الحوالة غير موجودة');
    if (r.status !== 'pending') fail('بس الحوالة المعلّقة بتنلغى');
    if (r.entryId) this.voidOwnEntry(r.entryId, date);
    const next: Remittance = { ...r, status: 'cancelled' };
    this.emit({ type: 'remit.saved', remit: next });
    return next;
  }

  // ───────────── اشتراكات الإنترنت والشبكات ─────────────

  /** مشترك جديد أو تعديل. paidUntil الافتراضي للجديد = البداية + مدة التجديد (إذا دفع أول شهر بفاتورة لحالها). */
  saveNetSub(draft: Omit<NetSub, 'number' | 'renewals' | 'createdAt' | 'paidUntil'> & { paidUntil?: string }): NetSub {
    const existing = this.state.netSubs?.[draft.id];
    const clean = (t?: string) => (t?.trim() ? t.trim() : undefined);
    const sub: NetSub = {
      id: draft.id,
      number: existing?.number ?? (this.state.counters['netsub'] ?? 0) + 1,
      partyId: draft.partyId,
      plan: draft.plan.trim(),
      price: draft.price,
      currency: draft.currency,
      months: draft.months || 1,
      start: draft.start,
      paidUntil: draft.paidUntil ?? existing?.paidUntil ?? draft.start,
      ...Object.fromEntries((['username', 'ip', 'device', 'location', 'notes'] as const).map((k) => [k, clean(draft[k])]).filter(([, v]) => v)),
      ...(draft.stopped ? { stopped: true } : {}),
      renewals: existing?.renewals ?? [],
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    this.emit({ type: 'netsub.saved', sub });
    return sub;
  }

  /**
   * استيراد مشتركين (من Excel أو RADIUS): كل سطر بيلاقي زبونه بالرقم أو بالاسم وإلا بينعمل زبون جديد،
   * والمشترك الموجود (بنفس اسم المستخدم، أو نفس الزبون والباقة) بيتحدّث بدل ما يتكرر. كلهن أو ولا واحد.
   */
  importNetSubs(list: (Omit<NetSub, 'id' | 'number' | 'renewals' | 'createdAt' | 'partyId' | 'paidUntil'> & { name: string; phone?: string; paidUntil?: string })[]): { added: number; updated: number; newParties: number } {
    if (!Array.isArray(list) || !list.length) fail('الملف فاضي');
    if (list.length > 10_000) fail('الملف كبير كتير (أكتر من 10,000 مشترك)');
    const digits = (t?: string) => (t ?? '').replace(/\D/g, '').replace(/^(00963|963|0)/, '');
    const n = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase();
    const customers = Object.values(this.state.parties).filter((p) => p.kind === 'customer' && !p.archived);
    const byPhone = new Map(customers.filter((p) => digits(p.phone).length >= 7).map((p) => [digits(p.phone), p.id]));
    const byName = new Map(customers.map((p) => [n(p.name), p.id]));
    const subs = Object.values(this.state.netSubs ?? {});
    const byUser = new Map(subs.filter((s) => s.username).map((s) => [n(s.username!), s]));
    // تحقق كامل أول (ولا شي بينحفظ إذا في سطر غلط)
    list.forEach((r, i) => {
      if (!r.name?.trim()) fail(`السطر ${i + 1}: ما في اسم`);
      if (!r.plan?.trim()) fail(`السطر ${i + 1} (${r.name}): ما في باقة`);
      if (!this.state.currencies[r.currency]) fail(`السطر ${i + 1} (${r.name}): العملة غير معروفة`);
      if (!Number.isInteger(r.price) || r.price < 0) fail(`السطر ${i + 1} (${r.name}): السعر غير صحيح`);
      for (const d of [r.start, r.paidUntil]) if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) fail(`السطر ${i + 1} (${r.name}): التاريخ غير صحيح`);
    });
    let added = 0;
    let updated = 0;
    let newParties = 0;
    for (const r of list) {
      const ph = digits(r.phone);
      let partyId = (ph.length >= 7 && byPhone.get(ph)) || byName.get(n(r.name));
      if (!partyId) {
        partyId = newId();
        this.saveParty({ id: partyId, kind: 'customer', name: r.name.trim(), ...(r.phone?.trim() ? { phone: r.phone.trim() } : {}) });
        byName.set(n(r.name), partyId);
        if (ph.length >= 7) byPhone.set(ph, partyId);
        newParties++;
      }
      const existing = (r.username && byUser.get(n(r.username))) || subs.find((s) => s.partyId === partyId && n(s.plan) === n(r.plan));
      const { name: _n, phone: _p, ...rest } = r;
      const sub = this.saveNetSub({ ...rest, id: existing?.id ?? newId(), partyId, months: r.months || existing?.months || 1, start: r.start ?? existing?.start ?? r.paidUntil ?? new Date().toISOString().slice(0, 10), ...(r.paidUntil ? { paidUntil: r.paidUntil } : {}) });
      if (sub.username) byUser.set(n(sub.username), sub);
      if (existing) updated++;
      else {
        subs.push(sub);
        added++;
      }
    }
    return { added, updated, newParties };
  }

  /** حذف المشترك (الفواتير اللي انعملت بتضل) */
  deleteNetSub(subId: string): void {
    if (!this.state.netSubs?.[subId]) fail('الاشتراك غير موجود');
    this.emit({ type: 'netsub.deleted', subId });
  }

  /** تجديد: فاتورة مبيع (خدمة) بعدد الأشهر × سعر الباقة، وبيمدّد «مدفوع لحد». paid = المقبوض (الباقي دين عالمشترك). */
  renewNetSub(subId: string, opts: TailorDeliverOptions & { months?: number; price?: number }): { sub: NetSub; invoice: Invoice } {
    const s = this.state.netSubs?.[subId] ?? fail('الاشتراك غير موجود');
    const months = opts.months ?? s.months;
    if (!(Number.isInteger(months) && months >= 1 && months <= 36)) fail('عدد الأشهر غير صالح');
    const price = opts.price ?? s.price;
    const from = renewalStart(s, opts.date);
    const to = addMonthsIso(from, months);
    const draft: InvoiceDraft = {
      kind: 'sale',
      date: opts.date,
      partyId: s.partyId,
      currency: s.currency,
      lines: [{ itemId: null, description: `اشتراك ${s.plan} — ${months === 1 ? 'شهر' : `${months} أشهر`} (من ${from} لـ ${to})`, qty: months, price }],
      ...(opts.rate ? { rate: opts.rate } : {}),
      ...(opts.discount ? { discount: opts.discount } : {}),
      ...(opts.taxIds ? { taxIds: opts.taxIds } : {}),
      ...(opts.cashAccountId ? { cashAccountId: opts.cashAccountId } : {}),
      notes: [s.username && `المستخدم: ${s.username}`, s.ip && `IP: ${s.ip}`].filter(Boolean).join(' · ') || undefined,
      source: { type: 'netsub', id: s.id },
      ...(opts.paid !== undefined ? { paid: opts.paid } : {}),
    } as InvoiceDraft;
    const invoice = this.postInvoice(draft);
    const sub: NetSub = { ...s, paidUntil: to, stopped: undefined, renewals: [...s.renewals, { date: opts.date, months, from, to, invoiceId: invoice.id }] };
    delete sub.stopped;
    this.emit({ type: 'netsub.saved', sub });
    return { sub, invoice };
  }

  // ───────────── الطاقة الشمسية: منظومات ─────────────

  saveSolarProject(draft: Omit<SolarProject, 'number' | 'deposits' | 'invoiceId' | 'createdAt'>): SolarProject {
    const existing = this.state.solarProjects?.[draft.id];
    if (existing?.invoiceId) fail('المنظومة مفوترة؛ ألغِ الفاتورة أولاً لتعديلها');
    if (draft.status === 'invoiced') fail('استخدم «فوترة» لإصدار فاتورة المنظومة');
    const paid = existing ? solarDeposits(this.state, existing) : 0;
    if (existing && existing.status !== 'cancelled' && draft.status === 'cancelled' && paid > 0) fail('على المنظومة عربون؛ رجّعه (ألغِ سند القبض) قبل الإلغاء');
    if (paid > 0 && (draft.currency !== existing!.currency || draft.partyId !== existing!.partyId)) fail('على المنظومة عربون؛ ما بيصير تغيّر الزبون أو العملة');
    const project: SolarProject = {
      ...draft,
      ...(draft.status === 'installed' && !draft.installDate ? { installDate: draft.date } : {}),
      number: existing?.number ?? (this.state.counters['solar'] ?? 0) + 1,
      deposits: existing?.deposits ?? [],
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    this.emit({ type: 'solar.saved', project });
    return project;
  }

  /** عربون المنظومة: سند قبض على حساب الزبون، بينخصم من الفاتورة. */
  addSolarDeposit(projectId: string, d: { date: string; amount: number; cashAccountId?: string; rate?: number }): SolarProject {
    const p = this.state.solarProjects?.[projectId] ?? fail('المنظومة غير موجودة');
    if (p.invoiceId || p.status === 'cancelled') fail('ما بيصير عربون على منظومة مفوترة أو ملغاة');
    const entry = this.postVoucher({
      kind: 'receipt',
      date: d.date,
      amount: d.amount,
      currency: p.currency,
      partyId: p.partyId,
      memo: `عربون منظومة طاقة شمسية رقم ${p.number}${p.title ? ` (${p.title})` : ''}`,
      ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}),
      ...(d.rate ? { rate: d.rate } : {}),
      createdBy: this.actor,
    });
    const project: SolarProject = { ...p, status: p.status === 'quote' ? 'accepted' : p.status, deposits: [...p.deposits, { entryId: entry.id, amount: d.amount, date: d.date }] };
    this.emit({ type: 'solar.saved', project });
    return project;
  }

  /** فوترة المنظومة: فاتورة مبيع، الألواح والانفرتر والبطاريات بتنصرف من المخزون، والعربون بينخصم. */
  invoiceSolarProject(projectId: string, opts: TailorDeliverOptions): Invoice {
    const p = this.state.solarProjects?.[projectId] ?? fail('المنظومة غير موجودة');
    if (p.invoiceId) fail('المنظومة مفوترة من قبل');
    if (p.status === 'cancelled') fail('المنظومة ملغاة');
    const lines = solarToInvoiceLines(p);
    if (!lines.length) fail('ضيف بند واحد عالأقل');
    const discount = (opts.discount ?? 0) + solarTotals(p).discount;
    const draft: InvoiceDraft = {
      kind: 'sale',
      date: opts.date,
      partyId: p.partyId,
      currency: p.currency,
      lines,
      ...(opts.rate ? { rate: opts.rate } : {}),
      ...(discount ? { discount } : {}),
      ...(opts.taxIds ? { taxIds: opts.taxIds } : {}),
      ...(opts.cashAccountId ? { cashAccountId: opts.cashAccountId } : {}),
      notes: `منظومة طاقة شمسية رقم ${p.number}${p.title ? ` — ${p.title}` : ''}${p.address ? ` · ${p.address}` : ''}`,
      source: { type: 'solar', id: p.id },
    };
    let paid = opts.paid;
    if (paid === undefined) {
      const { invoice: preview } = buildInvoice(
        { state: this.state, baseCode: this.base.code, resolveRate: (c, dt) => this.rateFor(c, dt), buildEntry: (e) => this.buildEntry(e), partyBalance: () => -Infinity },
        { ...draft, paid: 0 },
      );
      paid = Math.max(0, preview.total - solarDeposits(this.state, p));
    }
    const invoice = this.postInvoice({ ...draft, paid });
    this.emit({ type: 'solar.saved', project: { ...p, status: 'invoiced', invoiceId: invoice.id, installDate: p.installDate ?? opts.date } });
    return invoice;
  }

  // ───────────── صيدلية مع موردين مستقلين ─────────────

  /** مورّد جديد أو تعديل: بينعمله حساب زبون عند الصيدلية (دين الأدوية اللي بياخدها). */
  saveDealer(d: { id: string; name: string; phone?: string; active?: boolean }): Dealer {
    const existing = this.state.dealers?.[d.id];
    const name = d.name.trim() || fail('اكتب اسم المورّد');
    let partyId = existing?.partyId;
    if (!partyId) {
      partyId = `dealer-${d.id}`;
      this.saveParty({ id: partyId, kind: 'customer', name: `المورّد ${name}`, ...(d.phone ? { phone: d.phone } : {}) });
    } else {
      const p = this.state.parties[partyId];
      if (p) this.saveParty({ ...p, name: `المورّد ${name}`, ...(d.phone ? { phone: d.phone } : {}) });
    }
    const dealer: Dealer = { id: d.id, name, ...(d.phone ? { phone: d.phone } : {}), partyId, active: d.active ?? existing?.active ?? true, createdAt: existing?.createdAt ?? new Date().toISOString() };
    this.emit({ type: 'dealer.saved', dealer });
    return dealer;
  }

  /** حذف مورّد ما إلو حركات (الغلط بالإضافة). اللي إلو حركات بيتوقّف بدل الحذف. */
  deleteDealer(dealerId: string): void {
    this.emit({ type: 'dealer.deleted', dealerId });
  }

  /** سعر الصيدلية للمادة بالعملة الأساسية (للمحاسبة مع المورّد). */
  private pharmacyPrice(itemId: string, date: string): number {
    const it = this.state.items[itemId]!;
    if (it.priceCurrency === this.base.code) return it.price;
    const rate = this.rateFor(it.priceCurrency, date) ?? fail(`لا يوجد سعر صرف لـ ${it.priceCurrency}`);
    return convertMinor(it.price, this.state.currencies[it.priceCurrency]!, this.base, rate);
  }

  /**
   * بيعة المورّد لزبونه بسعر المورّد، المصاري لصندوقه.
   * الأدوية (من بضاعة الصيدلية) بتنسجّل فاتورة مبيع من الصيدلية للمورّد بسعر الصيدلية، دين عليه، والمخزون بينقص.
   * بضاعته الخاصة بتنقص من مخزونه هو بتكلفتها.
   */
  postDealerSale(d: { id?: string; dealerId: string; date: string; lines: { itemId: string; qty: number; price: number }[]; discount?: number; customer?: string }): DealerSale {
    const dealer = this.state.dealers?.[d.dealerId] ?? fail('المورّد غير موجود');
    if (!dealer.active) fail('المورّد موقوف');
    if (!d.lines.length) fail('الفاتورة فاضية');
    const id = d.id ?? newId();
    const own = dealerStock(this.state, dealer.id);
    const need = new Map<string, number>();
    const lines: DealerSaleLine[] = d.lines.map((l) => {
      const it = this.state.items[l.itemId] ?? fail('مادة غير موجودة');
      if (!(l.qty > 0)) fail(`الكمية غير صالحة: ${it.name}`);
      if (it.dealerId && it.dealerId !== dealer.id) fail(`«${it.name}» من بضاعة مورّد تاني`);
      if (it.dealerId) {
        const total = (need.get(it.id) ?? 0) + l.qty;
        need.set(it.id, total);
        const have = own[it.id]?.qty ?? 0;
        if (total > have + 1e-9) fail(`ما بيكفي «${it.name}» ببضاعة المورّد: الموجود ${have}`);
        return { itemId: it.id, name: it.name, qty: l.qty, price: l.price, cost: Math.round(dealerUnitCost(this.state, dealer.id, it.id) * l.qty), own: true };
      }
      return { itemId: it.id, name: it.name, qty: l.qty, price: l.price, cost: Math.round(this.pharmacyPrice(it.id, d.date) * l.qty), own: false };
    });
    const gross = lines.reduce((s, l) => s + Math.round(l.qty * l.price), 0);
    const discount = Math.min(d.discount ?? 0, gross);
    const meds = lines.filter((l) => !l.own);
    let invoiceId: string | undefined;
    if (meds.length) {
      const inv = this.postInvoice({
        kind: 'sale',
        date: d.date,
        partyId: dealer.partyId,
        lines: meds.map((l) => ({ itemId: l.itemId, qty: l.qty, price: Math.round(l.cost / l.qty) })),
        paid: 0,
        notes: `بيع المورّد ${dealer.name} — بسعر الصيدلية`,
        source: { type: 'dealersale', id },
      });
      invoiceId = inv.id;
    }
    const sale: DealerSale = {
      id,
      number: (this.state.counters['dealersale'] ?? 0) + 1,
      dealerId: dealer.id,
      date: d.date,
      lines,
      discount,
      total: gross - discount,
      ...(d.customer?.trim() ? { customer: d.customer.trim() } : {}),
      ...(invoiceId ? { invoiceId } : {}),
      createdAt: new Date().toISOString(),
      createdBy: this.actor,
    };
    this.emit({ type: 'dealersale.posted', sale });
    return sale;
  }

  /** إلغاء بيعة المورّد: فاتورة الصيدلية بتنلغى (الأدوية بترجع والدين بينشال)، وبضاعته بترجع لمخزونه. */
  voidDealerSale(saleId: string, date: string): void {
    const sale = (this.state.dealerSales ?? []).find((s) => s.id === saleId) ?? fail('الفاتورة غير موجودة');
    if (sale.voided) fail('الفاتورة ملغاة من قبل');
    const inv = sale.invoiceId ? this.state.invoices.find((i) => i.id === sale.invoiceId) : undefined;
    if (inv && !inv.voidEntryId) this.voidInvoice(inv.id, date);
    this.emit({ type: 'dealersale.voided', saleId, date, by: this.actor });
  }

  /**
   * حركة بصندوق المورّد. التسديد للصيدلية بيعمل سند قبض عند الصيدلية على حسابه.
   * شراء بضاعته الخاصة: lines بالكمية وتكلفة الوحدة.
   */
  postDealerMove(d: { dealerId: string; date: string; kind: DealerMoveKind; amount?: number; lines?: { itemId: string; qty: number; unitCost: number }[]; note?: string; cashAccountId?: string }): DealerMove {
    const dealer = this.state.dealers?.[d.dealerId] ?? fail('المورّد غير موجود');
    const lines = d.kind === 'purchase' ? (d.lines ?? []).map((l) => ({ itemId: l.itemId, qty: l.qty, cost: Math.round(l.qty * l.unitCost) })) : undefined;
    if (d.kind === 'purchase' && !lines?.length) fail('أضف مادة واحدة عالأقل');
    const amount = lines ? lines.reduce((s, l) => s + l.cost, 0) : (d.amount ?? 0);
    let entryId: string | undefined;
    if (d.kind === 'payment') {
      if (!(amount > 0)) fail('المبلغ لازم يكون أكبر من صفر');
      const entry = this.postVoucher({ kind: 'receipt', date: d.date, amount, partyId: dealer.partyId, memo: `تسديد المورّد ${dealer.name}${d.note ? `: ${d.note}` : ''}`, ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}), createdBy: this.actor });
      entryId = entry.id;
    }
    const move: DealerMove = {
      id: newId(),
      dealerId: dealer.id,
      date: d.date,
      kind: d.kind,
      amount,
      ...(lines ? { lines } : {}),
      ...(d.note?.trim() ? { note: d.note.trim() } : {}),
      ...(entryId ? { entryId } : {}),
      createdAt: new Date().toISOString(),
      createdBy: this.actor,
    };
    this.emit({ type: 'dealermove.posted', move });
    return move;
  }

  voidDealerMove(moveId: string, date: string): void {
    const m = (this.state.dealerMoves ?? []).find((x) => x.id === moveId) ?? fail('الحركة غير موجودة');
    if (m.voided) fail('الحركة ملغاة من قبل');
    if (m.kind === 'purchase') {
      const st = dealerStock(this.state, m.dealerId);
      for (const l of m.lines ?? []) if ((st[l.itemId]?.qty ?? 0) < l.qty - 1e-9) fail(`ما بيصير تلغي الشراء: انباع من «${this.state.items[l.itemId]?.name}»`);
    }
    if (m.entryId && !this.state.voided[m.entryId]) {
      const e = this.state.entries.find((x) => x.id === m.entryId)!;
      this.emit({ type: 'entry.posted', entry: this.reversal(e, date) });
    }
    this.emit({ type: 'dealermove.voided', moveId, date, by: this.actor });
  }

  // ───────────── المطبعة: طلبات الطباعة ─────────────

  savePrintJob(draft: Omit<PrintJob, 'number' | 'deposits' | 'materialsAdjustmentId' | 'invoiceId'> & { number?: number }): PrintJob {
    const existing = this.state.printJobs?.[draft.id];
    if (existing?.invoiceId) fail('الطلب مفوتر؛ ألغِ الفاتورة أولاً لتعديله');
    if (draft.status === 'invoiced') fail('استخدم «فوترة» لإصدار فاتورة الطلب');
    const paid = existing ? printJobDeposits(this.state, existing) : 0;
    if (existing && existing.status !== 'cancelled' && draft.status === 'cancelled' && paid > 0) fail('على الطلب عربون؛ رجّعه (ألغِ سند القبض) قبل إلغاء الطلب');
    if (paid > 0 && (draft.currency !== existing!.currency || draft.partyId !== existing!.partyId)) fail('على الطلب عربون؛ ما بيصير تغيّر الزبون أو العملة');
    const job: PrintJob = {
      ...draft,
      extras: draft.extras ?? [],
      number: existing?.number ?? (this.state.counters['printjob'] ?? 0) + 1,
      deposits: existing?.deposits ?? [],
      ...(existing?.materialsAdjustmentId ? { materialsAdjustmentId: existing.materialsAdjustmentId } : {}),
    };
    this.emit({ type: 'printjob.saved', job });
    return job;
  }

  /** عربون أو دفعة على طلب الطباعة: سند قبض على حساب الزبون. */
  addPrintDeposit(jobId: string, d: { date: string; amount: number; cashAccountId?: string; rate?: number }): PrintJob {
    const j = this.state.printJobs?.[jobId] ?? fail('الطلب غير موجود');
    if (j.invoiceId || j.status === 'cancelled') fail('ما بيصير عربون على طلب مفوتر أو ملغى');
    const entry = this.postVoucher({
      kind: 'receipt',
      date: d.date,
      amount: d.amount,
      currency: j.currency,
      partyId: j.partyId,
      memo: `عربون طلب طباعة رقم ${j.number}${j.title ? ` (${j.title})` : ''}`,
      ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}),
      ...(d.rate ? { rate: d.rate } : {}),
      createdBy: this.actor,
    });
    const job: PrintJob = { ...j, deposits: [...j.deposits, { entryId: entry.id, amount: d.amount, date: d.date }] };
    this.emit({ type: 'printjob.saved', job });
    return job;
  }

  /** فوترة الطلب: فاتورة مبيع بالبنود، العربون بينخصم من المطلوب، والمواد (فلكس، ورق) بتنصرف من المخزون مرة وحدة. */
  deliverPrintJob(jobId: string, opts: TailorDeliverOptions): Invoice {
    const j = this.state.printJobs?.[jobId] ?? fail('الطلب غير موجود');
    if (j.invoiceId) fail('الطلب مفوتر من قبل');
    if (j.status === 'cancelled') fail('الطلب ملغى');
    const lines = printJobToInvoiceLines(j);
    if (!lines.length) fail('الطلب فاضي');
    const t = printJobTotals(j);
    const discount = (opts.discount ?? 0) + t.discount;
    const draft: InvoiceDraft = {
      kind: 'sale',
      date: opts.date,
      partyId: j.partyId,
      currency: j.currency,
      lines,
      ...(opts.rate ? { rate: opts.rate } : {}),
      ...(discount ? { discount } : {}),
      ...(opts.taxIds ? { taxIds: opts.taxIds } : {}),
      ...(opts.cashAccountId ? { cashAccountId: opts.cashAccountId } : {}),
      notes: `طلب طباعة رقم ${j.number}${j.title ? ` — ${j.title}` : ''}`,
      source: { type: 'printjob', id: j.id },
    };
    let paid = opts.paid;
    if (paid === undefined) {
      const { invoice: preview } = buildInvoice(
        { state: this.state, baseCode: this.base.code, resolveRate: (c, dt) => this.rateFor(c, dt), buildEntry: (e) => this.buildEntry(e), partyBalance: () => -Infinity },
        { ...draft, paid: 0 },
      );
      paid = Math.max(0, preview.total - printJobDeposits(this.state, j));
    }
    // المواد (فلكس، ورق) بتنصرف مرة وحدة. منتأكد إنها بتكفي قبل الفاتورة حتى ما تنعمل وحدة بدون التانية
    let materialsAdjustmentId = j.materialsAdjustmentId;
    const mats = new Map<string, number>();
    if (!materialsAdjustmentId) for (const l of j.lines) if (l.material) mats.set(l.material.itemId, (mats.get(l.material.itemId) ?? 0) + l.material.qty);
    const wh = Object.keys(this.state.warehouses)[0] ?? 'main';
    if (!this.state.info?.allowNegativeStock)
      for (const [itemId, qty] of mats) {
        const have = this.state.stock[itemId]?.qty[wh] ?? 0;
        if (qty > have + 1e-9) fail(`ما بيكفي «${this.state.items[itemId]?.name}» بالمخزون: المطلوب ${qty} والموجود ${have}`);
      }
    const invoice = this.postInvoice({ ...draft, paid });
    if (mats.size) {
      const adj = this.adjustStock({ kind: 'consumption', date: opts.date, warehouseId: wh, lines: [...mats].map(([itemId, qty]) => ({ itemId, qty })), memo: `مواد طلب طباعة رقم ${j.number}` });
      materialsAdjustmentId = adj.id;
    }
    this.emit({ type: 'printjob.saved', job: { ...j, status: 'invoiced', invoiceId: invoice.id, ...(materialsAdjustmentId ? { materialsAdjustmentId } : {}) } });
    return invoice;
  }

  // ───────────── النقل والتخليص الجمركي ─────────────

  saveShipment(draft: Omit<Shipment, 'number' | 'invoiceId'> & { number?: number }): Shipment {
    const existing = this.state.shipments?.[draft.id];
    if (existing?.invoiceId) fail('الشحنة مفوترة؛ ألغِ الفاتورة أولاً لتعديلها');
    if (draft.status === 'invoiced') fail('استخدم «فوترة» لإصدار فاتورة الشحنة');
    const shipment: Shipment = {
      ...draft,
      charges: draft.charges ?? [],
      costs: draft.costs ?? [],
      number: existing?.number ?? (this.state.counters['shipment'] ?? 0) + 1,
    };
    this.emit({ type: 'shipment.saved', shipment });
    return shipment;
  }

  /** فاتورة الشحنة: بنود الأجور كخدمات، وتفاصيل السائق والسيارة والوجهة بالملاحظات والفاتورة. */
  invoiceShipment(id: string, opts: { date: string; paid?: number; cashAccountId?: string; rate?: number }): Invoice {
    const s = this.state.shipments?.[id] ?? fail('الشحنة غير موجودة');
    if (s.invoiceId) fail('الشحنة مفوترة من قبل');
    if (s.status === 'cancelled') fail('الشحنة ملغاة');
    const lines = s.charges.filter((c) => c.amount > 0).map((c) => ({ description: c.description, qty: 1, price: c.amount }));
    if (!lines.length) fail('ضيف بنود الأجور أول (أجار سيارة، تخليص...)');
    const invoice = this.postInvoice({
      kind: 'sale',
      date: opts.date,
      partyId: s.partyId,
      currency: s.currency,
      lines,
      paid: opts.paid ?? 0,
      ...(opts.rate ? { rate: opts.rate } : {}),
      ...(opts.cashAccountId ? { cashAccountId: opts.cashAccountId } : {}),
      notes: shipmentSummary(s),
      source: { type: 'shipment', id: s.id },
    });
    this.emit({ type: 'shipment.saved', shipment: { ...s, status: 'invoiced', invoiceId: invoice.id } });
    return invoice;
  }

  // ───────────── منشرة الحجر ─────────────

  /** مادة «كتل حجر خام» بالمتر المكعب (بتنعمل أول مرة). */
  private stoneBlockItem(): string {
    const found = this.state.items['stone-blocks'];
    if (found) return found.id;
    const taken = new Set(Object.values(this.state.items).filter((i) => !i.archived).map((i) => i.code));
    let code = 'BLOCK';
    for (let n = 2; taken.has(code); n++) code = `BLOCK-${n}`;
    this.saveItem({ id: 'stone-blocks', code, name: 'كتل حجر خام', kind: 'stock', unit: 'م³', category: 'كتل خام', price: 0, priceCurrency: this.base.code });
    return 'stone-blocks';
  }

  /** شراء كتلة: بتنسجّل بأبعادها وحجمها، وبتدخل المخزون بفاتورة شراء (سعر المتر المكعب). */
  addStoneBlock(d: {
    date: string;
    partyId?: string;
    stone: string;
    quarry?: string;
    length: number;
    width: number;
    height: number;
    volume?: number; // إذا الحجم بالفاتورة غير الأبعاد
    pricePerM3: number;
    currency?: string;
    rate?: number;
    paid?: number;
    cashAccountId?: string;
    notes?: string;
  }): StoneBlock {
    const volume = Math.round((d.volume ?? d.length * d.width * d.height) * 1000) / 1000;
    if (!(volume > 0)) fail('اكتب أبعاد الكتلة أو حجمها');
    if (!Number.isSafeInteger(d.pricePerM3) || d.pricePerM3 <= 0) fail('اكتب سعر المتر المكعب');
    const itemId = this.stoneBlockItem();
    const id = newId();
    const number = (this.state.counters['stoneblock'] ?? 0) + 1;
    const total = Math.round(volume * d.pricePerM3);
    const invoice = this.postInvoice({
      kind: 'purchase',
      date: d.date,
      ...(d.partyId ? { partyId: d.partyId } : {}),
      ...(d.currency ? { currency: d.currency } : {}),
      ...(d.rate ? { rate: d.rate } : {}),
      lines: [{ itemId, qty: volume, price: d.pricePerM3, description: `كتلة ${d.stone} رقم ${number} (${volume} م³)` }],
      paid: d.paid ?? (d.partyId ? 0 : total),
      ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}),
      notes: `كتلة رقم ${number} — ${d.stone}${d.quarry ? ` — ${d.quarry}` : ''}`,
      source: { type: 'stoneblock', id },
    });
    const block: StoneBlock = {
      id,
      number,
      date: d.date,
      ...(d.partyId ? { partyId: d.partyId } : {}),
      stone: d.stone.trim(),
      ...(d.quarry?.trim() ? { quarry: d.quarry.trim() } : {}),
      length: d.length,
      width: d.width,
      height: d.height,
      volume,
      itemId,
      purchaseInvoiceId: invoice.id,
      cuts: [],
      ...(d.notes?.trim() ? { notes: d.notes.trim() } : {}),
    };
    this.emit({ type: 'stoneblock.saved', block });
    return block;
  }

  /**
   * قص من الكتلة: عملية إنتاج بتصرف حجم من الكتل الخام وبتدخل الألواح والبلاط بالمخزون بتكلفتها
   * (التكلفة بتتوزع حسب حجم كل منتج إذا انكتب، وإلا حسب الكمية). close: الكتلة خلصت، والباقي هدر بينحسب عالمنتجات.
   */
  cutStoneBlock(blockId: string, d: { date: string; volume?: number; outputs: { itemId: string; qty: number; weight?: number }[]; close?: boolean; memo?: string; warehouseId?: string }): StoneBlock {
    const b = this.state.stoneBlocks?.[blockId] ?? fail('الكتلة غير موجودة');
    if (b.closed) fail('الكتلة خالصة');
    const { left } = stoneBlockUsage(b);
    const volume = d.close ? left : Math.round((d.volume ?? left) * 1000) / 1000;
    if (!(volume > 0)) fail('ما بقي شي من الكتلة');
    if (volume > left + 1e-6) fail(`الباقي من الكتلة ${left} م³ بس`);
    const production = this.postProduction({
      date: d.date,
      ...(d.warehouseId ? { warehouseId: d.warehouseId } : {}),
      inputs: [{ itemId: b.itemId, qty: volume }],
      outputs: d.outputs,
      memo: d.memo?.trim() || `قص الكتلة رقم ${b.number} (${b.stone})`,
    });
    const cuts = [...b.cuts, { productionId: production.id, date: d.date, volume }];
    const block: StoneBlock = { ...b, cuts, ...(d.close || left - volume < 0.001 ? { closed: true } : {}) };
    this.emit({ type: 'stoneblock.saved', block });
    return block;
  }

  // ───────────── توزيع الفروج: تسعيرة اليوم والقطعيات ─────────────

  /**
   * تسعيرة اليوم: بتغيّر سعر المستهلك والجملة لكل صنف دفعة وحدة، وبتنحفظ بتاريخها لنرجع نشوف أسعار كل يوم.
   * prices: سعر المستهلك (price) والجملة (wholesale) بأصغر وحدة من عملة المادة.
   */
  savePriceBoard(date: string, prices: Record<string, { price: number; wholesale?: number }>): PriceBoard {
    const board: PriceBoard = { date, prices, by: this.actor, at: new Date().toISOString() };
    this.emit({ type: 'priceboard.saved', board });
    for (const [id, p] of Object.entries(prices)) {
      const item = this.state.items[id]!;
      const wholesale = p.wholesale || undefined;
      if (item.price === p.price && (item.wholesalePrice || undefined) === wholesale) continue;
      const { wholesalePrice: _w, ...rest } = item;
      this.emit({ type: 'item.saved', item: { ...rest, price: p.price, ...(wholesale ? { wholesalePrice: wholesale } : {}) } });
    }
    return board;
  }

  /** بيضيف قطعيات الفروج المعتادة (فروج، وردة، جناح، شرحات...) اللي مش موجودة، بالكيلو. */
  addPoultryCuts(): number {
    const names = new Set(Object.values(this.state.items).filter((i) => !i.archived).map((i) => i.name.trim()));
    const codes = new Set(Object.values(this.state.items).filter((i) => !i.archived).map((i) => i.code));
    const currency = this.state.info?.baseCurrency ?? 'SYP';
    let n = 0;
    POULTRY_CUTS.forEach((c, i) => {
      if (names.has(c.name) || this.state.items[c.id]) return;
      let code = `D${String(i + 1).padStart(2, '0')}`;
      while (codes.has(code)) code += '1';
      codes.add(code);
      this.emit({ type: 'item.saved', item: { id: c.id, code, name: c.name, kind: 'stock', unit: 'كيلو', price: 0, priceCurrency: currency, category: c.category } });
      n++;
    });
    return n;
  }

  /** تعبئة شركة فاضية ببيانات تجريبية للعرض. */
  loadDemoData(): void {
    loadDemo(this);
  }

  // ───────────── التقسيط ─────────────

  /** خطة أقساط: المبلغ المقسّط + زيادة التقسيط (إيراد) موزّع على أقساط. */
  createInstallmentPlan(d: InstallmentDraft): InstallmentPlan {
    const party = this.state.parties[d.partyId] ?? fail('الزبون غير موجود');
    if (!(d.principal > 0)) fail('اكتب المبلغ المقسّط');
    const currency = d.currency ?? this.base.code;
    if (d.invoiceId) {
      const inv = this.state.invoices.find((i) => i.id === d.invoiceId) ?? fail('الفاتورة غير موجودة');
      if (inv.voidEntryId) fail('الفاتورة ملغاة');
      if (inv.partyId !== d.partyId) fail('الفاتورة لزبون تاني');
      if (Object.values(this.state.installments).some((p) => p.invoiceId === inv.id && p.status !== 'cancelled')) fail('على الفاتورة خطة أقساط مسبقاً');
      if (d.principal > inv.total - inv.paid) fail('المبلغ المقسّط أكبر من الباقي على الفاتورة');
    }
    const markup = d.markup ?? Math.round((d.principal * (d.markupPercent ?? 0)) / 100);
    const number = (this.state.counters['installment'] ?? 0) + 1;
    let markupEntryId: string | undefined;
    if (markup > 0) {
      const entry = this.postEntry({
        date: d.date,
        memo: `زيادة تقسيط — خطة رقم ${number} — ${party.name}`,
        lines: [
          { accountId: SYSTEM_ACCOUNTS.customers, debit: markup, currency, partyId: party.id },
          { accountId: SYSTEM_ACCOUNTS.serviceRevenue, credit: markup, currency },
        ],
        source: { type: 'installment', id: newId() },
        createdBy: this.actor,
      });
      markupEntryId = entry.id;
    }
    const plan: InstallmentPlan = {
      id: d.id ?? newId(),
      number,
      partyId: party.id,
      date: d.date,
      currency,
      ...(d.invoiceId ? { invoiceId: d.invoiceId } : {}),
      principal: d.principal,
      markup,
      ...(markupEntryId ? { markupEntryId } : {}),
      schedule: d.schedule ?? buildSchedule(d.principal + markup, d.count ?? 1, d.firstDue ?? d.date, d.everyMonths ?? 1),
      payments: [],
      ...(d.guarantor ? { guarantor: d.guarantor } : {}),
      ...(d.guarantorPhone ? { guarantorPhone: d.guarantorPhone } : {}),
      ...(d.notes ? { notes: d.notes } : {}),
      status: 'active',
    };
    this.emit({ type: 'installment.saved', plan });
    return plan;
  }

  /** قبض قسط (أو أكثر): سند قبض على حساب الزبون، وبيتوزع على الأقساط بالترتيب. */
  collectInstallment(planId: string, p: { date: string; amount: number; cashAccountId?: string }): InstallmentPlan {
    const plan = this.state.installments[planId] ?? fail('الخطة غير موجودة');
    if (plan.status !== 'active') fail('الخطة مو فعّالة');
    const st = installmentState(this.state, plan, p.date);
    if (p.amount > st.remaining) fail(`الباقي على الخطة ${(st.remaining / 100).toLocaleString('en')} فقط`);
    const entry = this.postVoucher({
      kind: 'receipt',
      date: p.date,
      amount: p.amount,
      currency: plan.currency,
      partyId: plan.partyId,
      memo: `قسط — خطة تقسيط رقم ${plan.number}`,
      ...(p.cashAccountId ? { cashAccountId: p.cashAccountId } : {}),
      createdBy: this.actor,
    });
    const next: InstallmentPlan = { ...plan, payments: [...plan.payments, { entryId: entry.id, date: p.date, amount: p.amount }] };
    if (installmentState(this.state, next, p.date).remaining === 0) next.status = 'done';
    this.emit({ type: 'installment.saved', plan: next });
    return next;
  }

  /** إلغاء خطة ما انقبض منها شي: بترجع زيادة التقسيط. */
  cancelInstallmentPlan(planId: string, date: string): InstallmentPlan {
    const plan = this.state.installments[planId] ?? fail('الخطة غير موجودة');
    if (plan.payments.some((p) => !this.state.voided[p.entryId])) fail('على الخطة أقساط مقبوضة؛ ألغِ سنداتها أولاً');
    if (plan.markupEntryId && !this.state.voided[plan.markupEntryId]) {
      const original = this.state.entries.find((e) => e.id === plan.markupEntryId) ?? fail('قيد الزيادة غير موجود');
      this.emit({ type: 'entry.posted', entry: this.reversal(original, date) });
    }
    const next: InstallmentPlan = { ...plan, status: 'cancelled' };
    this.emit({ type: 'installment.saved', plan: next });
    return next;
  }

  // ───────────── الاستبدال (جهاز مستعمل مقابل جديد) ─────────────

  /** شراء الجهاز القديم من الزبون وبيعه الجديد بنفس العملية، والفرق نقداً. */
  tradeIn(d: TradeInDraft): { sale: Invoice; purchase: Invoice; entry?: JournalEntry } {
    const party = this.state.parties[d.partyId] ?? fail('اختار الزبون');
    if (!d.sale.length || !d.tradeIn.length) fail('حدد الجهاز الجديد والجهاز القديم');
    // الزبون صار كمان مورّد للجهاز المستعمل
    if (party.kind === 'customer') this.emit({ type: 'party.saved', party: { ...party, kind: 'both' } });
    const currency = d.currency ?? this.base.code;
    const common = { date: d.date, partyId: d.partyId, currency, ...(d.rate ? { rate: d.rate } : {}), ...(d.warehouseId ? { warehouseId: d.warehouseId } : {}) };
    const purchase = this.postInvoice({ ...common, kind: 'purchase', lines: d.tradeIn, paid: 0, notes: 'جهاز مستعمل مستلم بالاستبدال' });
    const sale = this.postInvoice({ ...common, kind: 'sale', lines: d.sale, paid: 0, notes: `بيع مع استبدال — مقابل فاتورة شراء رقم ${purchase.number}` });
    let entry: JournalEntry | undefined;
    if (d.received) {
      entry = this.postVoucher({
        kind: d.received > 0 ? 'receipt' : 'payment',
        date: d.date,
        amount: Math.abs(d.received),
        currency,
        partyId: d.partyId,
        memo: `فرق استبدال — مبيع ${sale.number} / شراء ${purchase.number}`,
        ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}),
        createdBy: this.actor,
      });
    }
    return { sale, purchase, ...(entry ? { entry } : {}) };
  }

  // ───────────── الأجهزة المستعملة ─────────────

  /**
   * شراء جهاز مستعمل من زبون: كل جهاز مادة لحالو (`used`) فتكلفتو وربحو مظبوطين،
   * وما بيطلع بالمواد ولا نقطة البيع. فاتورة شراء نقدية من الصندوق اللي بينختار.
   */
  buyUsedDevice(d: UsedDeviceDraft): { item: Item; invoice: Invoice } {
    const model = (d.model ?? '').trim() || fail('اكتب موديل الجهاز');
    if (!(d.cost > 0)) fail('اكتب سعر الشراء');
    const serial = (d.serial ?? '').trim();
    const currency = d.currency ?? this.base.code;
    const used = Object.values(this.state.items).filter((i) => i.used).length;
    const codes = new Set(Object.values(this.state.items).map((i) => i.code));
    let n = used + 1;
    while (codes.has(`U${n}`)) n++;
    const attributes: Record<string, string> = {};
    if (d.condition?.trim()) attributes['الحالة'] = d.condition.trim();
    if (d.seller?.trim()) attributes['البايع'] = d.seller.trim();
    if (d.phone?.trim()) attributes['هاتف البايع'] = d.phone.trim();
    const item: Item = {
      id: newId(),
      code: `U${n}`,
      name: model,
      kind: 'stock',
      unit: 'قطعة',
      price: d.price && d.price > 0 ? d.price : 0,
      priceCurrency: currency,
      category: 'أجهزة مستعملة',
      used: true,
      ...(serial ? { trackSerial: true } : {}),
      ...(Object.keys(attributes).length ? { attributes } : {}),
    };
    this.saveItem(item);
    const notes = ['شراء جهاز مستعمل', d.seller?.trim() ? `من ${d.seller.trim()}` : '', d.notes?.trim() ?? ''].filter(Boolean).join(' — ');
    const invoice = this.postInvoice({
      kind: 'purchase',
      date: d.date,
      partyId: d.partyId ?? null,
      currency,
      ...(d.rate ? { rate: d.rate } : {}),
      ...(d.warehouseId ? { warehouseId: d.warehouseId } : {}),
      ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}),
      lines: [{ itemId: item.id, qty: 1, price: d.cost, ...(serial ? { serials: [serial] } : {}) }],
      paid: d.cost,
      notes,
      createdBy: this.actor,
    });
    return { item, invoice };
  }

  // ───────────── ورشة الإنتاج ─────────────

  /** استلام أتواب قماش من زبون بسند واحد. */
  receiveRolls(input: { partyId: string; date: string; unit?: LengthUnit; rolls: (Omit<FabricRoll, 'id' | 'partyId' | 'date' | 'receiptNo' | 'returns' | 'unit'> & { unit?: LengthUnit })[] }): FabricRoll[] {
    const receiptNo = (this.state.counters['rollReceipt'] ?? 0) + 1;
    const rolls: FabricRoll[] = input.rolls.map((r) => ({
      ...r,
      unit: r.unit ?? input.unit ?? 'm',
      code: r.code.trim(),
      fabric: r.fabric.trim(),
      id: newId(),
      partyId: input.partyId,
      date: input.date,
      receiptNo,
      returns: [],
    }));
    this.emit({ type: 'rolls.saved', rolls });
    return rolls;
  }

  /** تعديل بيانات توب (الرقم، النوع، اللون، الطول...). */
  updateRoll(roll: Omit<FabricRoll, 'returns' | 'receiptNo' | 'partyId'>): FabricRoll {
    const prev = this.state.rolls[roll.id] ?? fail('التوب غير موجود');
    const next: FabricRoll = { ...prev, ...roll, code: roll.code.trim(), fabric: roll.fabric.trim(), partyId: prev.partyId, receiptNo: prev.receiptNo, returns: prev.returns };
    this.emit({ type: 'rolls.saved', rolls: [next] });
    return next;
  }

  /** إرجاع بواقي توب للزبون. بدون طول = كل الباقي. */
  returnRoll(rollId: string, opts: { date: string; length?: number; note?: string }): FabricRoll {
    const roll = this.state.rolls[rollId] ?? fail('التوب غير موجود');
    const left = rollRemaining(this.state, roll);
    const length = opts.length ?? left;
    if (!(length > 0)) fail('ما في باقي بهالتوب');
    if (length > left) fail(`الباقي بالتوب ${(left / 100).toLocaleString('en')} ${UNIT_NAMES[roll.unit]} فقط`);
    const next: FabricRoll = { ...roll, returns: [...roll.returns, { date: opts.date, length, ...(opts.note ? { note: opts.note } : {}) }] };
    this.emit({ type: 'rolls.saved', rolls: [next] });
    return next;
  }

  saveWorkOrder(draft: WorkOrderDraft): WorkOrder {
    const prev = this.state.workOrders[draft.id];
    const order: WorkOrder = {
      ...draft,
      number: prev?.number ?? (this.state.counters['workorder'] ?? 0) + 1,
      cuts: prev?.cuts ?? [],
      stages: prev?.stages ?? [],
      expenses: prev?.expenses ?? [],
      deliveries: prev?.deliveries ?? [],
    };
    if (prev) {
      const p = workOrderProgress(this.state, prev);
      for (const z of prev.sizes) if (!order.sizes.includes(z) && ((p.cutBySize[z] ?? 0) > 0 || (p.deliveredBySize[z] ?? 0) > 0)) fail(`النمرة ${z} عليها قص؛ ما فيك تشيلها`);
    }
    if (order.status === 'cancelled' && order.deliveries.some((d) => d.invoiceId)) fail('على الطلبية تسليمات مفوترة');
    this.emit({ type: 'workorder.saved', order });
    return order;
  }

  private workOrder(id: string): WorkOrder {
    const o = this.state.workOrders[id] ?? fail('الطلبية غير موجودة');
    if (o.status === 'cancelled') fail('الطلبية ملغاة');
    return o;
  }

  /** تسجيل مدّ وقص: كم مدة أعطى كل توب وكم انقص منه، وعدد القطع لكل نمرة. */
  addCut(orderId: string, cut: Omit<WorkCut, 'id'>): WorkOrder {
    const o = this.workOrder(orderId);
    if (piecesTotal(cut.pieces) <= 0) fail('اكتب عدد القطع المقصوصة');
    if (cut.rolls.length === 0) fail('اختار التوب اللي انمدّ');
    const order: WorkOrder = { ...o, cuts: [...o.cuts, { ...cut, id: newId() }] };
    this.emit({ type: 'workorder.saved', order });
    return order;
  }

  removeCut(orderId: string, cutId: string): WorkOrder {
    const o = this.state.workOrders[orderId] ?? fail('الطلبية غير موجودة');
    const order: WorkOrder = { ...o, cuts: o.cuts.filter((c) => c.id !== cutId) };
    this.emit({ type: 'workorder.saved', order });
    return order;
  }

  /** حركة مرحلة: دخل الخياطة، خلص، أو تالف. */
  addStage(orderId: string, stage: Omit<WorkStage, 'id'>): WorkOrder {
    const o = this.workOrder(orderId);
    if (piecesTotal(stage.pieces) <= 0) fail('اكتب عدد القطع');
    const order: WorkOrder = { ...o, stages: [...o.stages, { ...stage, id: newId() }] };
    this.emit({ type: 'workorder.saved', order });
    return order;
  }

  removeStage(orderId: string, stageId: string): WorkOrder {
    const o = this.state.workOrders[orderId] ?? fail('الطلبية غير موجودة');
    const order: WorkOrder = { ...o, stages: o.stages.filter((s) => s.id !== stageId) };
    this.emit({ type: 'workorder.saved', order });
    return order;
  }

  /** مصروف على الطلبية: سند دفع من الصندوق، على حساب الزبون (زيادة عليه) أو على الورشة. */
  addWorkExpense(orderId: string, e: { date: string; kind: string; description?: string; amount: number; billTo: 'customer' | 'workshop'; cashAccountId?: string }): WorkOrder {
    const o = this.workOrder(orderId);
    if (!e.kind.trim()) fail('اكتب نوع المصروف');
    const entry = this.postVoucher({
      kind: 'payment',
      date: e.date,
      amount: e.amount,
      currency: o.currency,
      ...(e.billTo === 'customer' ? { partyId: o.partyId } : { accountId: SYSTEM_ACCOUNTS.consumption }),
      memo: `${e.kind}${e.description ? ` — ${e.description}` : ''} (طلبية إنتاج ${o.number}${e.billTo === 'customer' ? '، على الزبون' : ''})`,
      ...(e.cashAccountId ? { cashAccountId: e.cashAccountId } : {}),
      createdBy: this.actor,
    });
    const fresh = this.state.workOrders[orderId]!;
    const order: WorkOrder = {
      ...fresh,
      expenses: [...fresh.expenses, { id: newId(), date: e.date, kind: e.kind.trim(), ...(e.description ? { description: e.description } : {}), amount: e.amount, billTo: e.billTo, entryId: entry.id }],
    };
    this.emit({ type: 'workorder.saved', order });
    return order;
  }

  // ───────────── معمل الحطب ─────────────

  /** إلغاء قيد تبع الحمولة (الشراء أو تسكيرها): بنفس طريقة القيد العكسي. */
  private voidWoodEntry(entryId: string, date: string): void {
    const original = this.state.entries.find((e) => e.id === entryId) ?? fail('القيد غير موجود');
    this.emit({ type: 'entry.posted', entry: this.reversal(original, date) });
  }

  // ───────────── نقل الحمولات بالوزن ─────────────

  /** حساب أجرة النقل: «نقل ومواصلات» إذا موجود، وإلا مصاريف متفرقة. */
  private freightAccount(): string {
    const a = this.state.accounts['5206'];
    return a && !a.isGroup && !a.archived && a.type === 'expense' ? a.id : SYSTEM_ACCOUNTS.miscExpenses;
  }

  /**
   * حمولة سيارة بالوزن: فاتورة شراء من المورد وفاتورة مبيع للعميل لنفس المادة ونفس الوزن،
   * والدين على المورد والعميل (إلا إذا انكتب مدفوع)، وأجرة النقل من الصندوق أو على حساب السائق.
   */
  postHaul(d: HaulDraft, opts: { number?: number; id?: string } = {}): Haul {
    const item = this.state.items[d.itemId] ?? fail('اختار المادة');
    if (item.kind !== 'stock') fail('المادة لازم تكون مادة مخزنية');
    if (!(d.qty > 0) || !Number.isFinite(d.qty)) fail('اكتب الوزن الصافي');
    if (!(d.buyPrice > 0) || !Number.isFinite(d.buyPrice)) fail('اكتب سعر الشراء');
    if (!(d.sellPrice > 0) || !Number.isFinite(d.sellPrice)) fail('اكتب سعر المبيع');
    const supplier = d.supplierId ? (this.state.parties[d.supplierId] ?? fail('المورد غير موجود')) : null;
    const customer = d.customerId ? (this.state.parties[d.customerId] ?? fail('العميل غير موجود')) : null;
    const carrier = d.freightPartyId ? (this.state.parties[d.freightPartyId] ?? fail('السائق غير موجود')) : null;
    const freight = d.freight ?? 0;
    if (!Number.isSafeInteger(freight) || freight < 0) fail('أجرة النقل مش رقم صحيح');
    const currency = d.currency ?? this.base.code;
    if (!this.state.currencies[currency]) fail('العملة غير معروفة');
    const id = opts.id ?? newId();
    const number = opts.number ?? (this.state.counters['haul'] ?? 0) + 1;
    const clean = (t?: string) => t?.trim() || undefined;
    const vehicle = clean(d.vehicle);
    const ticket = clean(d.ticket);
    const label = `حمولة رقم ${number}${vehicle ? ` — سيارة ${vehicle}` : ''}${ticket ? ` — قبان ${ticket}` : ''}`;
    const common = { date: d.date, currency, ...(d.rate ? { rate: d.rate } : {}), ...(d.warehouseId ? { warehouseId: d.warehouseId } : {}), ...(ticket ? { ref: ticket } : {}), notes: label, source: { type: 'haul', id } };
    const paidOf = (has: boolean, paid: number | undefined, total: number) => (has ? { paid: Math.max(0, Math.min(total, paid ?? 0)) } : {});
    const lineTotal = (price: number) => Math.round(d.qty * price);
    const purchase = this.postInvoice({
      kind: 'purchase',
      ...common,
      ...(supplier ? { partyId: supplier.id } : {}),
      lines: [{ itemId: item.id, qty: d.qty, price: d.buyPrice }],
      ...paidOf(!!supplier, d.supplierPaid, lineTotal(d.buyPrice)),
      ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}),
    });
    const sale = this.postInvoice({
      kind: 'sale',
      ...common,
      ...(customer ? { partyId: customer.id } : {}),
      lines: [{ itemId: item.id, qty: d.qty, price: d.sellPrice }],
      ...paidOf(!!customer, d.customerPaid, lineTotal(d.sellPrice)),
      ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}),
    });
    let freightEntryId: string | undefined;
    if (freight > 0) {
      const fx = { currency, ...(d.rate ? { rate: d.rate } : {}) };
      const memo = `أجرة نقل ${label}`;
      freightEntryId = carrier
        ? this.postEntry({
            date: d.date,
            memo,
            lines: [
              { accountId: this.freightAccount(), debit: freight, ...fx },
              { accountId: SYSTEM_ACCOUNTS.suppliers, credit: freight, partyId: carrier.id, ...fx },
            ],
            source: { type: 'haul', id },
          }).id
        : this.postVoucher({ kind: 'payment', date: d.date, amount: freight, ...fx, accountId: this.freightAccount(), ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}), memo, createdBy: this.actor }).id;
    }
    const haul: Haul = {
      id,
      number,
      date: d.date,
      itemId: item.id,
      qty: d.qty,
      ...(d.gross! > 0 ? { gross: d.gross } : {}),
      ...(d.tare! >= 0 && d.gross! > 0 ? { tare: d.tare } : {}),
      ...(vehicle ? { vehicle } : {}),
      ...(clean(d.driver) ? { driver: clean(d.driver) } : {}),
      ...(ticket ? { ticket } : {}),
      currency,
      ...(supplier ? { supplierId: supplier.id } : {}),
      buyPrice: d.buyPrice,
      ...(customer ? { customerId: customer.id } : {}),
      sellPrice: d.sellPrice,
      purchaseId: purchase.id,
      saleId: sale.id,
      ...(freight > 0 ? { freight } : {}),
      ...(carrier && freight > 0 ? { freightPartyId: carrier.id } : {}),
      ...(freightEntryId ? { freightEntryId } : {}),
      status: 'active',
      ...(clean(d.notes) ? { notes: clean(d.notes) } : {}),
      createdAt: new Date().toISOString(),
    };
    this.emit({ type: 'haul.saved', haul });
    return haul;
  }

  /** إلغاء حمولة: فاتورة المبيع والشراء وأجرة النقل بينلغوا، والحمولة بتضل ظاهرة «ملغاة». */
  cancelHaul(id: string, date: string): Haul {
    const h = this.state.hauls?.[id] ?? fail('الحمولة غير موجودة');
    if (h.status === 'cancelled') return h;
    for (const invId of [h.saleId, h.purchaseId]) {
      const inv = this.state.invoices.find((i) => i.id === invId);
      if (inv && !inv.voidEntryId && !inv.deleted) this.voidInvoice(invId, date);
    }
    if (h.freightEntryId && !this.state.voided[h.freightEntryId]) this.voidEntry(h.freightEntryId, date);
    const next: Haul = { ...this.state.hauls![id]!, status: 'cancelled' };
    this.emit({ type: 'haul.saved', haul: next });
    return next;
  }

  /** تعديل حمولة: بتنلغى القديمة وبتنسجّل الجديدة بنفس الرقم (بعد ما تنجرّب). */
  editHaul(id: string, d: HaulDraft): Haul {
    const h = this.state.hauls?.[id] ?? fail('الحمولة غير موجودة');
    if (h.status === 'cancelled') fail('الحمولة ملغاة');
    const voidDate = d.date < h.date ? h.date : d.date;
    const trial = this.trialCopy();
    trial.cancelHaul(id, voidDate);
    trial.postHaul(d, { number: h.number, id });
    this.cancelHaul(id, voidDate);
    return this.postHaul(d, { number: h.number, id });
  }

  /** شراء حمولة حطب بالقيمة: بتدخل المخزون بقيمتها، وبتنسجّل دين للمورد (أو من الصندوق إذا ما في مورد). */
  buyWoodLot(d: { date: string; title: string; cost: number; supplierId?: string; paid?: number; cashAccountId?: string; notes?: string }): WoodLot {
    if (!d.title?.trim()) fail('اكتب نوع الحطب');
    if (!Number.isSafeInteger(d.cost) || d.cost <= 0) fail('اكتب قيمة الحمولة');
    const paid = d.supplierId ? Math.max(0, Math.min(d.cost, d.paid ?? 0)) : d.cost;
    const number = (this.state.counters['woodlot'] ?? 0) + 1;
    const supplier = d.supplierId ? (this.state.parties[d.supplierId] ?? fail('المورد غير موجود')) : null;
    const memo = `حمولة حطب رقم ${number}: ${d.title.trim()}${supplier ? ` — ${supplier.name}` : ''}`;
    const id = newId();
    const purchase = this.postEntry({
      date: d.date,
      memo,
      lines: [
        { accountId: SYSTEM_ACCOUNTS.inventory, debit: d.cost },
        supplier ? { accountId: SYSTEM_ACCOUNTS.suppliers, credit: d.cost, partyId: supplier.id } : { accountId: d.cashAccountId ?? cashAccountFor(this.state, this.base.code), credit: d.cost },
      ],
      source: { type: 'woodlot', id },
    });
    const paidEntry =
      supplier && paid > 0
        ? this.postVoucher({ kind: 'payment', date: d.date, amount: paid, partyId: supplier.id, memo: `دفعة عن حمولة حطب رقم ${number}`, ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}), createdBy: this.actor })
        : undefined;
    const lot: WoodLot = {
      id,
      number,
      date: d.date,
      title: d.title.trim(),
      ...(supplier ? { supplierId: supplier.id } : {}),
      cost: d.cost,
      purchaseEntryId: purchase.id,
      ...(paidEntry ? { paidEntryId: paidEntry.id } : {}),
      status: 'open',
      ...(d.notes?.trim() ? { notes: d.notes.trim() } : {}),
      createdAt: new Date().toISOString(),
    };
    this.emit({ type: 'woodlot.saved', lot });
    return lot;
  }

  /** تعديل اسم الحمولة أو ملاحظاتها (القيمة ما بتتغيّر؛ للغلط بتلغيها وبتسجّلها من جديد). */
  updateWoodLot(id: string, d: { title?: string; notes?: string }): WoodLot {
    const lot = this.state.woodLots?.[id] ?? fail('الحمولة غير موجودة');
    const next: WoodLot = { ...lot, ...(d.title?.trim() ? { title: d.title.trim() } : {}), ...(d.notes !== undefined ? { notes: d.notes.trim() } : {}) };
    this.emit({ type: 'woodlot.saved', lot: next });
    return next;
  }

  /** إلغاء حمولة انسجّلت بالغلط (إذا ما انباع منها شي): قيد عكسي للشراء والدفعة. */
  cancelWoodLot(id: string, date: string): WoodLot {
    const lot = this.state.woodLots?.[id] ?? fail('الحمولة غير موجودة');
    if (lot.status === 'cancelled') return lot;
    if (woodLotSales(this.state, id).length) fail('انباع من الحمولة؛ ألغِ فواتيرها أولاً');
    if (lot.closeEntryId && !this.state.voided[lot.closeEntryId]) this.voidWoodEntry(lot.closeEntryId, date);
    if (lot.paidEntryId && !this.state.voided[lot.paidEntryId]) this.voidEntry(lot.paidEntryId, date);
    if (!this.state.voided[lot.purchaseEntryId]) this.voidWoodEntry(lot.purchaseEntryId, date);
    for (const x of Object.values(this.state.woodExpenses ?? {})) if (x.lotId === id && !this.state.voided[x.entryId]) this.voidEntry(x.entryId, date);
    const next: WoodLot = { ...this.state.woodLots![id]!, status: 'cancelled' };
    this.emit({ type: 'woodlot.saved', lot: next });
    return next;
  }

  /** مصروف المعمل (أجور، صيانة، مازوت...): على حمولة معيّنة أو مصروف عام. */
  addWoodExpense(d: { date: string; kind: string; description?: string; amount: number; lotId?: string; cashAccountId?: string }): WoodExpense {
    if (!d.kind?.trim()) fail('اختار نوع المصروف');
    if (!Number.isSafeInteger(d.amount) || d.amount <= 0) fail('اكتب المبلغ');
    const lot = d.lotId ? (this.state.woodLots?.[d.lotId] ?? fail('الحمولة غير موجودة')) : null;
    const entry = this.postVoucher({
      kind: 'payment',
      date: d.date,
      amount: d.amount,
      accountId: woodExpenseAccount(d.kind),
      memo: `${d.kind}${d.description?.trim() ? ` — ${d.description.trim()}` : ''}${lot ? ` (حمولة ${lot.number}: ${lot.title})` : ''}`,
      ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}),
      createdBy: this.actor,
    });
    const expense: WoodExpense = { id: newId(), date: d.date, kind: d.kind.trim(), ...(d.description?.trim() ? { description: d.description.trim() } : {}), amount: d.amount, ...(lot ? { lotId: lot.id } : {}), entryId: entry.id };
    this.emit({ type: 'woodexpense.saved', expense });
    return expense;
  }

  removeWoodExpense(id: string, date: string): void {
    const x = this.state.woodExpenses?.[id] ?? fail('المصروف غير موجود');
    if (!this.state.voided[x.entryId]) this.voidEntry(x.entryId, date);
  }

  /** بيع من الحمولة: فاتورة مبيع عادية (بتنطبع وبتدخل بالديون) بسطور بالطن أو الشوال أو القطعة. */
  sellWood(lotId: string, d: { date: string; partyId?: string | null; lines: { unit: string; qty: number; price: number; note?: string }[]; paid?: number; cashAccountId?: string; discount?: number; notes?: string }): Invoice {
    const lot = this.state.woodLots?.[lotId] ?? fail('الحمولة غير موجودة');
    if (lot.status === 'cancelled') fail('الحمولة ملغاة');
    const lines = d.lines.filter((l) => l.qty > 0);
    if (!lines.length) fail('اكتب الكمية والسعر');
    return this.postInvoice({
      kind: 'sale',
      date: d.date,
      ...(d.partyId ? { partyId: d.partyId } : {}),
      lines: lines.map((l) => ({ itemId: null, description: `حطب ${lot.title} (${l.unit || 'قطعة'})`, qty: l.qty, unit: l.unit || 'قطعة', price: l.price, ...(l.note ? { note: l.note } : {}) })),
      ...(d.paid !== undefined ? { paid: d.paid } : {}),
      ...(d.cashAccountId ? { cashAccountId: d.cashAccountId } : {}),
      ...(d.discount ? { discount: d.discount } : {}),
      notes: d.notes?.trim() || `من حمولة رقم ${lot.number}`,
      source: { type: 'woodlot', id: lot.id },
    });
  }

  /** الحمولة خلصت: قيمتها بتنتقل من المخزون لتكلفة المبيعات، فبيبيّن ربحها بالتقارير. */
  closeWoodLot(id: string, date: string): WoodLot {
    const lot = this.state.woodLots?.[id] ?? fail('الحمولة غير موجودة');
    if (lot.status !== 'open') fail('الحمولة مش مفتوحة');
    const entry = this.postEntry({
      date,
      memo: `خلصت حمولة الحطب رقم ${lot.number}: ${lot.title}`,
      lines: [
        { accountId: SYSTEM_ACCOUNTS.cogs, debit: lot.cost },
        { accountId: SYSTEM_ACCOUNTS.inventory, credit: lot.cost },
      ],
      source: { type: 'woodlot-close', id: lot.id },
    });
    const next: WoodLot = { ...lot, status: 'closed', closedAt: date, closeEntryId: entry.id };
    this.emit({ type: 'woodlot.saved', lot: next });
    return next;
  }

  /** رجّع الحمولة مفتوحة (إذا تسكّرت بالغلط). */
  reopenWoodLot(id: string, date: string): WoodLot {
    const lot = this.state.woodLots?.[id] ?? fail('الحمولة غير موجودة');
    if (lot.status !== 'closed') return lot;
    if (lot.closeEntryId && !this.state.voided[lot.closeEntryId]) this.voidWoodEntry(lot.closeEntryId, date);
    const { closedAt: _c, closeEntryId: _e, ...rest } = this.state.woodLots![id]!;
    const next: WoodLot = { ...rest, status: 'open' };
    this.emit({ type: 'woodlot.saved', lot: next });
    return next;
  }

  /** إلغاء مصروف: سند عكسي ويضل ظاهر كملغى. */
  removeWorkExpense(orderId: string, expenseId: string, date: string): WorkOrder {
    const o = this.state.workOrders[orderId] ?? fail('الطلبية غير موجودة');
    const e = o.expenses.find((x) => x.id === expenseId) ?? fail('المصروف غير موجود');
    if (!this.state.voided[e.entryId]) this.voidEntry(e.entryId, date);
    return this.state.workOrders[orderId]!;
  }

  /** إضافة أو خصم على حساب صاحب الشغل حسب الاتفاق. */
  addWorkAdjustment(partyId: string, a: { date: string; amount: number; direction: 'add' | 'deduct'; note: string; orderId?: string; currency?: string }): JournalEntry {
    const party = this.state.parties[partyId] ?? fail('الزبون غير موجود');
    if (!(a.amount > 0) || !Number.isSafeInteger(a.amount)) fail('المبلغ يجب أن يكون أكبر من صفر');
    if (!a.note.trim()) fail('اكتب سبب الإضافة أو الخصم');
    const o = a.orderId ? this.state.workOrders[a.orderId] : undefined;
    const fx = { currency: a.currency ?? o?.currency ?? this.base.code };
    const add = a.direction === 'add';
    return this.postEntry({
      date: a.date,
      memo: `${add ? 'إضافة' : 'خصم'} على حساب الشغل: ${a.note.trim()}${o ? ` (طلبية ${o.number})` : ''}`,
      lines: [
        { accountId: SYSTEM_ACCOUNTS.customers, ...(add ? { debit: a.amount } : { credit: a.amount }), ...fx, partyId: party.id },
        { accountId: SYSTEM_ACCOUNTS.serviceRevenue, ...(add ? { credit: a.amount } : { debit: a.amount }), ...fx },
      ],
      source: { type: 'work-adjust', id: newId() },
      createdBy: this.actor,
    });
  }

  private workInvoice(o: WorkOrder, pieces: Record<string, number>, number: number, opts: { date: string; paid?: number; cashAccountId?: string; rate?: number }): Invoice {
    const qty = piecesTotal(pieces);
    const sizes = o.sizes.filter((z) => (pieces[z] ?? 0) > 0).map((z) => `${z}: ${pieces[z]}`).join('، ');
    return this.postInvoice({
      kind: 'sale',
      date: opts.date,
      partyId: o.partyId,
      currency: o.currency,
      lines: [{ description: `أجرة خياطة ${o.model}${o.modelCode ? ` (${o.modelCode})` : ''} — ${sizes}`, qty, price: o.pieceRate }],
      paid: opts.paid ?? 0,
      ...(opts.cashAccountId ? { cashAccountId: opts.cashAccountId } : {}),
      ...(opts.rate ? { rate: opts.rate } : {}),
      notes: `طلبية إنتاج رقم ${o.number} — تسليم رقم ${number}`,
      source: { type: 'workorder', id: o.id },
    });
  }

  /** تسليم دفعة قطع للزبون، ومعها فاتورة بالأجرة إذا بدك. */
  deliverWork(orderId: string, opts: WorkDeliverOptions): { order: WorkOrder; invoice?: Invoice } {
    const o = this.workOrder(orderId);
    if (piecesTotal(opts.pieces) <= 0) fail('اكتب عدد القطع المسلّمة');
    const number = (this.state.counters['workDelivery'] ?? 0) + 1;
    const invoice = opts.invoice ? this.workInvoice(o, opts.pieces, number, opts) : undefined;
    const fresh = this.state.workOrders[orderId]!;
    const order: WorkOrder = {
      ...fresh,
      deliveries: [...fresh.deliveries, { id: newId(), number, date: opts.date, pieces: opts.pieces, ...(invoice ? { invoiceId: invoice.id } : {}), ...(opts.notes ? { notes: opts.notes } : {}) }],
    };
    const p = workOrderProgress(this.state, order);
    if (opts.close || (p.planned > 0 && p.delivered >= p.planned)) order.status = 'done';
    this.emit({ type: 'workorder.saved', order });
    return { order, ...(invoice ? { invoice } : {}) };
  }

  /** فوترة دفعة تسليم سابقة ما انفوترت. */
  invoiceDelivery(orderId: string, deliveryId: string, opts: { date: string; paid?: number; cashAccountId?: string; rate?: number }): Invoice {
    const o = this.state.workOrders[orderId] ?? fail('الطلبية غير موجودة');
    const d = o.deliveries.find((x) => x.id === deliveryId) ?? fail('الدفعة غير موجودة');
    if (d.invoiceId && !this.state.invoices.find((i) => i.id === d.invoiceId)?.voidEntryId) fail('الدفعة مفوترة مسبقاً');
    const invoice = this.workInvoice(o, d.pieces, d.number, opts);
    const fresh = this.state.workOrders[orderId]!;
    this.emit({ type: 'workorder.saved', order: { ...fresh, deliveries: fresh.deliveries.map((x) => (x.id === deliveryId ? { ...x, invoiceId: invoice.id } : x)) } });
    return invoice;
  }
}

export interface InstallmentDraft {
  id?: string;
  partyId: string;
  date: string;
  currency?: string;
  invoiceId?: string;
  principal: number;
  markup?: number;
  markupPercent?: number;
  count?: number;
  firstDue?: string;
  everyMonths?: number;
  schedule?: { due: string; amount: number }[];
  guarantor?: string;
  guarantorPhone?: string;
  notes?: string;
}

export interface UsedDeviceDraft {
  date: string;
  model: string;
  serial?: string;
  condition?: string;
  /** سعر الشراء (بأصغر وحدة) بعملة currency */
  cost: number;
  /** سعر البيع المتوقّع (اختياري) */
  price?: number;
  currency?: string;
  rate?: number;
  cashAccountId?: string;
  warehouseId?: string;
  /** إذا البايع زبون مسجّل */
  partyId?: string | null;
  seller?: string;
  phone?: string;
  notes?: string;
}

export interface TradeInDraft {
  date: string;
  partyId: string;
  currency?: string;
  rate?: number;
  warehouseId?: string;
  sale: InvoiceLineDraft[];
  tradeIn: InvoiceLineDraft[];
  received?: number; // المقبوض من الزبون (سالب = دفعنا له)
  cashAccountId?: string;
}

export type WorkOrderDraft = Omit<WorkOrder, 'number' | 'cuts' | 'stages' | 'expenses' | 'deliveries'> & { number?: number };

export interface WorkDeliverOptions {
  date: string;
  pieces: Record<string, number>;
  invoice?: boolean;
  paid?: number;
  cashAccountId?: string;
  rate?: number;
  notes?: string;
  close?: boolean;
}

export type QuoteDraft = Omit<Quote, 'number' | 'invoiceId' | 'createdBy'> & { number?: number };

export type TailorOrderDraft = Omit<TailorOrder, 'number' | 'deposits' | 'invoiceId'> & { number?: number };

export type SiteJobDraft = Omit<SiteJob, 'number' | 'deposits' | 'invoiceId' | 'costs'> & { number?: number; costs?: SiteJob['costs'] };

export interface TailorDeliverOptions {
  date: string;
  paid?: number; // الافتراضي: المتبقي بعد العربون
  cashAccountId?: string;
  warehouseId?: string;
  discount?: number;
  taxIds?: string[];
  rate?: number;
}

function withoutInvoice<T extends { invoiceId?: string }>(doc: T): Omit<T, 'invoiceId'> {
  const copy = { ...doc };
  delete copy.invoiceId;
  return copy;
}

/**
 * التحويل بين العملات قد يترك فرق تقريب بسيط (وحدة صغرى أو اثنتين) في القيود متعددة العملات.
 * نضيف الفرق إلى أكبر سطر في الجهة الأصغر بشرط ألا يتجاوز عدد الأسطر.
 */
function absorbRounding(lines: JournalLine[]): void {
  const diff = lines.reduce((s, l) => s + l.baseDebit - l.baseCredit, 0);
  if (diff === 0 || Math.abs(diff) > lines.length) return;
  // نعدّل فقط أسطر العملة الأجنبية (أسطر العملة الأساسية مبالغها دقيقة)
  const foreign = lines.filter((l) => l.rate !== 1);
  const grow = diff > 0 ? 'baseCredit' : 'baseDebit';
  const shrink = diff > 0 ? 'baseDebit' : 'baseCredit';
  const target = foreign.filter((l) => l[grow] > 0).sort((a, b) => b[grow] - a[grow])[0];
  if (target) {
    target[grow] += Math.abs(diff);
    return;
  }
  const other = foreign.filter((l) => l[shrink] > Math.abs(diff)).sort((a, b) => b[shrink] - a[shrink])[0];
  if (other) other[shrink] -= Math.abs(diff);
}
