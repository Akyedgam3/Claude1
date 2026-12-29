import { ScaleButton } from '../components/Scale';
import { useEffect, useMemo, useRef, useState } from 'react';
import { checkBelowCost, confirmCashOut, purchaseCashChoice } from '../components/cashGuard';
import { autoSendInvoice } from '../components/whatsapp';
import { invoiceText } from './InvoiceView';
import { SYSTEM_ACCOUNTS, purchaseLineAccountOk, cashAccountFor, partyBalance, isMarketer, marketerTerms, attributesFor, ATTRIBUTE_SUGGESTIONS, isCashBox, computeTaxes, PRICE_TIER_NAMES, tierPrice, COST_LIST, FREE_LIST, isBuiltinList, partyPriceList, priceListPrice, type PriceTier, niceUnitCost, PRICE_SCALE, roundPrice, findRate, itemPlace, listPrices, withPlace, partyListPrice, INVOICE_KIND_NAMES, itemTitle, itemUnitCost, matchSerials, serialTokens, cleanSerial, priceFromMargin, resolveScan, warehouseLabel, weighingText, type CompanyState, type ScanResult, type SerialMatch, type Invoice, type InvoiceKind, type Item, type Party, type Weighing } from '../../../core';
import { addDays, discountProblem, priceInvalid, convertPrice, dateText, fxRates, money, cleanNumber, qtyTotalText, qtyText, parseAmount, parseDiscount, parsePrice, rateInverted, rateToInput, inputToRate, toInput, today, uid, useCompany, IS_MOBILE } from '../api';
import { askConfirm, CameraScanButton, CurrencySelect, Field, ItemName, itemMatches, itemOptions, Modal, PageHeader, invoicePartyOptions, Picker, ScanInput } from '../components/ui';
import { invoiceDrafts, takeInvoicePrefill } from '../drafts';
import { invoiceLabelItems, ItemForm, LabelSheet } from './Items';
import { PartyForm } from './Parties';
import { Icon } from '../components/icons';
import { PriceListSelect } from '../components/PriceLists';
import { ExtraCostsEditor, extraCostsOf, extraRowsFrom, type ExtraRow } from '../components/ExtraCosts';
import { WeighingModal, weightsFromQty } from '../components/Weighing';
import { StoneMeasureModal } from '../components/StoneMeasure';
import { PlaceInput } from '../components/PlaceInput';
import { DiscountPair } from '../components/DiscountMode';
import { useLinesAsTable } from '../mobileLines';

interface LineState {
  key: string;
  /** رأس مال يدوي لسطر خدمة (شحن بالمبلغ، قطعة صيانة من برّا): بيضل متل ما هو بالتعديل */
  out?: { cost: number; from: string; party?: string };
  itemId: string | null;
  description: string;
  unit: string; // '' = الوحدة الأساسية
  qty: string;
  price: string;
  discount: string;
  batch: string;
  expiry: string;
  serials: string;
  manualPrice?: boolean; // كتب المستخدم السعر بيده (لا نعيد تسعيره)
  src?: { amount: number; currency: string }; // السعر اليدوي بالعملة اللي انكتب فيها، لنحوّله إذا تغيّرت عملة الفاتورة أو سعر الصرف
  note?: string; // ملاحظة السطر (بتنحفظ متل ما هي عند تعديل فاتورة)
  attrs?: Record<string, string>; // خيارات الصنف بهالسطر (اللون، الوزن، الحجم...)
  weighing?: Weighing; // وزنات قفص قفص (الكمية = الصافي)
  sell?: string; // فاتورة الشراء (صيدلية مع موردين): سعر الصيدلية الجديد
  dealer?: string; // وسعر المورّد الجديد
  parts?: { factory: string; shipping: string; tax: string; customs: string; other?: string }; // تفصيل تكلفة القطعة بفاتورة الشراء
  account?: string; // شراء بلا مادة: الحساب (أصل ثابت أو مصروف)
}

/** حالة الفاتورة المفتوحة اللي بتنحفظ لما المستخدم يروح على شاشة تانية. */
interface DraftData {
  partyId: string | null;
  date: string;
  currency: string;
  rateText: string;
  warehouseId: string;
  lines: LineState[];
  discount: string;
  taxIds: string[];
  paidText: string | null;
  payMode: 'cash' | 'credit' | 'partial';
  cashAccountId: string;
  salesman: string;
  vatNumber?: string;
  marketerId?: string;
  notes: string;
  ref?: string;
  /** قائمة الأسعار المختارة بالفاتورة (فاضي = قائمة الزبون) */
  priceList?: string | null;
  /** التكاليف الإضافية (فاتورة الشراء) */
  extras?: ExtraRow[];
}

const emptyLine = (): LineState => ({ key: uid(), itemId: null, description: '', unit: '', qty: '1', price: '', discount: '', batch: '', expiry: '', serials: '' });

/** الحسابات النقدية (الصناديق والبنك) المناسبة لعملة معيّنة. */
export function cashAccounts(state: CompanyState, currency?: string) {
  return Object.values(state.accounts).filter(
    (a) => isCashBox(a) && (!currency || !a.currency || a.currency === currency),
  );
}

/** الصناديق اللي بيقبض عليها المستخدم (كل العملات): المالك كلها، والكاشير صندوقه + اللي سمحلو فيها المالك (شام كاش...). */
export function userPayBoxes(state: CompanyState, user: { role: string; cashAccountId?: string; payBoxes?: string[] }) {
  const all = cashAccounts(state);
  if (user.role === 'owner') return all;
  return all.filter((b) => b.id === user.cashAccountId || (user.payBoxes ?? []).includes(b.id));
}

/** اسم الصندوق، ومعه عملته إذا غير عملة الفاتورة. */
export function boxLabel(state: CompanyState, b: { name: string; currency?: string | null }, currency: string): string {
  return b.currency && b.currency !== currency && !b.name.includes(state.currencies[b.currency]?.nameAr ?? b.currency) ? `${b.name} (${state.currencies[b.currency]?.nameAr ?? b.currency})` : b.name;
}

/** سعر المادة حسب شريحة العميل والوحدة، محوّلاً لعملة الفاتورة. */
export function itemPrice(state: CompanyState, item: Item, opts: { party?: Party | null; unit?: string; currency: string; date: string; purchase?: boolean; rates?: Record<string, number>; dealer?: boolean; whole?: boolean; list?: string }): string {
  const rates = opts.rates ?? fxRates(state, opts.date);
  const decimals = state.currencies[opts.currency]?.decimals ?? 2;
  /**
   * التحويل بيرجع لأصغر وحدة متل قبل (0.0542$ بتصير 0.05$)، إلا إذا السعر الأصلي نفسه فيه أجزاء من أصغر
   * وحدة (قطع رخيصة 0.0005$): هيك منحافظ على دقته. whole = الشاشات اللي بتقبل مبالغ كاملة بس (مطعم، خدمات).
   */
  const convert = (minor: number, from: string): number | null => {
    const scaled = convertPrice(state, Math.round(minor * PRICE_SCALE), from, opts.currency, rates);
    if (scaled === null) return null;
    const v = scaled / PRICE_SCALE;
    return opts.whole || Number.isInteger(minor) ? Math.round(v) : niceUnitCost(v, decimals);
  };
  if (opts.purchase && item.listPrice) {
    // كهربائيات: سعر الشراء = النشرة ناقص حسم الشركة
    const factor = item.units?.find((u) => u.name === opts.unit)?.factor ?? 1;
    const v = convertPrice(state, Math.round(listPrices(state.info ?? undefined, item).cost * factor), item.priceCurrency, opts.currency, rates);
    return v === null ? '' : toInput(state, v, opts.currency);
  }
  if (opts.purchase) {
    const unitCost = state.stock[item.id]?.lastCost ?? 0;
    const factor = item.units?.find((u) => u.name === opts.unit)?.factor ?? 1;
    const v = convert(roundPrice(unitCost * factor), state.info!.baseCurrency);
    return v === null || v === 0 ? '' : toInput(state, v, opts.currency);
  }
  const unit = item.units?.find((u) => u.name === opts.unit);
  // قائمة الأسعار: المختارة بالفاتورة، وإلا قائمة الزبون (سعر الكلفة أو قائمة من قوائم المحل)
  const listKey = opts.list ?? partyPriceList(opts.party);
  if (listKey === FREE_LIST) return toInput(state, 0, opts.currency); // عينات مجانية
  if (listKey === COST_LIST || !isBuiltinList(listKey)) {
    const fromList = priceListPrice(state, item, listKey);
    if (fromList) {
      const v = convert(unit ? roundPrice(fromList.price * unit.factor) : fromList.price, fromList.currency);
      return v === null ? '' : toInput(state, v, opts.currency);
    }
    if (listKey === COST_LIST) return ''; // ما في سعر شراء لهالمادة
  }
  const tier = (isBuiltinList(listKey) && listKey !== COST_LIST && listKey !== FREE_LIST ? listKey : opts.party?.priceTier) as PriceTier | undefined;
  let price = tierPrice(item, tier);
  // المورد (صندوقه الخاص) بيبيع أدوية الصيدلية بسعره الأعلى إذا محطوط
  const dealerPrice = opts.dealer && !item.hidden && item.dealerPrice ? item.dealerPrice : undefined;
  if (dealerPrice) price = dealerPrice;
  // زبون إلو حسم خاص من النشرة (معلم مميز)
  const special = partyListPrice(item, opts.party);
  if (special !== undefined && !dealerPrice) price = special;
  // سعر الوحدة الخاص (كرتونة بسعر محدد) هو سعر المفرق؛ باقي الأنواع بياخدوا سعرهم × عدد القطع
  const retailTier = !tier || tier === 'retail';
  if (unit) price = !dealerPrice && special === undefined && unit.price !== undefined && retailTier ? unit.price : roundPrice(price * unit.factor);
  const v = convert(price, item.priceCurrency);
  return v === null ? '' : toInput(state, v, opts.currency);
}

export function InvoiceEditor({ kind: kindProp, editId, draftId: draftProp, savedDraftId, prefill }: { kind: string; editId?: string; draftId?: string; savedDraftId?: string; prefill?: boolean }) {
  const kind = kindProp as InvoiceKind;
  const { state, call, notify, navigate, feature, can, user, profile } = useCompany();
  // صندوق المستخدم: لغير المالك ثابت (السيرفر كمان بيفرضه)
  const lockedBox = user.role !== 'owner' && user.cashAccountId && state.accounts[user.cashAccountId] ? user.cashAccountId : null;
  const base = state.info!.baseCurrency;
  const isSale = kind === 'sale' || kind === 'sale_return';
  // صلاحيات دقيقة: تغيير السعر والبيع بالدين
  const lockPrice = kind === 'sale' && !can('price.edit');
  const cashOnly = kind === 'sale' && !can('sales.credit');
  const stockIn = kind === 'purchase' || kind === 'sale_return';
  // تعديل فاتورة: منعبّي كل شي من الفاتورة القديمة، وعند الحفظ بتنلغى وبتنسجّل الجديدة بنفس الرقم
  const editing = editId ? state.invoices.find((i) => i.id === editId && i.kind === kind && !i.voidEntryId) : undefined;
  const editInput = (v: number) => (editing ? toInput(state, v, editing.currency) : '');
  // الفاتورة المفتوحة (إذا راح على شاشة تانية ورجع، أو فاتح كذا فاتورة مع بعض)
  const company = state.info?.name ?? '';
  // مسودة محفوظة (فواتير المسودة): بتنفتح من حالتها المحفوظة، والتعديلات غير المحفوظة عليها بتضل بتبويب لحالها
  const savedDraft = savedDraftId ? state.drafts?.[savedDraftId] : undefined;
  // فاتورة معبّاية سلفاً (طلبية النواقص): فاتورة جديدة بتبويب لحالها
  const [pre] = useState(() => (prefill && !editing && !savedDraftId ? takeInvoicePrefill() : null));
  const [draftId] = useState(() => (savedDraftId ? `sd-${savedDraftId}` : pre ? uid() : (draftProp ?? invoiceDrafts.latest(company, kind)?.id ?? uid())));
  const [d] = useState(() => (editing || pre ? undefined : ((invoiceDrafts.get(company, draftId)?.data ?? savedDraft?.data) as DraftData | undefined)));
  const [partyId, setPartyId] = useState<string | null>(editing?.partyId ?? d?.partyId ?? (pre?.partyId && state.parties[pre.partyId] ? pre.partyId : null));
  // قائمة الأسعار المختارة لهالفاتورة (null = قائمة الزبون)
  const [listKey, setListKey] = useState<string | null>(d?.priceList ?? null);
  const [date, setDate] = useState(editing?.date ?? d?.date ?? today());
  const [currency, setCurrency] = useState(editing?.currency ?? (d && state.currencies[d.currency] ? d.currency : base));
  const [rateText, setRateText] = useState(() => (editing && editing.currency !== base ? String(rateToInput(state, editing.currency, editing.rate)) : (d?.rateText ?? '')));
  const [placeEdits, setPlaceEdits] = useState<Record<string, string>>({});
  const [warehouseId, setWarehouseId] = useState(editing?.warehouseId ?? (d && state.warehouses[d.warehouseId] ? d.warehouseId : undefined) ?? Object.keys(state.warehouses)[0] ?? 'main');
  const [linesTable, setLinesTable] = useLinesAsTable();
  const [lines, setLines] = useState<LineState[]>(() =>
    editing
      ? [
          ...editing.lines.map((l) => ({
            ...emptyLine(),
            itemId: l.itemId,
            description: l.description,
            unit: l.unit ?? '',
            qty: String(l.qty),
            price: editInput(l.price),
            discount: l.discountPct ? `${l.discountPct}%` : l.discount ? editInput(l.discount) : '',
            batch: l.batches?.[0]?.batch ?? '',
            expiry: l.batches?.[0]?.expiry ?? '',
            serials: (l.serials ?? []).join(' '),
            manualPrice: true,
            src: { amount: l.price, currency: editing.currency },
            ...(l.note?.trim() ? { note: l.note.trim() } : {}),
            ...(l.attributes ? { attrs: { ...l.attributes } } : {}),
            ...(l.weighing ? { weighing: l.weighing } : {}),
            ...(l.outFrom && l.outCost ? { out: { cost: l.outCost, from: l.outFrom, ...(l.outParty ? { party: l.outParty } : {}) } } : {}),
            ...(l.accountId ? { account: l.accountId } : {}),
            ...(l.costParts ? { parts: { factory: editInput(l.costParts.factory), shipping: editInput(l.costParts.shipping), tax: editInput(l.costParts.tax), customs: editInput(l.costParts.customs), other: l.costParts.other ? editInput(l.costParts.other) : '' } } : {}),
          })),
          emptyLine(),
        ]
      : d?.lines.length
        ? d.lines
        : [emptyLine()],
  );
  const [discount, setDiscount] = useState(editing?.discount ? editInput(editing.discount) : (d?.discount ?? ''));
  const [taxIds, setTaxIds] = useState<string[]>(() => (editing ? editing.taxIds : d ? d.taxIds.filter((id) => state.taxes[id]) : isSale ? Object.values(state.taxes).filter((t) => t.active && t.percent > 0).map((t) => t.id) : []));
  const [paidText, setPaidText] = useState<string | null>(editing && editing.paid !== editing.total && editing.paid > 0 ? editInput(editing.paid) : (d?.paidText ?? null));
  // الخصم من الصندوق: كامل، لا (دين)، أو جزء. البرنامج بيتذكّر آخر اختيار لكل نوع فاتورة
  const payKey = `mizan.payMode.${kind}`;
  const [payMode, setPayModeState] = useState<'cash' | 'credit' | 'partial'>(() => {
    if (cashOnly) return 'cash';
    if (editing) return editing.paid >= editing.total ? 'cash' : editing.paid === 0 ? 'credit' : 'partial';
    if (d) return d.payMode;
    try {
      const v = localStorage.getItem(payKey);
      return v === 'credit' || v === 'partial' ? v : 'cash';
    } catch {
      return 'cash';
    }
  });
  const setPayMode = (m: 'cash' | 'credit' | 'partial') => {
    setPayModeState(m);
    if (editing) return; // تعديل فاتورة قديمة ما بيغيّر الاختيار المحفوظ
    try {
      localStorage.setItem(payKey, m);
    } catch {
      // ما في تخزين: بيضل الاختيار لهالفاتورة بس
    }
  };
  const [cashAccountId, setCashAccountId] = useState(lockedBox ?? editing?.cashAccountId ?? d?.cashAccountId ?? user.cashAccountId ?? '');
  // تقسيم الدفع على صندوقين (كاش + شام كاش...): الجزء التاني بصندوق تاني
  // فاتورة انقبضت كلها على صندوق بعملة تانية: الجزء محفوظ على نفس الصندوق، فبتنفتح «صندوق واحد»
  const editSplit = editing?.split?.[0] && editing.split[0].cashAccountId !== editing.cashAccountId ? editing.split[0] : undefined;
  const [splitBox, setSplitBox] = useState(editSplit?.cashAccountId ?? '');
  const [splitText, setSplitText] = useState(editSplit ? editInput(editSplit.amount) : '');
  // قبض جزئي مقسوم: مبلغ كل صندوق لحالو (والمقبوض = مجموعهن)، أسهل من «المقبوض كامل وشقد منو من التاني»
  const [mainText, setMainText] = useState(editSplit && editing ? editInput(editing.paid - (editing.split ?? []).reduce((t, x) => t + x.amount, 0)) : '');
  const [salesman, setSalesman] = useState(editing?.salesman ?? d?.salesman ?? '');
  const [vatNumber, setVatNumber] = useState(editing?.vatNumber ?? d?.vatNumber ?? '');
  const [marketerId, setMarketerId] = useState(editing?.marketerId ?? d?.marketerId ?? '');
  const marketers = useMemo(() => Object.values(state.parties).filter((p) => isMarketer(p) && !p.archived), [state.parties]);
  const [notes, setNotes] = useState(editing?.notes ?? d?.notes ?? pre?.notes ?? '');
  const [refNo, setRefNo] = useState(editing?.ref ?? d?.ref ?? '');
  // تاريخ الاستحقاق: null = تلقائي من مهلة الزبون/المورد، '' = بدون
  const [dueOverride, setDueOverride] = useState<string | null>(editing ? (editing.dueDate ?? '') : null);
  // التكاليف الإضافية (شراء بس): نقل، شحن، جمركة
  const [extraRows, setExtraRows] = useState<ExtraRow[]>(() => (editing ? extraRowsFrom(state, editing.extras, editing.currency, lockedBox ?? editing.cashAccountId) : (d?.extras ?? [])));
  const [newItem, setNewItem] = useState<string | null>(null);
  // كليك يمين على سطر (الكمبيوتر): خيارات + التكلفة والربح لمين إلو صلاحية يشوف التكلفة
  const [lineMenu, setLineMenu] = useState<{ key: string; x: number; y: number } | null>(null);
  const [editItemId, setEditItemId] = useState<string | null>(null);
  const [weighLine, setWeighLine] = useState<string | null>(null);
  const [measureLine, setMeasureLine] = useState<string | null>(null);
  // صيدلية مع موردين: بفاتورة الشراء منحط سعر الصيدلية وسعر المورّد لكل مادة
  // تفصيل التكلفة (معمل + شحن + ضريبة + جمارك) بفاتورة الشراء: اختياري
  const [breakdown, setBreakdown] = useState(() => kind === 'purchase' && (lines.some((l) => l.parts) || (() => { try { return localStorage.getItem('wazn.costBreakdown') === '1'; } catch { return false; } })()));
  const toggleBreakdown = (v: boolean) => {
    setBreakdown(v);
    try {
      localStorage.setItem('wazn.costBreakdown', v ? '1' : '0');
    } catch {
      // مش مهم
    }
  };
  const dealersMode = feature('dealers');
  const setPrices = kind === 'purchase' && can('items.manage') && (dealersMode || breakdown);
  /** سعر القطعة (الكلفة الكاملة) = مجموع الأجزاء. */
  const PARTS = ['factory', 'shipping', 'tax', 'customs', 'other'] as const;
  const partVal = (v: string | undefined) => (v?.trim() ? parsePrice(state, v, currency) : 0);
  const setPart = (key: string, part: (typeof PARTS)[number], value: string) =>
    setLines((ls) =>
      ls.map((x) => {
        if (x.key !== key) return x;
        const parts = { factory: '', shipping: '', tax: '', customs: '', other: '', ...x.parts, [part]: value };
        let sum = 0;
        try {
          sum = PARTS.reduce((s, k) => s + partVal(parts[k]), 0);
        } catch {
          return { ...x, parts };
        }
        return { ...x, parts, price: sum ? toInput(state, Math.round(sum * 1e6) / 1e6, currency) : '', manualPrice: true };
      }),
    );
  /** كتب الكلفة الكاملة للقطعة مباشرة: السعر بيصيرها، وسعر المعمل = الكاملة − (الشحن والضريبة والجمارك والمصاريف). */
  const setFullCost = (key: string, value: string) =>
    setLines((ls) =>
      ls.map((x) => {
        if (x.key !== key) return x;
        const parts = { factory: '', shipping: '', tax: '', customs: '', other: '', ...x.parts };
        try {
          const full = partVal(value);
          const extras = PARTS.filter((k) => k !== 'factory').reduce((s, k) => s + partVal(parts[k]), 0);
          if (value.trim() && full >= extras) parts.factory = toInput(state, Math.round((full - extras) * 1e6) / 1e6, currency);
        } catch {
          // الرقم لسا عم ينكتب
        }
        return { ...x, parts, price: value, manualPrice: true, src: priceSrc(value) };
      }),
    );
  const margins = state.info?.pricing ?? {};
  const costOf = (l: LineState) => {
    const item = l.itemId ? state.items[l.itemId] : null;
    const factor = item?.units?.find((u) => u.name === l.unit)?.factor ?? 1;
    try {
      return parsePrice(state, l.price, currency) / factor;
    } catch {
      return 0;
    }
  };
  const suggest = (l: LineState, m: number | undefined) => {
    const item = l.itemId ? state.items[l.itemId] : null;
    const c = costOf(l);
    return item && m && c > 0 && item.priceCurrency === currency ? toInput(state, priceFromMargin(c, m, 10 ** (state.currencies[currency]?.decimals ?? 2) * 5), currency) : '';
  };
  const fillPrices = () =>
    setLines((ls) => ls.map((l) => (l.itemId ? { ...l, sell: suggest(l, margins.retailMargin) || l.sell, dealer: suggest(l, margins.dealerMargin) || l.dealer } : l)));
  const weighBirds = feature('poultry');
  const [newParty, setNewParty] = useState(false);
  const typedParty = useRef('');
  const [openAttrs, setOpenAttrs] = useState<Set<string>>(() => new Set());
  // السطر القصير (طلب صاحب المشروع، متل «شركاتي»): الخصم والمكان مطويين ورا زر لحد ما ينكبسوا أو يكون فيهن شي
  const [openDisc, setOpenDisc] = useState<Set<string>>(() => new Set());
  const [labelSheet, setLabelSheet] = useState<ReturnType<typeof invoiceLabelItems> | null>(null);
  const [openPlace, setOpenPlace] = useState<Set<string>>(() => new Set());
  const [serialChoices, setSerialChoices] = useState<{ code: string; matches: SerialMatch[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const party = partyId ? state.parties[partyId] : null;
  const dueAuto = party?.payDays && (kind === 'sale' || kind === 'purchase') ? addDays(date, party.payDays) : '';
  const dueValue = dueOverride ?? dueAuto;
  const showDue = (kind === 'sale' || kind === 'purchase') && !!party && (!!party.payDays || !!dueValue || dueOverride !== null);
  const storedRate = findRate(state, currency, date);
  // بعض العملات سعرها بينكتب مقلوب (الشركة بالدولار والفاتورة بالليرة: «الدولار بكم ليرة»)
  const invertRate = rateInverted(state, currency);
  const typedRate = Number(cleanNumber(rateText ?? '')) || 0;
  const rate = currency === base ? 1 : (typedRate ? inputToRate(state, currency, typedRate) : storedRate || 0);
  // سعر المبيع أقل من الكلفة: الخانة بتحمرّ وقت الكتابة (مش بس عند الحفظ)
  const belowCost = (l: LineState): boolean => {
    if (kind !== 'sale' || !l.itemId || !l.price.trim() || !(rate > 0)) return false;
    const item = state.items[l.itemId];
    if (!item || (item.kind !== 'stock' && item.kind !== 'composite')) return false;
    const cost = itemUnitCost(state, item.id);
    if (!(cost > 0)) return false;
    let price = 0;
    try {
      price = parsePrice(state, l.price, currency);
    } catch {
      return false;
    }
    if (!(price > 0)) return false;
    const factor = (l.unit && item.units?.find((u) => u.name === l.unit)?.factor) || 1;
    const dec = (c: string) => state.currencies[c]?.decimals ?? 2;
    const priceBase = (price * rate * 10 ** (dec(base) - dec(currency))) / factor;
    return priceBase < cost - 0.5;
  };
  /** تكلفة الوحدة المختارة وسعرها بالعملة الأساسية (للقائمة بكليك يمين). */
  const lineMoney = (l: LineState): { cost: number; price: number | null } | null => {
    const item = l.itemId ? state.items[l.itemId] : null;
    if (!item) return null;
    const factor = (l.unit && item.units?.find((u) => u.name === l.unit)?.factor) || 1;
    const cost = Math.round(itemUnitCost(state, item.id) * factor);
    let price: number | null = null;
    try {
      const p = parsePrice(state, l.price, currency);
      const dec = (c: string) => state.currencies[c]?.decimals ?? 2;
      if (p > 0 && rate > 0) price = Math.round(p * rate * 10 ** (dec(base) - dec(currency)));
    } catch {
      price = null;
    }
    return { cost, price };
  };
  // مش للبيع: ما بتطلع بفاتورة المبيع (المرتجع بيضل يقبلها)
  const items = useMemo(() => itemOptions(state, (i) => (isSale ? !(i.noSale && kind === 'sale') : i.kind !== 'composite')), [state, isSale, kind]);
  // كل الصناديق بكل العملات: صندوق بعملة غير عملة الفاتورة بيقبض المبلغ محوّل بسعر اليوم
  const boxes = cashAccounts(state);
  // سطر شراء بلا مادة مخزون (عدد وآلات، سيارة، مصروف): الأصول الثابتة أول، بعدين المصاريف
  const purchaseAccounts = useMemo(
    () =>
      Object.values(state.accounts)
        .filter((a) => a.id !== '5209' && purchaseLineAccountOk(state, a.id))
        .sort((a, b) => (a.type === b.type ? a.id.localeCompare(b.id) : a.type === 'asset' ? -1 : 1)),
    [state.accounts],
  );
  const sameBoxes = cashAccounts(state, currency);
  const cashId = boxes.some((b) => b.id === cashAccountId) ? cashAccountId : (boxes.find((b) => b.currency === currency) ?? sameBoxes[0] ?? boxes[0])?.id ?? '1101';
  const cashOther = !!state.accounts[cashId]?.currency && state.accounts[cashId]!.currency !== currency;
  // السندات المرافقة (رأس مال، دفعة زيادة) بعملة الفاتورة: على صندوق بنفس العملة
  const voucherBox = cashOther ? cashAccountFor(state, currency) : cashId;
  const otherBoxes = boxes.filter((b) => b.id !== cashId);
  const splitOn = !lockedBox && payMode !== 'credit' && otherBoxes.some((b) => b.id === splitBox);
  const splitAmount = splitOn && splitText.trim() ? parsePrice(state, splitText, currency) : 0;
  const salesmen = useMemo(() => [...new Set(state.invoices.map((i) => i.salesman).filter(Boolean))] as string[], [state.invoices]);

  /** أسعار الصرف للتحويل: المخزّنة، ومكانها السعر المكتوب بالفاتورة إذا انكتب. */
  const ratesFor = (cur: string, typed: string) => {
    const r = fxRates(state, date);
    const t = Number(typed) || 0;
    if (cur !== base && t) r[cur] = inputToRate(state, cur, t);
    return r;
  };
  // «آخر سعر» (خيار بالإعدادات، طلب زبون): المادة بتاخد آخر سعر انباعت فيه لنفس الزبون (أو انشرت من نفس المورد)
  const lastMode = kind === 'sale' ? !!state.info!.print?.lastPriceSale : kind === 'purchase' ? !!state.info!.print?.lastPricePurchase : false;
  const lastPriceFor = (item: Item, unit: string, p: Party | null | undefined, cur: string, rates: Record<string, number>): string | null => {
    if (!lastMode || !p) return null;
    let best: { price: number; currency: string; date: string } | null = null;
    for (const inv of state.invoices) {
      if (inv.partyId !== p.id || inv.kind !== kind || inv.voidEntryId || inv.id === editing?.id) continue;
      for (const l of inv.lines) if (l.itemId === item.id && (l.unit ?? '') === (unit || '') && (!best || inv.date >= best.date)) best = { price: l.price, currency: inv.currency, date: inv.date };
    }
    if (!best) return null;
    const v = best.currency === cur ? best.price : convertPrice(state, best.price, best.currency, cur, rates);
    return v === null ? null : toInput(state, v, cur);
  };
  const priceFor = (item: Item, unit = '', p: Party | null | undefined = party, cur = currency, rates = ratesFor(currency, rateText), list: string | null = listKey) =>
    (list === listKey ? lastPriceFor(item, unit, p, cur, rates) : null) ??
    itemPrice(state, item, { party: p, unit, currency: cur, date, rates, purchase: kind === 'purchase' || kind === 'purchase_return', dealer: user.cashAccountId === '11019', ...(list && isSale ? { list } : {}) });
  /** يحوّل مبلغ مكتوب من عملة لعملة (إذا ما في سعر صرف بيضل متل ما هو). */
  const convertText = (text: string, from: string, to: string, rates: Record<string, number>) => {
    if (!text.trim() || from === to) return text;
    try {
      const v = convertPrice(state, parseAmount(state, text, from), from, to, rates);
      return v === null ? text : toInput(state, v, to);
    } catch {
      return text;
    }
  };
  /**
   * عند تغيير الزبون أو العملة أو سعر الصرف: الأسطر التلقائية بتتسعّر من جديد،
   * والأسعار المكتوبة باليد بتتحوّل من العملة اللي انكتبت فيها (6$ بتصير 6×السعر بالليرة).
   */
  const reprice = (p: Party | null | undefined, cur: string, typed: string, list: string | null = listKey, all = false) => {
    const rates = ratesFor(cur, typed);
    if (currency !== cur && currency !== base && rate) rates[currency] = rate; // السعر المكتوب للعملة القديمة
    setLines((ls) =>
      ls.map((l) => {
        const item = l.itemId ? state.items[l.itemId] : undefined;
        const discount = convertText(l.discount, currency, cur, rates);
        // all: تغيير قائمة الأسعار بيسعّر كل الأسطر من جديد (حتى اللي انكتب سعرها باليد)
        if (item && (!l.manualPrice || all)) {
          const { src: _src, ...rest } = l;
          void _src;
          return { ...rest, discount, manualPrice: false, price: priceFor(item, l.unit, p, cur, rates, list) };
        }
        if (l.src) {
          const v = l.src.currency === cur ? l.src.amount : convertPrice(state, l.src.amount, l.src.currency, cur, rates);
          return v === null ? { ...l, discount } : { ...l, discount, price: toInput(state, v, cur) };
        }
        return { ...l, discount, price: convertText(l.price, currency, cur, rates) };
      }),
    );
    return rates;
  };
  const changeParty = (id: string | null) => {
    setPartyId(id);
    setPaidText(null);
    // زبون جديد = قائمته هو
    setListKey(null);
    reprice(id ? (state.parties[id] ?? null) : null, currency, rateText, null);
  };
  /** تغيير قائمة الأسعار بالفاتورة: كل الأسطر بتتسعّر من جديد */
  const changeList = (key: string) => {
    const next = key === partyPriceList(party) ? null : key;
    setListKey(next);
    // قائمة لسا منعملة: منستنى توصل للحالة ومنسعّر بعدين
    if (!isBuiltinList(key) && !state.info?.priceLists?.some((l) => l.id === key)) return setPendingList(key);
    reprice(party, currency, rateText, next, true);
  };
  const [pendingList, setPendingList] = useState<string | null>(null);
  useEffect(() => {
    if (!pendingList || !state.info?.priceLists?.some((l) => l.id === pendingList)) return;
    setPendingList(null);
    reprice(party, currency, rateText, pendingList, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingList, state.info?.priceLists]);
  const changeCurrency = (cur: string) => {
    if (cur === currency) return;
    const rates = reprice(party, cur, '');
    setDiscount((d) => convertText(d, currency, cur, rates));
    setPaidText(null);
    setCurrency(cur);
    setRateText('');
  };
  const changeRate = (text: string) => {
    setRateText(text);
    reprice(party, currency, text);
  };
  const priceSrc = (text: string) => {
    try {
      return text.trim() ? { amount: parseAmount(state, text, currency), currency } : undefined;
    } catch {
      return undefined;
    }
  };
  const setLine = (key: string, patch: Partial<LineState>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const withEmpty = (ls: LineState[]) => (ls.some((l) => !l.itemId && !l.description) ? ls : [...ls, emptyLine()]);

  const chooseItem = (key: string, itemId: string | null, unit = '', qty = '1', price?: string) => {
    const item = itemId ? state.items[itemId] : null;
    // المادة موجودة بسطر تاني (بدون دفعات وأرقام تسلسلية): منزيد كميتها بدل سطر جديد.
    // إلا إذا السطر التاني سعره متغيّر بالإيد (نفس المادة بسعر تاني = سطر جديد)، وبالدواجن كل وزنة سطر لحالها.
    const same =
      item && !item.trackSerial && !item.trackExpiry && price === undefined && !feature('poultry')
        ? lines.find((l) => l.key !== key && l.itemId === itemId && (l.unit || '') === unit && !l.weighing && !l.manualPrice)
        : undefined;
    if (same) {
      setLines((ls) => withEmpty(ls.filter((l) => l.key !== key).map((l) => (l.key === same.key ? { ...l, qty: String(Math.round((Number(l.qty || 0) + Number(qty || 1)) * 1000) / 1000) } : l))));
      notify(`زادت كمية «${item!.name}» بالسطر الموجود`);
      focusQty(same.key);
      showLine({ key: same.key });
      return;
    }
    setLines((ls) => withEmpty(ls.map((l) => { if (l.key !== key) return l; const { attrs: _old, ...rest } = l; void _old; return { ...rest, itemId, unit, qty, description: item ? itemTitle(item) : '', price: price ?? (item ? priceFor(item, unit) : l.price), manualPrice: price !== undefined, ...(item?.attributes ? { attrs: { ...item.attributes } } : {}) }; })));
    if (item) {
      focusQty(key);
      showLine({ key });
    }
  };

  const scan = (code: string) => {
    const r = kind === 'sale_return' ? null : resolveScan(state, code);
    if (r?.item.dealerId) return notify(`«${r.item.name}» من بضاعة مورّد، بتنباع من شاشة الموردين`, 'error');
    if (r) return addScanned(r);
    // آخر أرقام الـ IMEI / الرقم التسلسلي (بالمرتجع: من الأجهزة المبيوعة)
    const m = matchSerials(state, code, { sold: kind === 'sale_return' });
    const exact = m.filter((x) => x.serial.toLowerCase().endsWith(code.trim().toLowerCase()));
    if (exact.length === 1) return addSerial(exact[0]!);
    if (m.length === 1) return addSerial(m[0]!);
    if (m.length > 1) return setSerialChoices({ code: code.trim(), matches: m });
    const plain = kind === 'sale_return' ? resolveScan(state, code) : null;
    if (plain) return addScanned(plain);
    // الشراء: رقم جديد مش معروف = IMEI لآخر مادة بأرقام تسلسلية بالفاتورة (متل الباركود، طلب زبون)
    const serial = cleanSerial(code.replace(/^\s*(imei\s*\d?|s\/?n|serial(\s*no\.?)?)\s*[:：#]?\s*/i, ''));
    const target = kind === 'purchase' && serial.length >= 6 ? [...lines].reverse().find((l) => l.itemId && state.items[l.itemId]?.trackSerial) : undefined;
    if (target) {
      const have = serialTokens(target.serials);
      if (have.includes(serial)) return notify(`الرقم ${serial} مكتوب من قبل`, 'error');
      const next = [...have, serial];
      setLines((ls) => ls.map((l) => (l.key === target.key ? { ...l, serials: next.join('\n'), qty: String(Math.max(Number(l.qty || 0), next.length)) } : l)));
      notify(`انضاف IMEI ${serial} لـ «${state.items[target.itemId!]!.name}» (${next.length})`);
      showLine({ key: target.key });
      return;
    }
    notify(`لا توجد مادة بالرمز ${code}`, 'error');
  };

  const addSerial = (m: SerialMatch) => {
    setSerialChoices(null);
    // بالمرتجع: الجهاز بيرجع بسعر ما انباع فيه، والزبون نفسه إذا لسا ما انختار
    if (m.sold && m.partyId && !partyId) changeParty(m.partyId);
    const v = m.price ? convertPrice(state, m.price.amount, m.price.currency, currency, ratesFor(currency, rateText)) : null;
    addScanned({ item: m.item, serial: m.serial }, v !== null && m.price ? { price: toInput(state, v, currency), src: m.price } : undefined);
  };

  const addScanned = (r: ScanResult, sold?: { price: string; src: { amount: number; currency: string } }) => {
    showLine({ itemId: r.item.id });
    const unit = r.unit ?? '';
    // سعر باركود الميزان مكتوب بعملة سعر المادة؛ نحوّله لعملة الفاتورة
    const scanned = r.price !== undefined ? convertPrice(state, r.price, r.item.priceCurrency, currency, fxRates(state, date)) : null;
    const priceOverride = scanned !== null ? toInput(state, scanned, currency) : undefined;
    setLines((ls) => {
      if (r.serial) {
        // نفس الرقم انقرا مرة تانية: بالشراء بينضاف (بينحفظ «الرقم#2»)، وبالبيع بياخد القطعة التانية اللي إلها نفس الرقم إذا موجودة
        const taken = new Set(ls.flatMap((l) => serialTokens(l.serials)));
        if (taken.has(r.serial) && kind !== 'purchase') {
          const lvl = state.stock[r.item.id]?.serials ?? {};
          let n = 2;
          while (n < 500 && !(lvl[`${r.serial}#${n}`] && !taken.has(`${r.serial}#${n}`))) n++;
          if (n >= 500) return ls;
          r = { ...r, serial: `${r.serial}#${n}` };
        }
        const filled = ls.filter((l) => l.itemId || l.description);
        const same = filled.find((l) => l.itemId === r.item.id);
        if (same) return [...filled.map((l) => (l === same ? { ...l, qty: String(Number(l.qty || 0) + 1), serials: `${l.serials} ${r.serial!}`.trim() } : l)), emptyLine()];
        return [...filled, { ...emptyLine(), itemId: r.item.id, description: itemTitle(r.item), unit, qty: '1', price: sold?.price ?? priceFor(r.item, unit), ...(sold ? { manualPrice: true, src: sold.src } : {}), serials: r.serial! }, emptyLine()];
      }
      const same = !r.qty && !feature('poultry') && ls.find((l) => l.itemId === r.item.id && l.unit === unit && !r.item.trackSerial && !l.manualPrice && !l.weighing);
      if (same) return ls.map((l) => (l === same ? { ...l, qty: String(Number(l.qty || 0) + 1) } : l));
      const filled = ls.filter((l) => l.itemId || l.description);
      return [
        ...filled,
        { ...emptyLine(), itemId: r.item.id, description: itemTitle(r.item), unit, qty: String(r.qty ?? 1), price: priceOverride ?? priceFor(r.item, unit), ...(priceOverride !== undefined ? { manualPrice: true, src: { amount: r.price!, currency: r.item.priceCurrency } } : {}) },
        emptyLine(),
      ];
    });
  };

  // طلبية النواقص: الأسطر بتتعبّى مرة وحدة بأسعار الشراء المعتادة
  useEffect(() => {
    if (!pre?.lines.length) return;
    const rows = pre.lines.flatMap((x) => {
      const item = state.items[x.itemId];
      return item ? [{ ...emptyLine(), itemId: item.id, description: itemTitle(item), unit: '', qty: String(x.qty), price: priceFor(item, ''), ...(item.attributes ? { attrs: { ...item.attributes } } : {}) }] : [];
    });
    if (rows.length) setLines([...rows, emptyLine()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const used = useMemo(() => lines.filter((l) => l.itemId || l.description.trim()), [lines]);

  // الأرقام التسلسلية اللي مش مطابقة (طلب زبون: «ما عم يأشّرلو بأي بند»): لكل سطر شو الغلط فيه،
  // فالسطر بيصير أحمر وفوق الجدول زر «روح للبند». العدد الناقص (خانة فاضية) بيتأشّر بس بعد محاولة الحفظ.
  const [serialCheck, setSerialCheck] = useState(false);
  const serialIssues = useMemo(() => {
    const out = new Map<string, { missing: string[]; other: { s: string; name: string }[]; dups: boolean; count: boolean }>();
    for (const l of used) {
      const item = l.itemId ? state.items[l.itemId] : null;
      if (!item?.trackSerial) continue;
      const list = serialTokens(l.serials);
      const factor = item.units?.find((u) => u.name === l.unit)?.factor ?? 1;
      const need = Number(l.qty) * factor;
      const count = list.length !== need && (serialCheck || list.length > 0);
      const dups = new Set(list).size !== list.length;
      const missing: string[] = [];
      const other: { s: string; name: string }[] = [];
      if (!stockIn) {
        const have = state.stock[item.id]?.serials ?? {};
        const back = new Set(editing && editing.warehouseId === warehouseId ? editing.lines.filter((x) => x.itemId === item.id).flatMap((x) => x.serials ?? []) : []);
        for (const s of new Set(list)) {
          if (have[s] === warehouseId || back.has(s)) continue;
          const owner = Object.values(state.items).find((it) => it.id !== item.id && it.trackSerial && state.stock[it.id]?.serials?.[s]);
          if (owner) other.push({ s, name: itemTitle(owner) });
          else missing.push(s);
        }
      }
      if (count || dups || missing.length || other.length) out.set(l.key, { missing, other, dups, count });
    }
    return out;
  }, [used, state, stockIn, editing, warehouseId, serialCheck]);
  const badSerialAt = useRef(0);
  const goToBadSerial = () => {
    const keys = lines.filter((l) => serialIssues.has(l.key)).map((l) => l.key);
    if (!keys.length) return;
    const key = keys[badSerialAt.current++ % keys.length]!;
    const row = document.querySelector<HTMLElement>(`tr[data-line="${key}"]`);
    if (!row) return;
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    row.classList.remove('line-flash');
    void row.offsetWidth;
    row.classList.add('line-flash');
    row.querySelector<HTMLTextAreaElement>('textarea[data-serials]')?.focus({ preventScroll: true });
  };

  // آخر سعر دفعه هالزبون (أو آخر سعر من هالمورد) لكل مادة، وآخر فاتورة إلو من نفس النوع
  const partyHistory = useMemo(() => {
    const last = new Map<string, { price: number; currency: string; date: string; unit: string }>();
    let lastInv: Invoice | null = null;
    if (!partyId) return { last, lastInv };
    for (const inv of state.invoices) {
      if (inv.partyId !== partyId || inv.kind !== kind || inv.voidEntryId || inv.id === editing?.id) continue;
      if (!lastInv || inv.date >= lastInv.date) lastInv = inv;
      for (const l of inv.lines) {
        if (!l.itemId) continue;
        const prev = last.get(l.itemId);
        if (!prev || inv.date >= prev.date) last.set(l.itemId, { price: l.price, currency: inv.currency, date: inv.date, unit: l.unit ?? '' });
      }
    }
    return { last, lastInv };
  }, [state.invoices, partyId, kind, editing?.id]);

  /** كرّر آخر فاتورة لهالزبون: نفس المواد والكميات، بأسعارها الحالية. */
  const repeatLast = () => {
    const inv = partyHistory.lastInv;
    if (!inv) return;
    const next: LineState[] = inv.lines
      .filter((l) => !l.itemId || state.items[l.itemId])
      .map((l) => {
        const item = l.itemId ? state.items[l.itemId]! : null;
        return { ...emptyLine(), itemId: l.itemId, description: item ? itemTitle(item) : l.description, unit: l.unit ?? '', qty: String(l.qty), price: item ? priceFor(item, l.unit ?? '') : toInput(state, l.price, inv.currency) };
      });
    setLines(withEmpty(next));
    notify(`انضافت مواد الفاتورة رقم ${inv.number} (${dateText(inv.date)})، راجع الكميات`);
  };

  /** بعد اختيار المادة: المؤشر على الكمية؛ Enter بالكمية أو السعر بينقل لسطر المادة الجاية. */
  // بالشاشات الصغيرة الأسطر بتنزّل خانة «أضف مادة» لتحت: منجيبها لنص الشاشة لحالها (مع مطرح لقائمة الاقتراحات) بدل ما يعمل سكرول
  const bringUp = (el: HTMLElement | null | undefined) => {
    if (!el) return;
    // عالكمبيوتر سطر «أضف مادة» ثابت تحت الشاشة: ما في داعي نحرّك الصفحة
    if (!IS_MOBILE && el.closest('tr.line-new')) return;
    const r = el.getBoundingClientRect();
    if (r.top < 80 || r.bottom > window.innerHeight * 0.6) el.scrollIntoView({ block: 'center' });
  };
  /**
   * المادة اللي انضافت (أو زادت كميتها): منروح لسطرها وبيضوي أخضر، حتى الزبون يشوف إنها انضافت
   * بدل ما يدوّر عليها (طلب زبون). بالكمبيوتر سطر الإضافة ثابت تحت فمنحسب حسابو.
   */
  const showLine = (sel: { key?: string; itemId?: string }) =>
    setTimeout(() => {
      const rows = [...document.querySelectorAll<HTMLElement>(sel.key ? `tr[data-line="${sel.key}"]` : `tr[data-item="${sel.itemId}"]`)];
      const row = rows[rows.length - 1];
      if (!row) return;
      const r = row.getBoundingClientRect();
      const sticky = !IS_MOBILE ? (document.querySelector<HTMLElement>('table.lines tr.line-new')?.getBoundingClientRect().height ?? 0) : 0;
      const bottom = window.innerHeight - sticky - (IS_MOBILE ? 90 : 10);
      if (r.top < 70 || r.bottom > bottom) row.scrollIntoView({ block: 'center' });
      row.classList.remove('line-added');
      void row.offsetWidth;
      row.classList.add('line-added');
    }, 40);
  const focusQty = (key: string) =>
    setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>(`tr[data-line="${key}"] .qty-cell input`);
      // المادة الجديدة بتنزل فوق سطر الإضافة الثابت: منخليها باينة
      if (!IS_MOBILE) input?.closest('tr')?.scrollIntoView({ block: 'nearest' });
      // السطر الفاضي اللي بعده (لإضافة المادة الجاية) لازم يضل باين
      bringUp(input?.closest('tr')?.nextElementSibling as HTMLElement | null);
      input?.select();
    }, 30);
  const focusNextItem = () =>
    setTimeout(() => {
      const rows = document.querySelectorAll<HTMLElement>('table.lines tbody tr');
      const input = rows[rows.length - 1]?.querySelector<HTMLInputElement>('.with-button input');
      input?.focus({ preventScroll: true });
      bringUp(input);
    }, 30);
  const enterNext = (e: { key: string; ctrlKey: boolean; preventDefault: () => void }) => {
    if (e.key === 'Enter' && !e.ctrlKey) {
      e.preventDefault();
      focusNextItem();
    }
  };

  // نحفظ الفاتورة المفتوحة مع كل تعديل (لتضل موجودة إذا راح على شاشة تانية)، والفاضية ما منحفظها
  const savedRef = useRef(false);
  useEffect(() => {
    if (editId || editing) return;
    window.dispatchEvent(new CustomEvent('wazn:draft', { detail: draftId }));
    return () => void window.dispatchEvent(new CustomEvent('wazn:draft', { detail: null }));
  }, [editId, editing, draftId]);
  useEffect(() => {
    // شاشة تعديل فاتورة ما بتحفظ «فاتورة مفتوحة» أبداً: بعد الحفظ الفاتورة القديمة بتنلغى فـediting بيصير
    // فاضي للحظة، وكانت تنحفظ كمسودة وتطلع بـ«+ جديدة» (تقرير التجربة B2)
    if (editId || editing || savedRef.current) return;
    if (!used.length && !partyId && !notes.trim()) return invoiceDrafts.remove(company, draftId);
    const data: DraftData = { partyId, date, currency, rateText, warehouseId, lines, discount, taxIds, paidText, payMode, cashAccountId, salesman, vatNumber, marketerId, notes, ref: refNo, priceList: listKey, extras: extraRows };
    invoiceDrafts.save(company, { id: draftId, kind, title: (partyId && state.parties[partyId]?.name) || (isSale ? 'زبون نقدي' : 'مورد نقدي'), count: used.length, updated: Date.now(), data });
  }, [editId, editing, company, draftId, kind, isSale, state.parties, used, partyId, date, currency, rateText, warehouseId, lines, discount, taxIds, paidText, payMode, cashAccountId, salesman, vatNumber, marketerId, notes, refNo, listKey, extraRows]);
  const preview = useMemo(() => {
    try {
      const amounts = used.map((l) => {
        const gross = Math.round(Number(cleanNumber(l.qty || '0')) * parsePrice(state, l.price, currency));
        return gross - parseDiscount(state, l.discount, currency, gross);
      });
      const subtotal = amounts.reduce((s, a) => s + a, 0);
      const disc = parseDiscount(state, discount, currency, subtotal);
      const t = computeTaxes(subtotal - disc, taxIds.map((id) => ({ ...state.taxes[id]!, active: true })));
      const discErr = isSale ? discountProblem(state, discount, currency, subtotal, user.role === 'owner') : null;
      return { amounts, subtotal, disc, taxes: t.taxes, total: t.total, error: discErr as string | null };
    } catch (e) {
      return { amounts: [] as number[], subtotal: 0, disc: 0, taxes: [], total: 0, error: (e as Error).message };
    }
  }, [used, discount, taxIds, currency, state]);

  // ربح الفاتورة وقت البيع (تقديري بمتوسط التكلفة الحالي)، بالعملة الأساسية. بينطفى من الإعدادات
  const profit = useMemo(() => {
    if (kind !== 'sale' || !can('profits.view') || state.info!.print?.profitWhileSelling !== true || !used.length || preview.error || !(rate > 0)) return null;
    const scale = 10 ** (state.currencies[base]!.decimals - state.currencies[currency]!.decimals);
    const revenue = Math.round((preview.subtotal - preview.disc) * rate * scale);
    let cost = 0;
    for (const l of used) {
      if (!l.itemId) continue;
      const item = state.items[l.itemId];
      const factor = (l.unit && item?.units?.find((u) => u.name === l.unit)?.factor) || 1;
      cost += itemUnitCost(state, l.itemId) * Number(l.qty || 0) * factor;
    }
    cost = Math.round(cost);
    return { revenue, cost, profit: revenue - cost };
  }, [kind, can, state, used, preview, rate, base, currency]);

  const paid = (() => {
    if (payMode === 'cash') return preview.total;
    if (payMode === 'credit') return 0;
    try {
      if (splitOn) return (mainText.trim() ? parseAmount(state, mainText, currency) : 0) + splitAmount;
      return paidText === null ? 0 : parseAmount(state, paidText, currency);
    } catch {
      return 0;
    }
  })();

  /**
   * حساب الزبون/المورد قبل هالفاتورة (كل العملات، محوّلة لعملة الفاتورة)، لحتى يبيّن وقت الكتابة
   * «عليه من قبل» و«بيصير عليه». بالتعديل منطرح الفاتورة القديمة نفسها.
   */
  const prevAccount = useMemo(() => {
    if (!partyId) return null;
    const by: Record<string, number> = {};
    const skip = editing ? new Set([editing.entryId]) : null;
    for (const e of state.entries) {
      if (skip?.has(e.id)) continue;
      for (const l of e.lines) if (l.partyId === partyId) by[l.currency] = (by[l.currency] ?? 0) + l.debit - l.credit;
    }
    const rates = ratesFor(currency, rateText);
    let total = 0;
    const parts: string[] = [];
    let missing = false;
    for (const [cur, v] of Object.entries(by)) {
      const dec = state.currencies[cur]?.decimals ?? 0;
      if (!v || (dec >= 2 && Math.abs(v) < 5 * 10 ** (dec - 2))) continue;
      const c = convertPrice(state, v, cur, currency, rates);
      if (c === null) missing = true;
      else total += Math.round(c);
      parts.push(money(state, Math.abs(v), cur));
    }
    if (!parts.length) return null;
    const sign = kind === 'sale' || kind === 'sale_return' ? 1 : -1; // موجب = بالاتجاه الطبيعي (الزبون عليه، أو نحنا علينا للمورد)
    return { total: sign * total, parts, multi: Object.keys(by).filter((c) => by[c]).length > 1 || !by[currency], missing };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partyId, state, editing, currency, rateText, kind]);

  // حساب جاري: المدفوع أكتر من الفاتورة ← الزيادة بتنسجّل دفعة من الدين القديم (سند قبض/دفع بنفس الصندوق)
  const extra = payMode === 'partial' && (kind === 'sale' || kind === 'purchase') && paid > preview.total ? paid - preview.total : 0;

  // منع الحفظ مرتين (Ctrl+Enter المتكرر أو كبستين سريعين): القفل من أول كبسة، وبعد حفظ ناجح بيضل شوي لحتى تنتقل الشاشة
  // (تقرير 2.0.14: كبستين عـ«حفظ» بفاتورة شراء آجلة عملوا فاتورتين ودين المورد تضاعف)
  const save = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    let ok: boolean | void = false;
    try {
      ok = await doSave();
    } finally {
      if (ok) setTimeout(() => (savingRef.current = false), 2000);
      else savingRef.current = false;
    }
  };
  const doSave = async (): Promise<boolean | void> => {
    if (serialIssues.size || used.some((l) => l.itemId && state.items[l.itemId]?.trackSerial && serialTokens(l.serials).length !== Number(l.qty) * (state.items[l.itemId]?.units?.find((u) => u.name === l.unit)?.factor ?? 1))) {
      setSerialCheck(true);
      badSerialAt.current = 0;
      setTimeout(goToBadSerial, 60);
      return notify('في أرقام تسلسلية مش مطابقة: البند صار بالأحمر', 'error');
    }
    if (preview.error) return notify(preview.error, 'error');
    if (currency !== base && !rate) return notify('أدخل سعر الصرف', 'error');
    if (splitOn && splitAmount > paid) return notify('الجزء من الصندوق التاني أكبر من المبلغ المدفوع', 'error');
    if (payMode !== 'cash' && !partyId) return notify(kind === 'sale_return' ? 'اختر العميل ليُسجَّل المرتجع له على حسابه' : kind === 'purchase_return' ? 'اختر المورد ليُسجَّل المرتجع عليه' : isSale ? 'اختر العميل ليُسجَّل الدين عليه' : 'اختر المورد ليُسجَّل الدين له', 'error');
    let extraCosts: ReturnType<typeof extraCostsOf> = [];
    if (kind === 'purchase' || kind === 'sale') {
      try {
        extraCosts = extraCostsOf(state, extraRows, currency);
      } catch (e) {
        return notify((e as Error).message, 'error');
      }
      if (extraCosts.some((x) => x.pay === 'supplier') && !partyId) return notify('التكلفة الإضافية «على حساب المورد»: اختار المورد بالفاتورة', 'error');
      if (extraCosts.some((x) => x.pay === 'party' && !x.partyId)) return notify('اختار الجهة اللي إلها التكلفة الإضافية (شركة الشحن أو المخلّص)', 'error');
    }
    // فاتورة شراء مدفوعة من الصندوق: إذا الصندوق ما فيه كفاية منسأل قبل ما يصير بالسالب
    if (kind === 'sale' && !(await checkBelowCost(state, can as (p: string) => boolean, notify, used.map((l) => ({ itemId: l.itemId, price: (() => { try { return parsePrice(state, l.price, currency); } catch { return 0; } })(), ...(l.unit ? { unit: l.unit } : {}) })), currency, date, currency !== base ? rate : undefined))) return;
    // تاريخ بعيد (سنة غلط): منسأل قبل (كانت تنحفظ 2030 و1990 بدون كلمة)
    if (!editing) {
      const days = (Date.parse(date) - Date.parse(today())) / 86400000;
      if ((days > 1 || days < -366) && !(await askConfirm(`تاريخ الفاتورة ${dateText(date)} ${days > 0 ? 'بالمستقبل' : 'قديم كتير'}. متأكد منه؟`))) return;
    }
    let capitalTopUp = 0;
    if (kind === 'purchase' && !editing) {
      // التكاليف الإضافية (نقل، جمركة) المدفوعة من نفس الصندوق بتنحسب كمان (كان التحذير ناقصها)
      const extrasFromBox = extraCosts.filter((x) => x.pay === 'cash' && (x.cashAccountId ?? cashId) === cashId).reduce((t, x) => t + x.amount, 0);
      const { choice, shortfall } = await purchaseCashChoice(state, cashId, currency, paid - splitAmount + Math.max(0, extra) + extrasFromBox);
      if (!choice) return;
      if (choice === 'credit') {
        setPayMode('credit');
        return notify(partyId ? 'صارت الفاتورة «دون دفع» (دين للمورد). راجعها واكبس حفظ' : 'صارت الفاتورة «دون دفع»: اختار المورد واكبس حفظ', partyId ? 'ok' : 'error');
      }
      if (choice === 'capital') capitalTopUp = shortfall;
    } else if (kind === 'sale_return' && !editing && !(await confirmCashOut(state, cashId, currency, paid + Math.max(0, extra)))) return;
    if (extra > 0 && !(await askConfirm(`المدفوع أكتر من الفاتورة بـ ${money(state, extra, currency)}. بتنسجّل الزيادة ${isSale ? 'مقبوضة من' : 'مدفوعة لـ'} ${state.parties[partyId!]?.name ?? ''} على حسابه الجاري؟`))) return;
    setSaving(true);
    try {
      const draft = {
        kind,
        date,
        partyId,
        currency,
        ...(currency !== base ? { rate } : {}),
        warehouseId,
        lines: used.map((l) => ({
          itemId: l.itemId,
          description: l.description,
          qty: Number(cleanNumber(l.qty)),
          ...(l.unit ? { unit: l.unit } : {}),
          price: parsePrice(state, l.price, currency),
          discount: parseDiscount(state, l.discount, currency, Math.round(Number(cleanNumber(l.qty || '0')) * parsePrice(state, l.price, currency))),
          ...(() => {
            const m = /^(\d+(?:\.\d+)?)%$|^%(\d+(?:\.\d+)?)$/.exec(cleanNumber(l.discount ?? ''));
            return m ? { discountPct: Math.min(100, Number(m[1] ?? m[2])) } : {};
          })(),
          ...(l.batch.trim() ? { batch: l.batch.trim() } : {}),
          ...(l.expiry ? { expiry: l.expiry } : {}),
          ...(serialTokens(l.serials).length ? { serials: serialTokens(l.serials) } : {}),
          ...(l.note?.trim() ? { note: l.note.trim() } : {}),
          ...(l.attrs ? { attributes: l.attrs } : {}),
          ...(l.weighing ? { weighing: l.weighing } : {}),
          ...(l.out && !l.itemId && kind === 'sale' ? { outCost: l.out.cost, outFrom: l.out.from, ...(l.out.party ? { outParty: l.out.party } : {}) } : {}),
          ...(l.account && !l.itemId && (kind === 'purchase' || kind === 'purchase_return') ? { accountId: l.account } : {}),
          ...(kind === 'purchase' && breakdown && l.parts && Object.values(l.parts).some((v) => v.trim())
            ? { costParts: { factory: parsePrice(state, l.parts.factory || '0', currency), shipping: parsePrice(state, l.parts.shipping || '0', currency), tax: parsePrice(state, l.parts.tax || '0', currency), customs: parsePrice(state, l.parts.customs || '0', currency), ...(l.parts.other?.trim() ? { other: parsePrice(state, l.parts.other, currency) } : {}) } }
            : {}),
        })),
        discount: preview.disc,
        taxIds,
        paid: extra > 0 ? preview.total : paid,
        cashAccountId: cashId,
        ...(splitAmount > 0 ? { split: [{ cashAccountId: splitBox, amount: splitAmount }] } : {}),
        ...(salesman.trim() ? { salesman: salesman.trim() } : {}),
        ...(kind === 'sale' && marketerId && isMarketer(state.parties[marketerId]) ? { marketerId } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(refNo.trim() ? { ref: refNo.trim() } : {}),
        ...(dueOverride !== null ? { dueDate: dueOverride } : {}),
        ...((kind === 'purchase' || kind === 'sale') && extraCosts.length ? { extras: extraCosts } : {}),
      };
      const res = editing ? await call<Invoice>('replaceInvoice', editing.id, draft) : await call<Invoice>('postInvoice', draft);
      // «البضاعة كانت عندي من قبل / من جيبتي»: الناقص بالصندوق بينسجّل رأس مال (سند قبض من رأس المال لنفس الصندوق)
      if (res && capitalTopUp > 0) {
        const v = await call('postVoucher', {
          kind: 'receipt',
          date,
          amount: capitalTopUp,
          currency,
          ...(currency !== base ? { rate } : {}),
          accountId: SYSTEM_ACCOUNTS.capital,
          cashAccountId: voucherBox,
          memo: `رأس مال: بضاعة أو مصاري من قبل (فاتورة شراء رقم ${res.value.number})`,
        });
        if (v) notify(`انسجّل ${money(state, capitalTopUp, currency)} رأس مال، والصندوق ما صار بالسالب`);
      }
      if (res && extra > 0) {
        const v = await call('postVoucher', {
          kind: isSale ? 'receipt' : 'payment',
          date,
          amount: extra,
          currency,
          ...(currency !== base ? { rate } : {}),
          partyId,
          cashAccountId: voucherBox,
          memo: `دفعة على الحساب مع ${INVOICE_KIND_NAMES[kind]} رقم ${res.value.number}`,
        });
        if (v) notify(`انسجّلت الزيادة ${money(state, extra, currency)} على حساب ${state.parties[partyId!]?.name ?? ''}`);
      }
      const latest: Record<string, Item> = {};
      if (res && setPrices) {
        // أسعار البيع الجديدة من فاتورة الشراء: سعر الصيدلية وسعر المورّد
        let n = 0;
        for (const l of used) {
          const item = l.itemId ? state.items[l.itemId] : null;
          if (!item || (!l.sell?.trim() && !l.dealer?.trim())) continue;
          const price = l.sell?.trim() ? parsePrice(state, l.sell, item.priceCurrency) : item.price;
          const dealerPrice = l.dealer?.trim() ? parsePrice(state, l.dealer, item.priceCurrency) : item.dealerPrice;
          if (price === item.price && dealerPrice === item.dealerPrice) continue;
          const next = { ...item, price, ...(dealerPrice !== undefined ? { dealerPrice } : {}) };
          if (await call('saveItem', next)) {
            latest[item.id] = next;
            n++;
          }
        }
        if (n) notify(`انحدّثت أسعار ${n} مادة`);
      }
      if (res && kind === 'sale' && can('items.manage') && state.info?.autoPriceFromSale !== false) {
        // مادة ما إلها سعر مبيع، والبائع كتب سعرها بالفاتورة: منحفظو على المادة لمرة الجاية (بنفس عملة السعر)
        let n = 0;
        for (const l of used) {
          const item = l.itemId ? (latest[l.itemId] ?? state.items[l.itemId]) : null;
          if (!item || item.price > 0 || !l.manualPrice || item.priceCurrency !== currency || !l.price.trim()) continue;
          let price = 0;
          try {
            price = parsePrice(state, l.price, currency);
          } catch {
            continue;
          }
          if (!(price > 0)) continue;
          latest[item.id] = { ...item, price };
          if (await call('saveItem', latest[item.id])) n++;
        }
        if (n) notify(`انحفظ سعر البيع على ${n} مادة لمرة الجاية`);
      }
      if (res && kind === 'purchase' && can('items.manage')) {
        // أماكن المواد بالمستودع (رف/ركن) اللي انكتبت أو تعدّلت على السطور
        for (const l of used) {
          const item = l.itemId ? (latest[l.itemId] ?? state.items[l.itemId]) : null;
          const edit = placeEdits[l.key];
          if (!item || item.kind !== 'stock' || edit === undefined || edit.trim() === itemPlace(item, warehouseId)) continue;
          latest[item.id] = withPlace(item, warehouseId, edit);
          await call('saveItem', latest[item.id]);
        }
      }
      if (res && savedDraft) {
        // المسودة انعتمدت وصارت فاتورة: بتنشال من المسودات
        await call('deleteDraft', savedDraft.id, kind, res.value.id);
      }
      if (res) {
        notify(editing ? `تم تعديل ${INVOICE_KIND_NAMES[kind]} رقم ${res.value.number}` : savedDraft ? `انعتمدت المسودة ${savedDraft.number} وصارت ${INVOICE_KIND_NAMES[kind]} رقم ${res.value.number}` : `تم حفظ ${INVOICE_KIND_NAMES[kind]} رقم ${res.value.number}`);
        if (!editing) {
          savedRef.current = true;
          invoiceDrafts.remove(company, draftId);
          autoSendInvoice(state, res.value, invoiceText, notify);
        }
        navigate('invoice', res.value.id);
        return true;
      }
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  /** «حفظ كمسودة»: بتنحفظ بالشركة (بتبيّن عكل الأجهزة) بدون أي أثر عالمخزون والحسابات، وبتنعتمد بعدين. */
  const saveAsDraft = async () => {
    if (savingRef.current) return;
    if (!used.length) return notify('أضف مادة واحدة على الأقل', 'error');
    if (preview.error) return notify(preview.error, 'error');
    savingRef.current = true;
    setSaving(true);
    try {
      const data: DraftData = { partyId, date, currency, rateText, warehouseId, lines, discount, taxIds, paidText, payMode, cashAccountId, salesman, vatNumber, marketerId, notes, ref: refNo, priceList: listKey, extras: extraRows };
      const snapshot = used.map((l) => {
        const item = l.itemId ? state.items[l.itemId] : null;
        const price = parsePrice(state, l.price || '0', currency);
        const qty = Number(cleanNumber(l.qty || '0'));
        const gross = Math.round(qty * price);
        const disc = parseDiscount(state, l.discount, currency, gross);
        return { description: l.description || (item ? itemTitle(item) : ''), qty, ...(l.unit || item?.unit ? { unit: l.unit || item!.unit } : {}), price, ...(disc ? { discount: disc } : {}), ...(l.note?.trim() ? { note: l.note.trim() } : {}) };
      });
      const res = await call<{ id: string; number: number }>('saveDraft', {
        id: savedDraft?.id ?? uid(),
        kind,
        date,
        partyId: partyId ?? null,
        title: (partyId && state.parties[partyId]?.name) || (isSale ? 'زبون نقدي' : 'مورد نقدي'),
        currency,
        lines: snapshot,
        subtotal: preview.subtotal,
        discount: preview.disc,
        taxes: preview.taxes.map((t) => ({ name: t.tax.name, amount: t.amount })),
        total: preview.total,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        data,
      });
      if (res) {
        savedRef.current = true;
        invoiceDrafts.remove(company, draftId);
        notify(`انحفظت المسودة رقم ${res.value.number} — ما أثّرت عالمخزون ولا الحسابات`);
        navigate('invoices', 'drafts');
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const returnKind = kind === 'sale' ? 'sale_return' : kind === 'purchase' ? 'purchase_return' : null;
  const allowDiscount = can('discount.give');
  const warehouses = Object.values(state.warehouses);

  return (
    <div className="page invoice-editor" onKeyDown={(e) => e.key === 'Enter' && e.ctrlKey && void save()}>
      <PageHeader title={editing ? `تعديل ${INVOICE_KIND_NAMES[kind]} رقم ${editing.number}` : INVOICE_KIND_NAMES[kind]}>
        {editing && <button onClick={() => navigate('invoice', editing.id)}>إلغاء التعديل</button>}
        {!editing && (
          <button onClick={() => navigate(kind, `draft:${uid()}`)} title="بتضل هالفاتورة مفتوحة وبترجعلها من الشريط فوق">
            <Icon name="plus" size={16} /> فاتورة جديدة مع هي
          </button>
        )}
        {!editing && returnKind && can(returnKind === 'sale_return' ? 'returns.create' : 'purchases.create') && <button onClick={() => navigate(returnKind)}>{INVOICE_KIND_NAMES[returnKind]}</button>}
        {!IS_MOBILE && kind === 'purchase' && lines.some((l) => l.itemId) && (
          <button data-editor-labels onClick={() => setLabelSheet(invoiceLabelItems(state, lines.map((l) => ({ itemId: l.itemId, qty: Number(cleanNumber(l.qty || '0')) || 0, factor: l.itemId ? (state.items[l.itemId]?.units?.find((u) => u.name === l.unit)?.factor ?? 1) : 1 }))))}>
            <Icon name="printer" size={16} /> طباعة ملصقات
          </button>
        )}
      </PageHeader>
      {labelSheet && <LabelSheet items={labelSheet.items} qty={labelSheet.qty} onClose={() => setLabelSheet(null)} />}
      {savedDraft && !editing && (
        <div className="banner draft-banner">
          عم تشتغل على <b>المسودة رقم {savedDraft.number}</b>. «حفظ الفاتورة» بيعتمدها (بتصير فاتورة حقيقية وبتتحرّك البضاعة والحسابات)، و«حفظ كمسودة» بيحفظ التعديلات بس.
        </div>
      )}
      {editing && <div className="banner">عم تعدّل الفاتورة رقم {editing.number}. لما تحفظ، القديمة بتنلغى وبتنسجّل هي بنفس الرقم، والمخزون والحسابات بيتصلّحوا لحالهن (والقديمة بتضل بالسجل ملغاة).</div>}

      <section className="card form-grid four">
        <Field label={isSale ? 'العميل' : 'المورد'}>
          <div className="with-button">
            <Picker
              options={invoicePartyOptions(state, isSale ? 'customer' : 'supplier')}
              value={partyId}
              onChange={changeParty}
              placeholder={isSale ? 'زبون نقدي (اختياري)' : 'مورد نقدي (اختياري)'}
              {...(can('parties.manage')
                ? {
                    createLabel: isSale ? 'زبون جديد' : 'مورد جديد',
                    onCreate: (name: string) => {
                      typedParty.current = name;
                      setNewParty(true);
                    },
                  }
                : {})}
            />
            {partyId && (
              <button type="button" className="icon" title="إزالة" onClick={() => changeParty(null)}>
                <Icon name="close" size={16} />
              </button>
            )}
            {can('parties.manage') && (
              <button
                type="button"
                className="icon"
                title="إضافة جديد"
                // الاسم المكتوب بالبحث بينقرا قبل ما تفقد الخانة الفوكس، وبيتعبّى بالنموذج
                onMouseDown={(e) => (typedParty.current = e.currentTarget.closest('.with-button, .field')?.querySelector<HTMLInputElement>('input')?.value.trim() ?? '')}
                onClick={() => setNewParty(true)}
              >
                <Icon name="plus" size={16} />
              </button>
            )}
          </div>
          {isSale && (feature('priceTiers') || !!state.info?.priceLists?.some((l) => !l.archived) || partyPriceList(party) !== 'retail') ? (
            <div className="price-list-pick">
              <small>قائمة الأسعار:</small>
              <PriceListSelect value={listKey ?? partyPriceList(party)} onChange={changeList} disabled={lockPrice} party={party} />
              {listKey && listKey !== partyPriceList(party) && <small className="tier-chip">مش قائمة الزبون</small>}
            </div>
          ) : (
            party?.priceTier && party.priceTier !== 'retail' && <small className="tier-chip">أسعار {PRICE_TIER_NAMES[party.priceTier]}</small>
          )}
          {!editing && partyHistory.lastInv && !used.length && (
            <button type="button" className="link repeat-last" onClick={repeatLast}>
              ↻ كرّر آخر فاتورة إلو (رقم {partyHistory.lastInv.number}، {dateText(partyHistory.lastInv.date)})
            </button>
          )}
        </Field>
        <Field label="التاريخ">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {showDue && (
          <Field label={party?.payDays ? `تاريخ الاستحقاق (مهلة ${party.payDays} يوم)` : 'تاريخ الاستحقاق'}>
            <input type="date" value={dueValue} min={date} onChange={(e) => setDueOverride(e.target.value)} aria-label="تاريخ الاستحقاق" />
          </Field>
        )}
        <Field label={kind === 'purchase' || kind === 'purchase_return' ? 'رقم فاتورة المورد' : 'رقم الفاتورة'}>
          <input value={refNo} onChange={(e) => setRefNo(e.target.value)} maxLength={40} placeholder={kind === 'purchase' || kind === 'purchase_return' ? 'اختياري' : `تلقائي: ${editing?.number ?? (state.counters[kind] ?? 0) + 1}`} aria-label="رقم المرجع" title="اكتب رقم تاني إذا بدك غير الرقم التلقائي (رقم الدفتر مثلاً)" />
        </Field>
        <Field label="العملة">
          <CurrencySelect value={currency} onChange={changeCurrency} />
        </Field>
        {currency !== base && (
          <Field label={invertRate ? `سعر الصرف: 1 ${state.currencies[base]?.symbol} = ؟ ${state.currencies[currency]?.symbol}` : `سعر الصرف: 1 ${state.currencies[currency]?.symbol} = ؟ ${state.currencies[base]?.symbol}`}>
            <input value={rateText} placeholder={storedRate ? String(rateToInput(state, currency, storedRate)) : 'أدخل السعر'} onChange={(e) => changeRate(e.target.value)} inputMode="decimal" />
          </Field>
        )}
        {warehouses.length > 1 && (
          <Field label={kind === 'sale' ? 'المستودع (بينقص منه)' : 'المستودع'}>
            <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {warehouseLabel(w)}
                </option>
              ))}
            </select>
          </Field>
        )}
        {kind === 'sale' && marketers.length > 0 && (
          <Field label="عن طريق مسوّق (ما بيطلع بالفاتورة)">
            <select value={marketerId} onChange={(e) => setMarketerId(e.target.value)}>
              <option value="">— لأ —</option>
              {marketers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({marketerTerms(m)})
                </option>
              ))}
            </select>
            {marketerId && marketerId === partyId && <small className="bad">المسوّق هو نفسه الزبون: ما بتنحسبله عمولة على هالفاتورة (وما بتنخصم من حسابه)</small>}
            {marketerId && marketerId !== partyId && isMarketer(state.parties[marketerId]) && (state.parties[marketerId]!.commissionMode !== 'profit' && state.parties[marketerId]!.commissionMode !== undefined ? true : can('profits.view')) && <small className="muted">عمولتو {marketerTerms(state.parties[marketerId]!)}، بتنحسب وبتنسجّل لما تحفظ</small>}
          </Field>
        )}
        {state.info?.vatNumber && (
          <Field label="الرقم الضريبي (للمحل، ثابت)">
            <input value={state.info.vatNumber} readOnly dir="ltr" title="بينطبع عكل الفواتير. بيتغيّر من الإعدادات ← الشركة" />
          </Field>
        )}
        {state.info?.taxNumber && (
          <Field label="السجل التجاري (للمحل، ثابت)">
            <input value={state.info.taxNumber} readOnly dir="ltr" title="بينطبع عكل الفواتير. بيتغيّر من الإعدادات ← الشركة" />
          </Field>
        )}
        {feature('salesmen') && isSale && (
          <Field label="المندوب">
            <input value={salesman} onChange={(e) => setSalesman(e.target.value)} list="salesmen" />
            <datalist id="salesmen">
              {salesmen.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
        )}
      </section>

      <section className="card">
        <div className="scan-row">
          <ScanInput onScan={scan} placeholder={feature('serials') ? 'امسح الباركود أو اكتب الرمز / آخر أرقام الـ IMEI ثم Enter' : 'امسح الباركود (أو باركود الميزان) أو اكتب الرمز / رقم القطعة ثم Enter'} />
        </div>
        {kind === 'purchase' && (
          <label className="check cost-toggle">
            <input type="checkbox" checked={breakdown} onChange={(e) => toggleBreakdown(e.target.checked)} /> تفصيل تكلفة القطعة (سعر المعمل + الشحن + الضريبة + الجمارك) وسعر المبيع
          </label>
        )}
        {setPrices && dealersMode && (
          <div className="sell-prices-bar">
            <span className="muted">
              أسعار البيع: اكتب سعر الصيدلية وسعر المورّد تحت كل مادة، أو احسبهن من سعر الشراء
              {margins.retailMargin || margins.dealerMargin ? ` (ربح الصيدلية ${margins.retailMargin ?? 0}% · المورّد ${margins.dealerMargin ?? 0}%)` : ' (حط نسب الربح من شاشة الموردين)'}
            </span>
            {(margins.retailMargin || margins.dealerMargin) && (
              <button type="button" className="small" onClick={fillPrices}>
                احسب الأسعار بالنسب
              </button>
            )}
          </div>
        )}
        <div className="lines-mode button-row" role="group" aria-label="شكل السطور">
          <button type="button" className={`small ${linesTable ? '' : 'primary'}`} onClick={() => setLinesTable(false)}>
            بطاقات
          </button>
          <button type="button" className={`small ${linesTable ? 'primary' : ''}`} onClick={() => setLinesTable(true)}>
            جدول
          </button>
        </div>
        {serialIssues.size > 0 && (
          <div className="serial-alert" role="alert">
            <span>{serialIssues.size === 1 ? 'في بند أرقامه التسلسلية مش مطابقة (صار بالأحمر)' : `في ${serialIssues.size} بنود أرقامهن التسلسلية مش مطابقة (صاروا بالأحمر)`}</span>
            <button type="button" className="small" onClick={goToBadSerial}>
              {serialIssues.size === 1 ? 'روح للبند' : 'روح للبند الجاي'}
            </button>
          </div>
        )}
        <table className="table lines">
          <thead>
            <tr>
              <th style={{ width: '32%' }}>المادة / البيان</th>
              <th>الوحدة</th>
              <th>الكمية</th>
              <th>السعر</th>
              {allowDiscount && <th>الخصم</th>}
              <th className="num">المجموع</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const item = l.itemId ? state.items[l.itemId] : null;
              // عند التعديل: الكمية اللي بالفاتورة القديمة بترجع للمستودع قبل الجديدة
              const back = editing && editing.warehouseId === warehouseId && item ? editing.lines.filter((x) => x.itemId === item.id).reduce((s, x) => s + x.qty * (x.factor ?? 1), 0) * (stockIn ? -1 : 1) : 0;
              const stock = item?.kind === 'stock' ? (state.stock[item.id]?.qty[warehouseId] ?? 0) + back : null;
              const factor = item?.units?.find((u) => u.name === l.unit)?.factor ?? 1;
              const short = !stockIn && stock !== null && Number(l.qty) * factor > stock;
              const idx = used.indexOf(l);
              const batches = item?.trackExpiry ? Object.values(state.stock[item.id]?.batches ?? {}).filter((b) => b.warehouseId === warehouseId && b.qty > 0) : [];
              return (
                <tr
                  key={l.key}
                  data-line={l.key}
                  data-item={l.itemId ?? undefined}
                  className={[!l.itemId && !l.description ? 'line-new' : '', serialIssues.has(l.key) ? 'line-bad' : ''].filter(Boolean).join(' ') || undefined}
                  onContextMenu={(e) => {
                    if (!l.itemId || (e.target as HTMLElement).closest('input, textarea, select')) return;
                    e.preventDefault();
                    setLineMenu({ key: l.key, x: e.clientX, y: e.clientY });
                  }}
                >
                  <td className="line-cell-item">
                    {l.itemId ? (
                      <div className="line-item">
                        <strong>{l.description}</strong>
                        <small>
                          {[item?.code, item?.partNumber, stock !== null && can('stock.qty') ? `الرصيد: ${stock}` : null].filter(Boolean).join(' · ')}
                          {short && <span className="bad"> — الكمية أكبر من الرصيد</span>}
                        </small>
                        {kind === 'purchase' && breakdown && (
                          <span className="cost-parts">
                            {(
                              [
                                ['factory', 'سعر المعمل'],
                                ['shipping', 'الشحن'],
                                ['tax', 'الضريبة'],
                                ['customs', 'الجمارك'],
                                ['other', 'مصاريف تانية'],
                              ] as const
                            ).map(([k, label]) => (
                              <label key={k}>
                                {label}
                                <input className="num-input" inputMode="decimal" value={l.parts?.[k] ?? ''} onChange={(e) => setPart(l.key, k, e.target.value)} placeholder="0" />
                              </label>
                            ))}
                            <label className="cost-full">
                              = الكلفة الكاملة للقطعة
                              <input className="num-input" inputMode="decimal" value={l.price} onChange={(e) => setFullCost(l.key, e.target.value)} placeholder="0" />
                            </label>
                            {(() => {
                              try {
                                const q = Number(String(l.qty).replace(',', '.'));
                                const p = l.price.trim() ? parsePrice(state, l.price, currency) : 0;
                                if (!(q > 0) || !p) return null;
                                return <small className="cost-sum">الكلفة الكاملة للكمية ({qtyText(q)}): {money(state, Math.round(q * p), currency)}</small>;
                              } catch {
                                return null;
                              }
                            })()}
                          </span>
                        )}
                        {setPrices && !dealersMode && (
                          <span className="sell-prices">
                            <label>
                              سعر المبيع
                              <input className="num-input" inputMode="decimal" placeholder={item ? toInput(state, item.price, item.priceCurrency) : ''} value={l.sell ?? ''} onChange={(e) => setLine(l.key, { sell: e.target.value })} />
                            </label>
                            {(() => {
                              try {
                                const cost = l.price.trim() ? parsePrice(state, l.price, currency) : 0;
                                const sell = l.sell?.trim() && item ? parsePrice(state, l.sell, item.priceCurrency) : 0;
                                if (!cost || !sell || item?.priceCurrency !== currency) return null;
                                const pct = Math.round(((sell - cost) / cost) * 100);
                                return <small className={pct < 0 ? 'bad' : 'good'}>ربح {pct}% ({toInput(state, Math.round((sell - cost) * 1e6) / 1e6, currency)} بالقطعة)</small>;
                              } catch {
                                return null;
                              }
                            })()}
                          </span>
                        )}
                        {item && (() => {
                          // خيارات الصنف (اللون، الوزن، الحجم...): من بطاقته، وبتتغيّر لهالبيعة بس، وبتنطبع بالفاتورة
                          const all = [...new Set([...attributesFor(profile, item.category), ...Object.keys(l.attrs ?? {})])];
                          if (!all.length) return null;
                          // الفاضية مطوية تحت «+ تفاصيل» (كانت الماركة/اللون/النكهة تطلع بكل سطر وتشوّش)
                          const filled = all.filter((a) => l.attrs?.[a]?.trim());
                          const names = openAttrs.has(l.key) ? all : filled;
                          if (!names.length)
                            return (
                              <button type="button" className="link line-attrs-more" title={all.join('، ')} onClick={() => setOpenAttrs((x) => new Set(x).add(l.key))}>
                                {IS_MOBILE ? `+ تفاصيل (${all.join('، ')})` : '+ تفاصيل'}
                              </button>
                            );
                          return (
                            <span className="line-attrs">
                              {Object.entries(ATTRIBUTE_SUGGESTIONS).map(([a, vals]) => (
                                <datalist key={a} id={`attr-sug-${a}-${l.key}`}>
                                  {vals.map((v) => (
                                    <option key={v} value={v} />
                                  ))}
                                </datalist>
                              ))}
                              {names.map((a) => (
                                <label key={a}>
                                  {a}
                                  <input
                                    value={l.attrs?.[a] ?? ''}
                                    list={ATTRIBUTE_SUGGESTIONS[a] ? `attr-sug-${a}-${l.key}` : undefined}
                                    placeholder="—"
                                    onChange={(e) => setLine(l.key, { attrs: { ...(l.attrs ?? {}), [a]: e.target.value } })}
                                  />
                                </label>
                              ))}
                              {names.length < all.length && (
                                <button type="button" className="link line-attrs-more" onClick={() => setOpenAttrs((x) => new Set(x).add(l.key))}>
                                  + تفاصيل
                                </button>
                              )}
                            </span>
                          );
                        })()}
                        {setPrices && dealersMode && (
                          <span className="sell-prices">
                            <label>
                              سعر الصيدلية
                              <input className="num-input" inputMode="decimal" placeholder={suggest(l, margins.retailMargin) || (item ? toInput(state, item.price, item.priceCurrency) : '')} value={l.sell ?? ''} onChange={(e) => setLine(l.key, { sell: e.target.value })} />
                            </label>
                            <label>
                              سعر المورّد
                              <input className="num-input" inputMode="decimal" placeholder={suggest(l, margins.dealerMargin) || (item?.dealerPrice ? toInput(state, item.dealerPrice, item.priceCurrency) : '')} value={l.dealer ?? ''} onChange={(e) => setLine(l.key, { dealer: e.target.value })} />
                            </label>
                          </span>
                        )}
                        {kind === 'purchase' && item?.kind === 'stock' && can('items.manage') &&
                          (IS_MOBILE || openPlace.has(l.key) ? (
                            <label className="line-place">
                              المكان
                              <PlaceInput warehouseId={warehouseId} selfId={item.id} value={placeEdits[l.key] ?? itemPlace(item, warehouseId)} onChange={(v) => setPlaceEdits((p) => ({ ...p, [l.key]: v }))} />
                            </label>
                          ) : (
                            <button type="button" className="link line-place-add" data-place-open onClick={() => setOpenPlace((x) => new Set(x).add(l.key))}>
                              {(placeEdits[l.key] ?? itemPlace(item, warehouseId)) ? `المكان: ${placeEdits[l.key] ?? itemPlace(item, warehouseId)}` : '+ المكان'}
                            </button>
                          ))}
                        {l.weighing && <small className="weigh-note">{weighingText(l.weighing, l.unit || item?.unit || 'كغ')}</small>}
                        {item?.trackExpiry &&
                          (stockIn ? (
                            <span className="line-extra">
                              <input placeholder="رقم الدفعة" value={l.batch} onChange={(e) => setLine(l.key, { batch: e.target.value })} />
                              <input type="date" title="تاريخ الصلاحية" value={l.expiry} onChange={(e) => setLine(l.key, { expiry: e.target.value })} />
                            </span>
                          ) : (
                            batches.length > 0 && (
                              <select className="line-extra" value={l.batch} onChange={(e) => setLine(l.key, { batch: e.target.value })}>
                                <option value="">الأقرب انتهاءً تلقائياً</option>
                                {batches.map((b) => (
                                  <option key={b.batch} value={b.batch}>
                                    {b.batch} — {b.expiry ?? ''} ({b.qty})
                                  </option>
                                ))}
                              </select>
                            )
                          ))}
                        {item?.trackSerial && (
                          <SerialsBox
                            lineKey={l.key}
                            value={l.serials}
                            need={Number(l.qty) * factor}
                            placeholder={`الأرقام التسلسلية / IMEI (${Number(l.qty) * factor}) مفصولة بمسافة`}
                            onChange={(v) => {
                              // الكمية بتلحق عدد الأرقام لما يزيدوا (الجوال: كتبت أو صوّرت 3 IMEI ← الكمية 3)
                              const n = serialTokens(v).length;
                              setLine(l.key, { serials: v, ...(n > Number(l.qty || 0) * factor ? { qty: String(Math.ceil(n / factor)) } : {}) });
                            }}
                            issue={serialIssues.get(l.key)}
                          />
                        )}
                        {/* ملاحظة على السطر: رقم اشتراك، لون، مقاس... بتنطبع تحت اسم المادة */}
                        {l.note !== undefined ? (
                          <input
                            className="line-extra line-note"
                            placeholder="ملاحظة على هالسطر (رقم اشتراك، لون، تفاصيل…) بتنطبع تحت المادة"
                            value={l.note}
                            autoFocus={!l.note}
                            onChange={(e) => setLine(l.key, { note: e.target.value })}
                            onBlur={(e) => !e.target.value.trim() && setLine(l.key, { note: undefined })}
                          />
                        ) : (
                          <button type="button" className="link line-note-add" onClick={() => setLine(l.key, { note: '' })}>
                            + ملاحظة
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="line-new-pick">
                        <div className="with-button" onFocus={(e) => bringUp(e.currentTarget)}>
                          <Picker options={items} value={null} onChange={(id) => chooseItem(l.key, id)} placeholder="ابحث عن مادة..." filter={(o, q) => itemMatches((o as (typeof items)[number]).item, q)} />
                          {can('items.manage') && (
                            <button type="button" className="icon" title="مادة جديدة" onClick={() => setNewItem(l.key)}>
                              <Icon name="plus" size={16} />
                            </button>
                          )}
                        </div>
                        <input
                          className="line-desc"
                          placeholder={isSale ? 'أو اكتب خدمة (أجور يد مثلاً)' : 'أو اكتب بياناً (مصاريف شحن مثلاً)'}
                          value={l.description}
                          onChange={(e) => setLines((ls) => withEmpty(ls.map((x) => (x.key === l.key ? { ...x, description: e.target.value } : x))))}
                        />
                        {!isSale && l.description.trim() && (
                          <select className="line-account" value={l.account ?? ''} onChange={(e) => setLine(l.key, { account: e.target.value || undefined })} data-line-account title="وين بينسجّل بشجرة الحسابات">
                            <option value="">على حساب: مصاريف متنوعة</option>
                            {purchaseAccounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                على حساب: {a.name} ({a.type === 'asset' ? 'أصل ثابت' : 'مصروف'})
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}
                  </td>
                  <td data-label="الوحدة">
                    {item?.units?.length ? (
                      <select value={l.unit} onChange={(e) => setLine(l.key, { unit: e.target.value, price: priceFor(item, e.target.value) })}>
                        <option value="">{item.unit}</option>
                        {item.units.map((u) => (
                          <option key={u.name} value={u.name}>
                            {u.name} ({u.factor})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="muted">{item?.unit}</span>
                    )}
                  </td>
                  <td data-label="الكمية">
                    <div className="qty-cell">
                      <input
                        className={`num-input${/[A-Za-z\u0621-\u064A]/.test(l.qty) ? ' invalid' : ''}`}
                        value={l.qty}
                        title={l.weighing ? 'الكمية من الوزنات — اكبس زر الميزان لتعدّلها' : feature('poultry') ? 'فيك تكتب الوزنات: 99+110+114' : undefined}
                        onChange={(e) => {
                          const { weighing: _w, ...rest } = l;
                          setLines((ls) => ls.map((x) => (x.key === l.key ? { ...rest, qty: e.target.value } : x)));
                        }}
                        onBlur={(e) => {
                          const ws = weightsFromQty(e.target.value);
                          if (ws?.length) setLine(l.key, { qty: String(Math.round(ws.reduce((a, b) => a + b, 0) * 1000) / 1000), weighing: { weights: ws } });
                        }}
                        inputMode="decimal"
                        onKeyDown={enterNext}
                      />
                      {item && (
                        <ScaleButton
                          className="icon"
                          unit={l.unit || item.unit}
                          onWeight={(q) => {
                            const { weighing: _w, ...rest } = l;
                            setLines((ls) => ls.map((x) => (x.key === l.key ? { ...rest, qty: String(q) } : x)));
                          }}
                        />
                      )}
                      {feature('stoneblocks') && (l.itemId || l.description) && (
                        <button type="button" className="icon" title="قياس: طول × عرض × سماكة × عدد" onClick={() => setMeasureLine(l.key)}>
                          <Icon name="ruler" size={15} />
                        </button>
                      )}
                      {feature('poultry') && (l.itemId || l.description) && (
                        <button type="button" className={`icon${l.weighing ? ' on' : ''}`} title={l.weighing ? `${l.weighing.weights.length} وزنات` : 'وزنات قفص قفص'} onClick={() => setWeighLine(l.key)}>
                          <Icon name="weight" size={15} />
                        </button>
                      )}
                    </div>
                  </td>
                  <td data-label="السعر">
                    <input className={`num-input${priceInvalid(state, l.price, currency) || belowCost(l) ? ' invalid' : ''}`} value={l.price} readOnly={lockPrice && !!l.itemId} title={lockPrice && l.itemId ? 'ما عندك صلاحية تغيير السعر' : belowCost(l) ? 'السعر أقل من سعر الكلفة: رح تبيع بخسارة' : undefined} onChange={(e) => setLine(l.key, { price: e.target.value, manualPrice: true, src: priceSrc(e.target.value) })} inputMode="decimal" onKeyDown={enterNext} />
                    {!(lockPrice && l.itemId) && (() => {
                      const h = l.itemId ? partyHistory.last.get(l.itemId) : undefined;
                      if (!h || (h.unit || '') !== (l.unit || '')) return null;
                      const v = h.currency === currency ? h.price : convertPrice(state, h.price, h.currency, currency, ratesFor(currency, rateText));
                      if (v === null) return null;
                      const text = toInput(state, v, currency);
                      if (text === l.price) return <small className="last-price same">نفس آخر سعر ({dateText(h.date)})</small>;
                      return (
                        <button type="button" className="last-price" title="اكبس لتحط هالسعر" onClick={() => setLine(l.key, { price: text, manualPrice: true, src: { amount: v, currency } })}>
                          آخر مرة: {money(state, v, currency)} ({dateText(h.date)})
                        </button>
                      );
                    })()}
                  </td>
                  {allowDiscount && (
                    <td data-label="الخصم">
                      {IS_MOBILE || l.discount || openDisc.has(l.key) ? (
                        <DiscountPair state={state} currency={currency} of={Math.round(Number(cleanNumber(l.qty || '0')) * parsePrice(state, l.price, currency))} value={l.discount} onChange={(v) => setLine(l.key, { discount: v })} />
                      ) : (
                        (l.itemId || l.description) && (
                          <button type="button" className="link line-disc-add" data-disc-open onClick={() => setOpenDisc((x) => new Set(x).add(l.key))}>
                            + خصم
                          </button>
                        )
                      )}
                    </td>
                  )}
                  <td className="num" data-label="المجموع">
                    {idx >= 0 && l.itemId && !lockPrice ? (
                      <LineTotal
                        shown={money(state, preview.amounts[idx] ?? 0, currency)}
                        initial={toInput(state, preview.amounts[idx] ?? 0, currency)}
                        onSet={(text) => {
                          // اكتب المجموع اللي بدك ياه للسطر، والبرنامج بيحسب سعر الوحدة
                          let total = 0;
                          try {
                            total = parseAmount(state, text, currency);
                          } catch {
                            return notify('اكتب رقم صحيح', 'error');
                          }
                          const q = Number(String(l.qty).replace(',', '.'));
                          if (!(q > 0) || total < 0) return notify('اكتب الكمية أولاً', 'error');
                          const price = toInput(state, Math.round((total / q) * 1e6) / 1e6, currency);
                          setLine(l.key, { price, discount: '', manualPrice: true, src: priceSrc(price) });
                        }}
                      />
                    ) : idx >= 0 ? (
                      money(state, preview.amounts[idx] ?? 0, currency)
                    ) : (
                      ''
                    )}
                  </td>
                  <td className="line-cell-remove">
                    {(l.itemId || l.description) && (
                      <button className="icon" title="حذف السطر" onClick={() => setLines((ls) => withEmpty(ls.filter((x) => x.key !== l.key)))}>
                        <Icon name="close" size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {kind === 'purchase' && <ExtraCostsEditor state={state} rows={extraRows} onChange={setExtraRows} currency={currency} boxes={sameBoxes} lockedBox={lockedBox} goodsTotal={preview.subtotal - preview.disc} />}
      {kind === 'sale' && (extraRows.length > 0 || can('vouchers.create') || can('profits.view')) && <ExtraCostsEditor sale state={state} rows={extraRows} onChange={setExtraRows} currency={currency} boxes={sameBoxes} lockedBox={lockedBox} goodsTotal={preview.subtotal - preview.disc} />}

      <div className="invoice-bottom">
        <section className="card form-grid">
          <Field label="ملاحظات" wide>
            <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          {Object.values(state.taxes).some((t) => t.percent > 0) && (
            <div className="field wide">
              <span>الضرائب</span>
              <div className="checks">
                {Object.values(state.taxes)
                  .filter((t) => t.percent > 0)
                  .map((t) => (
                    <label key={t.id}>
                      <input type="checkbox" checked={taxIds.includes(t.id)} onChange={(e) => setTaxIds(e.target.checked ? [...taxIds, t.id] : taxIds.filter((x) => x !== t.id))} />
                      {t.name} ({t.percent}%)
                    </label>
                  ))}
              </div>
            </div>
          )}
        </section>

        <section className="card totals">
          <div className="kv">
            <span>مجموع الكمية</span>
            <strong className="qty-total">
              {qtyTotalText(
                lines
                  .filter((l) => l.itemId || l.description.trim())
                  .map((l) => ({ qty: Number(cleanNumber(l.qty || '0')) || 0, unit: l.unit || (l.itemId ? state.items[l.itemId]?.unit : undefined) })),
              )}
            </strong>
            <span>المجموع</span>
            <strong>{money(state, preview.subtotal, currency)}</strong>
            {allowDiscount && (
              <>
                <span>خصم على الفاتورة</span>
                <DiscountPair state={state} currency={currency} of={preview.subtotal} value={discount} onChange={setDiscount} />
              </>
            )}
            {preview.taxes.map((t) => (
              <span key={t.tax.id} style={{ display: 'contents' }}>
                <span>{t.tax.name}</span>
                <strong>{money(state, t.amount, currency)}</strong>
              </span>
            ))}
            <span className="grand">الإجمالي</span>
            <strong className="grand">{money(state, preview.total, currency)}</strong>
            {currency !== base && rate > 0 && (
              <>
                <span>المقابل</span>
                <strong className="muted">{money(state, Math.round(preview.total * rate * 10 ** (state.currencies[base]!.decimals - state.currencies[currency]!.decimals)), base)}</strong>
              </>
            )}
          </div>
          {profit && (
            <div className={`profit-box ${profit.profit < 0 ? 'loss' : ''}`} title="صافي المبيع بدون الضريبة ناقص تكلفة البضاعة (بمتوسط التكلفة الحالي)">
              <span>{profit.profit < 0 ? 'خسارة الفاتورة' : 'ربح الفاتورة'}</span>
              <strong>{money(state, Math.abs(profit.profit), base)}</strong>
              {profit.revenue > 0 && <small>{Math.round((profit.profit / profit.revenue) * 100)}% · التكلفة {money(state, profit.cost, base)}</small>}
            </div>
          )}
          <PaySwitch kind={kind} mode={payMode} onChange={setPayMode} cashOnly={cashOnly} />
          {(() => {
            // زبون ومورد بنفس الوقت (طلب زبون): شراء من حدا عليه إلنا، أو بيع لحدا إلو علينا، والفاتورة «مدفوعة كاملة»
            // ما بتنقص من حسابه. منقترح «دون دفع» فبتنخصم من رصيده
            if ((kind !== 'sale' && kind !== 'purchase') || payMode === 'credit' || cashOnly || !partyId || editing || !can('balances.view')) return null;
            const bal = partyBalance(state, partyId).byCurrency[currency] ?? 0;
            const against = isSale ? bal < 0 : bal > 0;
            if (!against) return null;
            const p = state.parties[partyId];
            return (
              <p className="small-note offset-hint">
                {isSale ? `إلو علينا ${money(state, -bal, currency)}` : `عليه إلنا ${money(state, bal, currency)}`} ({p?.name}). إذا هالفاتورة مقابل حسابه ومش {isSale ? 'مقبوضة' : 'مدفوعة'} نقداً، اختار «{isSale ? 'دون قبض' : 'دون خصم'}» فبتنخصم من رصيده.{' '}
                <button type="button" className="link" onClick={() => setPayMode('credit')}>
                  خصمها من حسابه
                </button>
              </p>
            );
          })()}
          {payMode !== 'cash' && !partyId && <p className="bad small-note">{kind === 'sale_return' ? 'اختر العميل في الأعلى ليُسجَّل المرتجع له' : kind === 'purchase_return' ? 'اختر المورد في الأعلى ليُسجَّل المرتجع عليه' : isSale ? 'اختر العميل في الأعلى ليُسجَّل الدين عليه' : 'اختر المورد في الأعلى ليُسجَّل الدين له'}</p>}
          <div className="kv">
            {payMode === 'partial' && !splitOn && (
              <>
                <span>{kind === 'sale' || kind === 'purchase_return' ? 'المقبوض' : 'المدفوع'}</span>
                <input className="num-input" autoFocus value={paidText ?? ''} placeholder="0" onChange={(e) => setPaidText(e.target.value)} inputMode="decimal" />
                {extra > 0 && <small className="good" style={{ gridColumn: '1 / -1' }}>الزيادة {money(state, extra, currency)} بتنسجّل دفعة على الحساب الجاري (من الدين القديم)</small>}
              </>
            )}
            {payMode !== 'credit' && !splitOn && (
              <>
                <span>الصندوق</span>
                <select value={cashId} onChange={(e) => setCashAccountId(e.target.value)} disabled={!!lockedBox}>
                  {boxes.map((a) => (
                    <option key={a.id} value={a.id}>
                      {boxLabel(state, a, currency)}
                    </option>
                  ))}
                </select>
                {cashOther && <small className="muted" style={{ gridColumn: '1 / -1' }}>المبلغ بيتسجّل بالصندوق بعملته بسعر اليوم</small>}
              </>
            )}
            {payMode !== 'credit' && !lockedBox && otherBoxes.length > 0 && !splitOn && (
              <button
                type="button"
                className="link"
                style={{ gridColumn: '1 / -1', justifySelf: 'start' }}
                onClick={() => {
                  // المبلغ اللي كان مكتوب بيضل على الصندوق الأول، وبتكتب جنب كل صندوق قديش دخل عليه
                  if (payMode === 'partial') setMainText(paidText ?? '');
                  setSplitText('');
                  setSplitBox(otherBoxes[0]!.id);
                }}
              >
                + الدفع على أكتر من صندوق (كاش + شام كاش، بنك...)
              </button>
            )}
            {splitOn && (() => {
              const fromMain = payMode === 'partial' ? paid - splitAmount : preview.total - splitAmount;
              return (
                <>
                  <span>صندوق</span>
                  <span className="split-row">
                    <select value={cashId} onChange={(e) => setCashAccountId(e.target.value)} aria-label="الصندوق الأول">
                      {boxes.filter((a) => a.id !== splitBox).map((a) => (
                        <option key={a.id} value={a.id}>
                          {boxLabel(state, a, currency)}
                        </option>
                      ))}
                    </select>
                    {payMode === 'partial' ? (
                      <input className="num-input" autoFocus value={mainText} placeholder="0" onChange={(e) => setMainText(e.target.value)} inputMode="decimal" aria-label="مبلغ الصندوق الأول" />
                    ) : (
                      <strong className={`split-auto${fromMain < 0 ? ' bad' : ''}`} title="الباقي من الإجمالي">{money(state, fromMain, currency)}</strong>
                    )}
                  </span>
                  <span>وصندوق</span>
                  <span className="split-row">
                    <select value={splitBox} onChange={(e) => setSplitBox(e.target.value)} aria-label="الصندوق التاني">
                      {otherBoxes.map((a) => (
                        <option key={a.id} value={a.id}>
                          {boxLabel(state, a, currency)}
                        </option>
                      ))}
                    </select>
                    <input className="num-input" autoFocus={payMode !== 'partial'} value={splitText} placeholder="0" onChange={(e) => setSplitText(e.target.value)} inputMode="decimal" aria-label="مبلغ الصندوق التاني" />
                  </span>
                  {payMode === 'partial' && (
                    <>
                      <span>{kind === 'sale' || kind === 'purchase_return' ? 'المقبوض (المجموع)' : 'المدفوع (المجموع)'}</span>
                      <strong>{money(state, paid, currency)}</strong>
                    </>
                  )}
                  <small className="muted" style={{ gridColumn: '1 / -1' }}>
                    {fromMain < 0 && <b className="bad">مبلغ الصندوق التاني أكبر من الإجمالي. </b>}
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        if (payMode === 'partial') setPaidText(paid ? toInput(state, paid, currency) : '');
                        setSplitBox('');
                        setSplitText('');
                      }}
                    >
                      الدفع على صندوق واحد
                    </button>
                  </small>
                </>
              );
            })()}
            {preview.total - paid > 0 && (
              <>
                <span>الباقي بالدين</span>
                <strong className="bad">{money(state, preview.total - paid, currency)}</strong>
              </>
            )}
            {prevAccount && (kind === 'sale' || kind === 'purchase') && can('balances.view') && (() => {
              const after = prevAccount.total + (preview.total - paid);
              const sale = kind === 'sale';
              return (
                <>
                  <span>{prevAccount.total >= 0 ? (sale ? 'عليه من قبل' : 'إله من قبل') : sale ? 'إله عندنا من قبل' : 'إلنا عنده من قبل'}</span>
                  <strong className="party-prev">
                    {money(state, Math.abs(prevAccount.total), currency)}
                    {prevAccount.multi && <small className="muted"> ({prevAccount.parts.join(' + ')})</small>}
                  </strong>
                  <span>{after >= 0 ? (sale ? 'بيصير عليه' : 'بيصير إله') : sale ? 'بيصير إله عندنا' : 'بيصير إلنا عنده'}</span>
                  <strong className={after > 0 ? 'bad party-after' : 'good party-after'}>{money(state, Math.abs(after), currency)}</strong>
                  {prevAccount.missing && <small className="muted" style={{ gridColumn: '1 / -1' }}>في دين بعملة ما إلها سعر صرف اليوم، ما انحسب بالمجموع</small>}
                </>
              );
            })()}
          </div>
          <button className="primary big" disabled={saving || used.length === 0} onClick={save}>
            {savedDraft ? 'اعتماد المسودة كفاتورة' : 'حفظ الفاتورة'} <small>(Ctrl+Enter)</small>
          </button>
          {!editing && (
            <button type="button" className="save-draft" disabled={saving || used.length === 0} onClick={() => void saveAsDraft()} title="بتنحفظ وبتبيّن عكل الأجهزة، بدون ما تأثّر عالمخزون والحسابات">
              <Icon name="file" size={16} /> {savedDraft ? 'حفظ التعديلات على المسودة' : 'حفظ كمسودة'}
            </button>
          )}
        </section>
      </div>

      {measureLine && (() => {
        const l = lines.find((x) => x.key === measureLine);
        if (!l) return null;
        const item = l.itemId ? state.items[l.itemId] : null;
        return (
          <StoneMeasureModal
            {...(l.unit || item?.unit ? { itemUnit: l.unit || item!.unit } : {})}
            onClose={() => setMeasureLine(null)}
            onSave={(r) => {
              // وحدة السطر: إذا المادة إلها وحدة بنفس الاسم (م² أو م³) منختارها
              const unit = item && item.unit !== r.unit && item.units?.some((u) => u.name === r.unit) ? r.unit : l.unit;
              const note = [l.note?.trim(), r.text].filter(Boolean).join(' · ');
              setLine(l.key, { qty: String(r.qty), unit, note });
              setMeasureLine(null);
            }}
          />
        );
      })()}
      {weighLine && (() => {
        const l = lines.find((x) => x.key === weighLine);
        if (!l) return null;
        const item = l.itemId ? state.items[l.itemId] : null;
        return (
          <WeighingModal
            {...(l.weighing ? { value: l.weighing } : {})}
            unit={l.unit || item?.unit || 'كيلو'}
            birds={weighBirds && !isSale}
            onClose={() => setWeighLine(null)}
            onSave={(w) => {
              const { weighing: _w, ...rest } = l;
              setLines((ls) => ls.map((x) => (x.key === l.key ? (w ? { ...rest, weighing: w, qty: String(Math.round((w.weights.reduce((a, b) => a + b, 0) - (w.tare ?? 0)) * 1000) / 1000) } : rest) : x)));
              setWeighLine(null);
            }}
          />
        );
      })()}
      {lineMenu &&
        (() => {
          const l = lines.find((x) => x.key === lineMenu.key);
          const item = l?.itemId ? state.items[l.itemId] : null;
          if (!l || !item) return null;
          const m = lineMoney(l);
          const showCost = can('costs.view') && m && (item.kind === 'stock' || item.kind === 'composite');
          const qty = Number(cleanNumber(l.qty)) || 0;
          const unitName = l.unit || item.unit;
          const close = () => setLineMenu(null);
          return (
            <div className="ctx-backdrop" onClick={close} onContextMenu={(e) => (e.preventDefault(), close())}>
              <div className="ctx-menu line-ctx" style={{ left: Math.max(8, Math.min(lineMenu.x - 250, window.innerWidth - 260)), top: Math.min(lineMenu.y, window.innerHeight - 300) }} onClick={(e) => e.stopPropagation()}>
                <b>{item.name}</b>
                {showCost && (
                  <div className="ctx-info">
                    <div>
                      <span>{`التكلفة (رأس المال) لل${unitName}`}</span> <strong>{m.cost > 0 ? money(state, m.cost, base) : 'ما إلها تكلفة لسا'}</strong>
                    </div>
                    {isSale && m.price !== null && m.cost > 0 && (
                      <>
                        <div>
                          <span>{`الربح بال${unitName}`}</span>{' '}
                          <strong className={m.price - m.cost < 0 ? 'bad' : 'good'}>
                            {money(state, m.price - m.cost, base)} ({Math.round(((m.price - m.cost) / m.cost) * 1000) / 10}%)
                          </strong>
                        </div>
                        {qty > 0 && qty !== 1 && (
                          <div>
                            <span>{`ربح السطر (${qtyText(qty)})`}</span> <strong className={m.price - m.cost < 0 ? 'bad' : 'good'}>{money(state, Math.round((m.price - m.cost) * qty), base)}</strong>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
                {(can('items.manage') || can('price.edit')) && (
                  <button onClick={() => (close(), setEditItemId(item.id))}>
                    <Icon name="customize" size={16} /> فتح بطاقة المادة
                  </button>
                )}
                {l.note === undefined && (
                  <button onClick={() => (close(), setLine(l.key, { note: '' }))}>
                    <Icon name="file" size={16} /> ملاحظة على السطر
                  </button>
                )}
                <button
                  onClick={() => {
                    close();
                    setLines((ls) => {
                      const i = ls.findIndex((x) => x.key === l.key);
                      const copy = { ...l, key: uid() };
                      return withEmpty([...ls.slice(0, i + 1), copy, ...ls.slice(i + 1)]);
                    });
                  }}
                >
                  <Icon name="plus" size={16} /> تكرار السطر
                </button>
                <button className="danger ghost" onClick={() => (close(), setLines((ls) => withEmpty(ls.filter((x) => x.key !== l.key))))}>
                  <Icon name="close" size={16} /> حذف السطر
                </button>
              </div>
            </div>
          );
        })()}
      {editItemId && state.items[editItemId] && <ItemForm item={state.items[editItemId]!} onClose={() => setEditItemId(null)} onSaved={() => setEditItemId(null)} />}
      {newItem && (
        <ItemForm
          item={null}
          onClose={() => setNewItem(null)}
          onSaved={(item) => setLines((ls) => withEmpty(ls.map((l) => (l.key === newItem ? { ...l, itemId: item.id, description: item.name, price: priceFor(item) } : l))))}
        />
      )}
      {serialChoices && (
        <Modal title={`أجهزة رقمها فيه ${serialChoices.code}`} onClose={() => setSerialChoices(null)} width={520}>
          <p className="muted">في أكتر من جهاز، اختار الجهاز:</p>
          <div className="serial-choices">
            {serialChoices.matches.map((m) => (
              <button key={m.serial} type="button" onClick={() => addSerial(m)}>
                <ItemName item={m.item} strong />
                <SerialHit serial={m.serial} q={serialChoices.code} />
              </button>
            ))}
          </div>
        </Modal>
      )}
      {newParty && <PartyForm party={null} defaultKind={isSale ? 'customer' : 'supplier'} defaultName={partyId ? '' : typedParty.current} onClose={() => setNewParty(false)} onSaved={(p) => {
        changeParty(p.id);
        // بعد ما تسكّر نافذة المورد الجديد الفوكس بيرجع لخانة الباركود، فأول مسح بينضاف
        setTimeout(() => document.querySelector<HTMLInputElement>('.page .scan-row .scan-input')?.focus(), 80);
      }} />}
    </div>
  );
}

/**
 * شريط الفواتير المفتوحة (فوق كل الشاشات): المستخدم بيقدر يشتغل شي تاني أو يفتح فاتورة تانية،
 * وبيرجع لأي فاتورة متل ما تركها. ما بيطلع إلا إذا في فاتورة مفتوحة فيها شي.
 */
export function OpenInvoices() {
  const { state, navigate, screenKey } = useCompany();
  const company = state.info?.name ?? '';
  const drafts = invoiceDrafts.use(company);
  const [current, setCurrent] = useState<string | null>(null);
  // منعرف أي فاتورة مفتوحة هلق من شاشة الفاتورة نفسها
  useEffect(() => {
    const on = (e: Event) => setCurrent((e as CustomEvent<string | null>).detail);
    window.addEventListener('wazn:draft', on);
    return () => window.removeEventListener('wazn:draft', on);
  }, []);
  const inEditor = screenKey in INVOICE_KIND_NAMES;
  if (!drafts.length || (drafts.length === 1 && inEditor && current === drafts[0]!.id)) return null;
  return (
    <div className="open-invoices" role="tablist" aria-label="الفواتير المفتوحة">
      <span className="muted">
        <Icon name="receipt" size={14} /> فواتير مفتوحة:
      </span>
      {drafts.map((d) => (
        <span key={d.id} className={`open-invoice ${inEditor && current === d.id ? 'active' : ''}`}>
          <button type="button" role="tab" onClick={() => navigate(d.kind, d.id.startsWith('sd-') ? `sd:${d.id.slice(3)}` : `draft:${d.id}`)}>
            {d.id.startsWith('sd-') ? 'مسودة' : (INVOICE_KIND_NAMES[d.kind as InvoiceKind] ?? d.kind)} · {d.title}
            {d.count > 0 && <small> ({d.count})</small>}
          </button>
          <button
            type="button"
            className="close"
            title="تجاهل هالفاتورة"
            onClick={async () => {
              if (!(await askConfirm(d.id.startsWith('sd-') ? 'تتجاهل التعديلات اللي ما انحفظت على هالمسودة؟ (المسودة نفسها بتضل)' : 'تتجاهل هالفاتورة؟ ما رح تنحفظ.'))) return;
              invoiceDrafts.remove(company, d.id);
              if (inEditor && current === d.id) navigate(d.kind, `draft:${uid()}`);
            }}
          >
            <Icon name="close" size={12} />
          </button>
        </span>
      ))}
    </div>
  );
}

/** الرقم التسلسلي مع تعليم الأرقام اللي انكتبت. */
function SerialHit({ serial, q }: { serial: string; q: string }) {
  const i = serial.toLowerCase().lastIndexOf(q.toLowerCase());
  return (
    <span className="mono" dir="ltr">
      {i < 0 ? serial : (
        <>
          {serial.slice(0, i)}
          <b>{serial.slice(i, i + q.length)}</b>
          {serial.slice(i + q.length)}
        </>
      )}
    </span>
  );
}

/** زر «ينخصم من الصندوق أو لا»: كامل / بالدين / جزء. */
/** مجموع السطر: بتكبس عليه وبتكتب المجموع اللي بدك ياه (السعر بيتحسب لحاله). */
function LineTotal({ shown, initial, onSet }: { shown: string; initial: string; onSet: (text: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  if (text === null)
    return (
      <button type="button" className="line-total-btn" title="اكبس لتكتب المجموع اللي بدك ياه" onClick={() => setText(initial)}>
        {shown}
      </button>
    );
  const done = () => {
    if (text !== initial) onSet(text);
    setText(null);
  };
  return (
    <input
      className="num-input"
      autoFocus
      inputMode="decimal"
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          done();
        }
        if (e.key === 'Escape') setText(null);
      }}
    />
  );
}

function PaySwitch({ kind, mode, onChange, cashOnly }: { kind: InvoiceKind; mode: 'cash' | 'credit' | 'partial'; onChange: (m: 'cash' | 'credit' | 'partial') => void; cashOnly?: boolean }) {
  const inflow = kind === 'sale' || kind === 'purchase_return';
  const labels = inflow
    ? { cash: 'قبض كامل في الصندوق', credit: 'دون قبض (دين عليه)', partial: 'قبض جزئي' }
    : { cash: 'خصم من الصندوق', credit: 'دون خصم (دين له)', partial: 'دفع جزئي' };
  return (
    <div className="pay-switch">
      {(cashOnly ? (['cash'] as const) : (['cash', 'credit', 'partial'] as const)).map((m) => (
        <button key={m} type="button" className={`${m} ${mode === m ? 'active' : ''}`} onClick={() => onChange(m)}>
          {labels[m]}
        </button>
      ))}
    </div>
  );
}

/**
 * خانة الأرقام التسلسلية: المكرر عليه نقطة حمرا مكانه بالخانة نفسها (طبقة ورا الخانة بنفس الخط والقياس)،
 * وتحت: العدد وعدد المكرر و«شيل المكرر». ما في شي بيتحرّك لحالو.
 */
function SerialsBox({ lineKey, value, need, placeholder, onChange, issue }: { lineKey: string; value: string; need: number; placeholder: string; onChange: (v: string) => void; issue?: { missing: string[]; other: { s: string; name: string }[] } }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const tokens = [...value.matchAll(/[^\s,،؛;·]+/g)].map((m) => ({ raw: m[0], at: m.index ?? 0, v: cleanSerial(m[0]) }));
  const list = tokens.map((t) => t.v).filter(Boolean);
  const count = new Map<string, number>();
  for (const v of list) count.set(v, (count.get(v) ?? 0) + 1);
  const dups = [...count.entries()].filter(([, n]) => n > 1);
  const wrong = new Set([...(issue?.missing ?? []), ...(issue?.other ?? []).map((o) => o.s)]);
  const bad = list.length !== need || wrong.size > 0;
  // الطبقة اللي ورا: نفس النص، والمكرر بـ <mark> عليه النقطة الحمرا
  const parts: React.ReactNode[] = [];
  let pos = 0;
  tokens.forEach((t, i) => {
    const isDup = (count.get(t.v) ?? 0) > 1;
    if (!t.v || (!isDup && !wrong.has(t.v))) return;
    parts.push(value.slice(pos, t.at), <mark key={i} className={isDup ? 'dup' : 'miss'}>{t.raw}</mark>);
    pos = t.at + t.raw.length;
  });
  parts.push(value.slice(pos) + '\n');
  const sync = () => {
    const a = area.current;
    const b = back.current;
    if (!a || !b) return;
    const cs = getComputedStyle(a);
    for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'wordSpacing', 'direction', 'textAlign', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight', 'borderTopWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRightWidth', 'borderRadius', 'tabSize'] as const) b.style[k] = cs[k];
    const sb = a.offsetWidth - a.clientWidth - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
    if (sb > 0) b.style[cs.direction === 'rtl' ? 'paddingLeft' : 'paddingRight'] = `${parseFloat(cs[cs.direction === 'rtl' ? 'paddingLeft' : 'paddingRight']) + sb}px`;
    b.style.width = `${a.offsetWidth}px`;
    b.style.height = `${a.offsetHeight}px`;
    b.style.top = `${a.offsetTop}px`;
    b.style.left = `${a.offsetLeft}px`;
    b.scrollTop = a.scrollTop;
  };
  useEffect(sync);
  useEffect(() => {
    const a = area.current;
    if (!a || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(a);
    return () => ro.disconnect();
  }, []);
  return (
    <>
      <div className={`serials-box${dups.length || wrong.size ? ' has-dups' : ''}`}>
        {(dups.length > 0 || wrong.size > 0) && (
          <div ref={back} className="serials-back mono" aria-hidden="true">
            {parts}
          </div>
        )}
        <textarea ref={area} className="line-extra mono" rows={1} placeholder={placeholder} value={value} data-serials={lineKey} onChange={(e) => onChange(e.target.value)} onScroll={sync} />
        {/* الجوال: تصوير باركود IMEI عن العلبة، كل صورة بتضيف رقم */}
        <CameraScanButton title="تصوير IMEI بالكاميرا" onCode={(code) => { const v = cleanSerial(code.replace(/^\s*(imei\s*\d?|s\/?n|serial(\s*no\.?)?)\s*[:：#]?\s*/i, '')); if (v) onChange(`${value.trim()}${value.trim() ? '\n' : ''}${v}`); }} />
      </div>
      {(value.trim() || bad) && (
        <div className={`serials-hint${bad ? ' bad' : ''}`}>
          الأرقام: {list.length} من {need}
          {(issue?.missing.length ?? 0) > 0 && (
            <>
              {' · '}مش موجود بالمستودع: <span className="mono">{issue!.missing.join(' ، ')}</span>
            </>
          )}
          {issue?.other.map((o) => (
            <span key={o.s}>
              {' · '}
              <span className="mono">{o.s}</span> لمادة تانية: {o.name}
            </span>
          ))}
          {dups.length > 0 && (
            <>
              {' · '}
              <span className="dup-dot" /> مكرر: {dups.length === 1 ? 'رقم واحد' : `${dups.length} أرقام`} ({dups.length === 1 ? 'عليه' : 'عليهن'} نقطة حمرا){' '}
              <button type="button" className="link" onClick={() => onChange([...new Set(list)].join(' '))}>
                شيل المكرر
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
