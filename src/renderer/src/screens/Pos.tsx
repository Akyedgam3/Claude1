import { isWeightUnit, ScaleButton, useScaleOn, weighFor } from '../components/Scale';
import { useEffect, useMemo, useRef, useState } from 'react';
import { compareItems, getItemSort } from '../components/itemSort';
import { autoSendInvoice } from '../components/whatsapp';
import { checkBelowCost } from '../components/cashGuard';
import { invoiceText } from './InvoiceView';
import { cashAccountFor, findRate, serialTokens, itemTitle, itemUnitCost, partyBalance, resolveScan, scanText, type Invoice, type Item, type SavedDraft } from '../../../core';
import { discountProblem, convertPrice, fxRates, money, cleanNumber, parseAmount, parseDiscount, parsePrice, qtyText, shownCurrencies, today, toInput, uid, useCompany } from '../api';
import { usePrinter } from '../components/print';
import { DiscountPair } from '../components/DiscountMode';
import { Barcode } from '../components/print';
import { ItemName, matches, invoicePartyOptions, Modal, Picker, ScanInput } from '../components/ui';
import { InvoiceDocument } from './InvoiceView';
import { boxLabel, cashAccounts, itemPrice, userPayBoxes } from './InvoiceEditor';
import { Icon } from '../components/icons';
import { curLabel, RateNote } from '../components/CurrencySwitch';
import { CartBar, CartTabs, useCartTab } from '../components/MobileCart';
import { CustomerDisplayButton, showThanks, useCustomerDisplay } from '../components/CustomerDisplay';

interface CartLine {
  key: string;
  itemId: string;
  unit: string;
  qty: number;
  price: number; // بعملة الفاتورة
  serials: string[];
  note?: string;
  /** سعر كتبه البائع بإيده (مش سعر المادة): ما بيندمج مع سطر تاني وما بيتغيّر لحاله */
  custom?: boolean;
  /** قطعة راجعة (ترجيع/تبديل): بتنحسب بالسالب وبتنسجّل مرتجع مبيع */
  ret?: boolean;
}

/** حجز من نقطة البيع: مسودة مبيع بكود بينطبع ويلزق عالكيس، والكاشير بيقراه فبتنفتح السلة. */
export const reserveCode = (n: number) => `D${String(n).padStart(5, '0')}`;
export function reserveNumber(code: string): number | null {
  const m = /^D0*(\d{1,9})$/i.exec(scanText(code).replace(/\s+/g, ''));
  return m ? Number(m[1]) : null;
}

/**
 * «استلام حر»: أسعار وخصم بيطلع مجموعهن target بالظبط. الزيادة بتنضاف على سعر أكبر سطر
 * (مقرّبة لفوق حسب الكمية والفرق الصغير خصم)، والنقص خصم فاتورة.
 */
export function freePlan(cart: CartLine[], target: number): { lines: CartLine[]; discount: number; subtotal: number } {
  const amount = (l: CartLine) => Math.round(l.qty * l.price);
  const sub = cart.reduce((s, l) => s + amount(l), 0);
  if (target >= sub) {
    let i = 0;
    cart.forEach((l, j) => {
      const a = cart[i]!;
      if ((l.qty === 1 ? 1 : 0) > (a.qty === 1 ? 1 : 0) || ((l.qty === 1) === (a.qty === 1) && amount(l) > amount(a))) i = j;
    });
    const l = cart[i]!;
    const add = Math.ceil((target - sub) / l.qty);
    const lines = cart.map((x, j) => (j === i ? { ...x, price: x.price + add, custom: true } : x));
    const s2 = lines.reduce((s, x) => s + amount(x), 0);
    return { lines, discount: s2 - target, subtotal: s2 };
  }
  return { lines: cart, discount: sub - target, subtotal: sub };
}

/** فاتورة معلّقة: زبون عم ينقّي، فبنخدم غيره وبنرجعله. */
interface Held {
  id: string;
  at: string;
  cart: CartLine[];
  partyId: string | null;
  currency?: string;
}

const WEIGHT_UNIT = /كيلو|كغ|kg/i;
const WEIGHTS: [string, number][] = [
  ['¼', 0.25],
  ['½', 0.5],
  ['¾', 0.75],
  ['1', 1],
  ['2', 2],
];

/** شاشة البيع السريع للكاشير. */
export function Pos({ param }: { param?: string } = {}) {
  const { state, call, notify, can, user, profile } = useCompany();
  const base = state.info!.baseCurrency;
  const printer = usePrinter();
  // السلة بتضل محفوظة على هالجهاز إذا رحت لشاشة تانية أو سكّرت البرنامج (تقرير 2.0.14: كانت تضيع)، لحد ما يخلص البيع
  const cartKey = `wazn.pos.cart.${state.info!.name}.${user.id}`;
  const saved = useMemo(() => {
    try {
      const v = JSON.parse(localStorage.getItem(cartKey) ?? 'null') as { cart: CartLine[]; partyId: string | null; discount: string; cur: string } | null;
      return v && Array.isArray(v.cart) ? { ...v, cart: v.cart.filter((l) => state.items[l.itemId]) } : null;
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [cart, setCart] = useState<CartLine[]>(saved?.cart ?? []);
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const [partyId, setPartyId] = useState<string | null>(saved?.partyId && state.parties[saved.partyId] ? saved.partyId : null);
  const [received, setReceived] = useState('');
  // تقسيم الدفع: جزء من صندوق تاني (شام كاش...) والباقي كاش (للمالك بس)
  const [splitBox, setSplitBox] = useState('');
  const [splitText, setSplitText] = useState('');
  // «استلام حر»: المبلغ اللي بتستلمو هو سعر البيعة (أكتر = زيادة عالسعر، أقل = خصم) بدل «الباقي للزبون»
  const [freeRecv, setFreeRecvState] = useState(() => {
    try {
      return localStorage.getItem('wazn.pos.free') === '1';
    } catch {
      return false;
    }
  });
  const setFreeRecv = (v: boolean) => {
    setFreeRecvState(v);
    try {
      localStorage.setItem('wazn.pos.free', v ? '1' : '0');
    } catch {
      /* */
    }
  };
  const [discount, setDiscount] = useState(saved?.discount ?? '');
  // الاختيار بينحفظ على هالجهاز (كان يرجع مفعّل كل ما يطلع ويرجع على الكاشير)
  const [autoPrint, setAutoPrintState] = useState(() => {
    // افتراضياً مطفية (ما كل محل عنده طابعة إيصالات)، وبتنحفظ لما تشغّلها
    try { return localStorage.getItem('wazn.pos.autoPrint') === '1'; } catch { return false; }
  });
  const setAutoPrint = (on: boolean) => {
    setAutoPrintState(on);
    try { localStorage.setItem('wazn.pos.autoPrint', on ? '1' : '0'); } catch { /* تخزين المتصفح مقفول */ }
  };
  const [last, setLast] = useState<Invoice | null>(null);
  // ترجيع/تبديل: القطع اللي بتنقرا بهالوضع بتنزل بالسالب
  const [retMode, setRetMode] = useState(false);
  const canReturn = can('returns.create');
  // «سلة بس»: بلا شبكة المواد (البحث والقارئ والسلة)
  const [cartOnly, setCartOnlyState] = useState(() => {
    try {
      return localStorage.getItem('wazn.pos.cartOnly') === '1';
    } catch {
      return false;
    }
  });
  const setCartOnly = (v: boolean) => {
    setCartOnlyState(v);
    try {
      localStorage.setItem('wazn.pos.cartOnly', v ? '1' : '0');
    } catch {
      /* تخزين مقفول */
    }
  };
  // الحجز المفتوح بالسلة (بينحذف لما ينقبض) وورقة الحجز للطباعة
  const [cancelAsk, setCancelAsk] = useState<string | null>(null);
  const [reserveList, setReserveList] = useState(false);
  const [reserveId, setReserveId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(`${cartKey}.reserve`) || null;
    } catch {
      return null;
    }
  });
  const [ticket, setTicket] = useState<SavedDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [amountFor, setAmountFor] = useState<string | null>(null);
  const [priceFor, setPriceFor] = useState<string | null>(null);
  const party = partyId ? state.parties[partyId] : null;
  // عملة البيع: الكاشير بيختار ليرة أو دولار لكل فاتورة، والأسعار بتتحوّل بسعر الصرف
  const [cur, setCur] = useState(saved?.cur && state.currencies[saved.cur] ? saved.cur : base);
  useEffect(() => {
    try {
      if (cart.length) localStorage.setItem(cartKey, JSON.stringify({ cart, partyId, discount, cur }));
      else localStorage.removeItem(cartKey);
    } catch {
      /* تخزين الجهاز مقفول: السلة بتضل بالذاكرة بس */
    }
  }, [cart, partyId, discount, cur, cartKey]);
  useEffect(() => {
    if (!cart.length && reserveId) setReserveId(null);
    try {
      if (reserveId && cart.length) localStorage.setItem(`${cartKey}.reserve`, reserveId);
      else localStorage.removeItem(`${cartKey}.reserve`);
    } catch {
      /* تخزين مقفول */
    }
  }, [cart.length, reserveId, cartKey]);
  const rates = fxRates(state, today());
  const currencies = shownCurrencies(state, cur);
  const otherCur = cur !== state.info!.baseCurrency ? state.info!.baseCurrency : (currencies.find((c) => c.code === 'USD' && c.code !== cur) ?? currencies.find((c) => c.code !== cur))?.code;
  const convert = (minor: number, from: string, to: string) => convertPrice(state, minor, from, to, rates);

  // الفواتير المعلّقة محفوظة على هالجهاز بس، حتى ما تضيع إذا انسكرت الشاشة
  const heldKey = `mizan.pos.held.${state.info?.name ?? ''}`;
  const [held, setHeld] = useState<Held[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(heldKey) ?? '[]') as Held[];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(heldKey, JSON.stringify(held));
    } catch {
      // التخزين مش متاح: بتضل بالذاكرة بس
    }
  }, [held, heldKey]);

  // الأكثر مبيعاً بآخر شهرين بيطلع أول
  const popularity = useMemo(() => {
    const since = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10);
    const n: Record<string, number> = {};
    for (const inv of state.invoices) {
      if (inv.kind !== 'sale' || inv.voidEntryId || inv.date < since) continue;
      for (const l of inv.lines) if (l.itemId) n[l.itemId] = (n[l.itemId] ?? 0) + 1;
    }
    return n;
  }, [state.invoices]);
  // كل المواد بتطلع (حتى اللي لسا ما إلها سعر: بتنعلّم «بدون سعر» بدل ما تختفي)
  const hasPrice = (i: Item) => i.price > 0 || !!i.units?.some((u) => (u.price ?? 0) > 0);
  const sortBy = useMemo(getItemSort, []);
  const sellable = useMemo(() => Object.values(state.items).filter((i) => !i.archived && !i.dealerId && !i.noSale && !i.used), [state.items]);
  const [limit, setLimit] = useState(60);
  const categories = useMemo(() => [...new Set(sellable.map((i) => i.category).filter(Boolean))] as string[], [sellable]);
  const matching = useMemo(
    () =>
      sellable
        .filter((i) => (!category || i.category === category) && matches(query, i.name, i.code, i.barcode, i.partNumber, i.brand, ...(i.units ?? []).map((u) => u.barcode)))
        // الأكثر مبيعاً أول، والمسعّرة قبل اللي ما إلها سعر
        // ترتيب الزبون من شاشة المواد (إذا اختار)، وإلا الأكثر مبيعاً أول
        .sort((a, b) => Number(hasPrice(b)) - Number(hasPrice(a)) || compareItems(sortBy, state, a, b) || (popularity[b.id] ?? 0) - (popularity[a.id] ?? 0) || a.name.localeCompare(b.name, 'ar')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sellable, category, query, popularity],
  );
  const grid = matching.slice(0, limit);
  const inCart = useMemo(() => {
    const m: Record<string, number> = {};
    for (const l of cart) m[l.itemId] = (m[l.itemId] ?? 0) + 1;
    return m;
  }, [cart]);

  /** السعر بعملة البيع، أو null إن كانت المادة مسعّرة بعملة تانية وما في سعر صرف. */
  const priceOf = (item: Item, unit = ''): number | null => {
    const text = itemPrice(state, item, { party, unit, currency: cur, date: today(), dealer: user.cashAccountId === '11019' });
    return text ? parsePrice(state, text, cur) : null;
  };
  const switchCurrency = (next: string) => {
    if (next === cur) return;
    if (!rates[next] || !rates[cur]) return notify(`سجّل سعر ${state.currencies[next === state.info!.baseCurrency ? cur : next]?.nameAr ?? 'الصرف'} اليوم أولاً (من «العملات وسعر الصرف» بالقائمة)`, 'error');
    // السلة بتنحسب من جديد: سعر المادة الأصلي بالعملة الجديدة، والسعر اليدوي بيتحوّل
    setCart((c) =>
      c.map((l) => {
        const it = state.items[l.itemId];
        const fresh = it ? itemPrice(state, it, { party, unit: l.unit, currency: cur, date: today() }) : '';
        const wasList = fresh && parsePrice(state, fresh, cur) === l.price;
        const nextList = wasList && it ? itemPrice(state, it, { party, unit: l.unit, currency: next, date: today() }) : '';
        return { ...l, price: nextList ? parsePrice(state, nextList, next) : (convert(l.price, cur, next) ?? l.price) };
      }),
    );
    setDiscount('');
    setReceived('');
    setCur(next);
    refocus();
  };
  const scaleOn = useScaleOn();
  const scanRef = useRef<HTMLInputElement>(null);
  const refocus = () => setTimeout(() => scanRef.current?.focus(), 0);

  const add = (item: Item, opts: { unit?: string; qty?: number; price?: number; serial?: string } = {}) => {
    const unit = opts.unit ?? '';
    const ret = retMode && canReturn;
    // مادة بالكيلو والميزان موصول: الكمية من الميزان
    if (scaleOn && !opts.qty && !opts.serial && !item.trackSerial && isWeightUnit(unit || item.unit)) {
      void weighFor(unit || item.unit, notify).then((q) => add(item, { ...opts, qty: q ?? 1 }));
      return;
    }
    const price = opts.price ?? priceOf(item, unit);
    refocus();
    if (price === null) return notify(`سجّل سعر الصرف اليوم أولاً — "${item.name}" مسعّرة بـ${state.currencies[item.priceCurrency]?.nameAr ?? item.priceCurrency}`, 'error');
    setCart((c) => {
      if (opts.serial) {
        if (c.some((l) => l.serials.includes(opts.serial!))) {
          // كذا قطعة بنفس الرقم (انحفظت «الرقم#2»): خود اللي بعدها إذا موجودة
          const lvl = state.stock[item.id]?.serials ?? {};
          const inCart = new Set(c.flatMap((l) => l.serials));
          let n = 2;
          while (n < 500 && !(lvl[`${opts.serial}#${n}`] && !inCart.has(`${opts.serial}#${n}`))) n++;
          if (n >= 500) {
            notify(`الجهاز ${opts.serial} موجود بالسلة`, 'error');
            return c;
          }
          opts = { ...opts, serial: `${opts.serial}#${n}` };
        }
        // جهاز بنفس الصنف بدون رقم بعد: منعبّي رقمه بدل ما نفتح سطر جديد
        const empty = c.find((l) => l.itemId === item.id && !l.ret === !ret && l.serials.length < l.qty);
        if (empty) return c.map((l) => (l === empty ? { ...l, serials: [...l.serials, opts.serial!] } : l));
        return [...c, { key: uid(), itemId: item.id, unit, qty: 1, price, serials: [opts.serial!], ...(ret ? { ret: true } : {}) }];
      }
      const same = !opts.qty && !item.trackSerial && c.find((l) => l.itemId === item.id && l.unit === unit && !l.note && !l.custom && !l.ret === !ret);
      if (same) return c.map((l) => (l === same ? { ...l, qty: l.qty + 1 } : l));
      return [...c, { key: uid(), itemId: item.id, unit, qty: opts.qty ?? 1, price, serials: [], ...(ret ? { ret: true } : {}) }];
    });
  };
  const setLine = (key: string, patch: Partial<CartLine>) => setCart((c) => c.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const scan = (code: string) => {
    const rn = reserveNumber(code);
    const rv = rn !== null ? Object.values(state.drafts ?? {}).find((d) => d.number === rn && d.kind === 'sale') : undefined;
    if (rv && !resolveScan(state, code)) return openReserve(rv);
    if (rn !== null && !rv && !resolveScan(state, code)) return notify(`الحجز رقم ${rn} مش موجود (يمكن انقبض أو انحذف)`, 'error');
    const r = resolveScan(state, code);
    if (!r) return notify(`لا توجد مادة بالرمز ${code}`, 'error');
    if (r.item.dealerId) return notify(`«${r.item.name}» من بضاعة المورّد ${state.dealers?.[r.item.dealerId]?.name ?? ''}، بتنباع من شاشة الموردين`, 'error');
    // سعر باركود الميزان بعملة سعر المادة؛ نحوّله لعملة البيع
    let price: number | undefined;
    if (r.price !== undefined) {
      const v = convert(r.price, r.item.priceCurrency, cur);
      if (v === null) return notify('سجّل سعر الصرف اليوم أولاً', 'error');
      price = v;
    }
    add(r.item, { ...(r.unit ? { unit: r.unit } : {}), ...(r.qty ? { qty: r.qty } : {}), ...(price !== undefined ? { price } : {}), ...(r.serial ? { serial: r.serial } : {}) });
  };

  const mobileTab = useCartTab();
  const saleLines = cart.filter((l) => !l.ret);
  const retLines = cart.filter((l) => l.ret);
  const hasRet = retLines.length > 0;
  const subtotal = saleLines.reduce((s, l) => s + Math.round(l.qty * l.price), 0);
  const disc = parseDiscount(state, discount, cur, subtotal);
  const discountError = discountProblem(state, discount, cur, subtotal, user.role === 'owner');
  const taxes = Object.values(state.taxes).filter((t) => t.active && t.percent > 0);
  const net = subtotal - disc;
  const total = net + taxes.reduce((s, t) => s + Math.round((net * t.percent) / 100), 0);
  // القطع الراجعة (بنفس الضرايب) بتنطرح: payTotal = الفرق اللي بيدفعه الزبون (بالسالب = منرجّعله)
  const retSub = retLines.reduce((s, l) => s + Math.round(l.qty * l.price), 0);
  const retTotal = retSub + taxes.reduce((s, t) => s + Math.round((retSub * t.percent) / 100), 0);
  const payTotal = total - retTotal;
  // الصندوق الأساسي للبيع (نفس executor): العملة اللي إلها صندوق خاص بتنزل فيه، وإلا صندوق المستخدم
  const curBox = cur !== base ? cashAccountFor(state, cur) : '';
  const mainBox = curBox && curBox !== '1101' ? curBox : user.cashAccountId && state.accounts[user.cashAccountId] ? user.cashAccountId : cashAccountFor(state, cur);
  // المالك: كل الصناديق؛ الكاشير: بس اللي سمحلو فيها المالك (شام كاش...)
  const otherBoxes = hasRet ? [] : userPayBoxes(state, user).filter((b) => b.id !== mainBox && (user.role === 'owner' || (user.payBoxes ?? []).includes(b.id))); // بأي عملة: بيتحوّل بسعر اليوم
  // «كامل من البنك/شام كاش» = all:<الصندوق> (كل المبلغ من هالصندوق، بدون كاش)
  const splitAll = splitBox.startsWith('all:');
  const splitId = splitAll ? splitBox.slice(4) : splitBox;
  const splitOn = otherBoxes.some((b) => b.id === splitId);
  let splitMinor = 0;
  try {
    splitMinor = splitOn && splitAll ? total : splitOn && splitText.trim() ? Math.max(0, parseAmount(state, splitText, cur)) : 0;
  } catch {
    splitMinor = 0;
  }
  const cashDue = Math.max(0, payTotal - splitMinor);
  let receivedMinor = 0;
  try {
    receivedMinor = received ? parseAmount(state, received, cur) : cashDue;
  } catch {
    receivedMinor = 0;
  }
  // استلام حر: المجموع المطلوب = المستلم (+ جزء الصندوق التاني)، والفرق عن المجموع زيادة أو خصم
  const freeOn = freeRecv && !hasRet && !taxes.length && !splitAll && cart.length > 0 && !!received.trim() && receivedMinor > 0;
  const freeTarget = receivedMinor + splitMinor;
  const freeDiff = freeOn ? freeTarget - subtotal : 0;
  const change = freeOn ? 0 : receivedMinor - cashDue;

  // أزرار المبلغ المستلم: المضبوط، وأقرب مبالغ مدوّرة فوقه
  const cashSteps = useMemo(() => {
    if (payTotal <= 0) return [];
    const unit = 10 ** (state.currencies[cur]?.decimals ?? 0);
    const out: number[] = [];
    // الدولار والليرة متل ما هن؛ العملات المضافة حسب قيمتها مقابل الدولار (اليورو متل الدولار، اللبنانية بالآلاف)
    let steps = cur === 'USD' ? [5, 10, 20, 50, 100] : [100, 500, 1000, 5000, 10000];
    if (cur !== 'USD' && cur !== 'SYP' && rates[cur] && rates['USD']) {
      const scale = 10 ** Math.max(0, Math.floor(Math.log10(rates['USD'] / rates[cur])));
      steps = [5, 10, 20, 50, 100].map((x) => x * scale);
    }
    for (const step of steps) {
      const v = Math.ceil(payTotal / (step * unit)) * step * unit;
      if (v > payTotal && !out.includes(v)) out.push(v);
      if (out.length >= 3) break;
    }
    return out;
  }, [payTotal, cur, state.currencies, rates]);

  // سعر أقل من الكلفة: بيحمرّ بالسلة فوراً
  const belowCost = (l: CartLine): boolean => {
    const item = state.items[l.itemId];
    if (!item || (item.kind !== 'stock' && item.kind !== 'composite') || !(l.price > 0)) return false;
    const cost = itemUnitCost(state, item.id);
    if (!(cost > 0)) return false;
    const r = cur === base ? 1 : (findRate(state, cur, today()) ?? 0);
    if (!(r > 0)) return false;
    const dec = (c: string) => state.currencies[c]?.decimals ?? 2;
    const factor = (l.unit && item.units?.find((u) => u.name === l.unit)?.factor) || 1;
    return (l.price * r * 10 ** (dec(base) - dec(cur))) / factor < cost - 0.5;
  };
  // رأس المال للقطعة (بس لمستخدم إلو صلاحية «رؤية سعر الشراء والتكلفة»): زر بيظهر/بيخفي حتى الكاشير أو الزبون ما يشوفو
  const canCost = can('costs.view');
  const [showCost, setShowCost] = useState(() => {
    try { return canCost && localStorage.getItem('wazn.pos.showCost') === '1'; } catch { return false; }
  });
  const toggleShowCost = () => setShowCost((on) => { const v = !on; try { localStorage.setItem('wazn.pos.showCost', v ? '1' : '0'); } catch { /* تخزين مقفول */ } return v; });
  // تكلفة الوحدة المباعة بعملة نقطة البيع (التكلفة مخزّنة بالعملة الأساسية)
  const lineUnitCost = (l: CartLine): number => {
    const item = state.items[l.itemId];
    if (!item || (item.kind !== 'stock' && item.kind !== 'composite')) return 0;
    const costBase = itemUnitCost(state, item.id);
    if (!(costBase > 0)) return 0;
    const r = cur === base ? 1 : (findRate(state, cur, today()) ?? 0);
    if (!(r > 0)) return 0;
    const dec = (c: string) => state.currencies[c]?.decimals ?? 2;
    const factor = (l.unit && item.units?.find((u) => u.name === l.unit)?.factor) || 1;
    return (costBase * factor * 10 ** (dec(cur) - dec(base))) / r;
  };
  const payingRef = useRef(false);
  const pay = async (credit: boolean) => {
    if (payingRef.current) return;
    payingRef.current = true;
    try {
      await payInner(credit);
    } finally {
      payingRef.current = false;
    }
  };
  const invoiceLines = (lines: CartLine[]) =>
    lines.map((l) => ({
      itemId: l.itemId,
      qty: l.qty,
      price: l.price,
      ...(l.unit ? { unit: l.unit } : {}),
      ...(serialTokens(l.serials.join(' ')).length ? { serials: serialTokens(l.serials.join(' ')) } : {}),
      ...(l.note?.trim() ? { note: l.note.trim() } : {}),
    }));
  const payInner = async (credit: boolean) => {
    if (!cart.length || busy) return;
    if (discountError) return notify(discountError, 'error');
    if (credit && !partyId) return notify('اختار الزبون من فوق أول، البيع على الحساب لازمه اسم', 'error');
    if (!credit && splitMinor > total) return notify('الجزء من الصندوق التاني أكبر من الإجمالي', 'error');
    if (!credit && payTotal > 0 && change < 0) return notify('المبلغ المستلم أقل من المطلوب', 'error');
    if (hasRet && !canReturn) return notify('ما عندك صلاحية ترجيع', 'error');
    // استلام حر: الزيادة بتنزل على سعر أكبر سطر، والخصم خصم الفاتورة
    const free = !credit && freeOn ? freePlan(saleLines, freeTarget) : null;
    if (free) {
      if (free.discount > 0 && freeDiff < 0 && !can('discount.give')) return notify('ما عندك صلاحية خصم، فما فيك تستلم أقل من المجموع', 'error');
      const fp = free.discount > 0 ? discountProblem(state, toInput(state, free.discount, cur), cur, free.subtotal, user.role === 'owner') : null;
      if (fp && freeDiff < 0) return notify(fp, 'error');
    }
    const lines = free ? free.lines : saleLines;
    if (lines.length && !(await checkBelowCost(state, can as (p: string) => boolean, notify, lines, cur, today()))) return;
    const saleTotal = free ? freeTarget : total;
    const saleDisc = free ? free.discount : disc;
    setBusy(true);
    const common = { date: today(), partyId, ...(cur !== base ? { currency: cur } : {}), taxIds: taxes.map((t) => t.id) };
    let sold: Invoice | null = null;
    if (lines.length) {
      const res = await call<Invoice>('postInvoice', {
        kind: 'sale',
        ...common,
        lines: invoiceLines(lines),
        ...(saleDisc ? { discount: saleDisc } : {}),
        // بالتبديل الزبون بيدفع الفرق بس، بس فاتورة المبيع بتنقبض كاملة والمرتجع بيطلع كامل من نفس الصندوق
        paid: credit ? Math.min(Math.max(0, received ? receivedMinor : 0), total) : saleTotal,
        ...(!credit && splitMinor > 0 ? { split: [{ cashAccountId: splitId, amount: splitMinor }] } : {}),
        notes: hasRet ? 'نقطة البيع — تبديل' : 'نقطة البيع',
      });
      if (!res) return setBusy(false);
      sold = res.value;
      if (reserveId && state.drafts?.[reserveId]) await call('deleteDraft', reserveId, 'sale', sold.id);
    }
    let back: Invoice | null = null;
    if (hasRet) {
      const res = await call<Invoice>('postInvoice', {
        kind: 'sale_return',
        ...common,
        lines: invoiceLines(retLines),
        paid: credit ? 0 : retTotal,
        notes: sold ? 'نقطة البيع — تبديل' : 'نقطة البيع — ترجيع',
      });
      if (!res) {
        setBusy(false);
        // البيع انسجّل والمرتجع لا: منخلّي القطع الراجعة بالسلة لحتى يعيد المحاولة
        if (sold) {
          setCart(retLines);
          setLast(sold);
        }
        return;
      }
      back = res.value;
    }
    setBusy(false);
    setLast(sold ?? back);
    setRetMode(false);
    mobileTab.setTab('items');
    setCart([]);
    setReserveId(null);
    setNoteFor(null);
    setAmountFor(null);
    refocus();
    setReceived('');
    setSplitBox('');
    setSplitText('');
    setDiscount('');
    setPartyId(null);
    const shown = hasRet ? payTotal : saleTotal;
    showThanks(state, money(state, Math.abs(shown), cur), !credit && received && shown > 0 ? { received: money(state, receivedMinor, cur), change: money(state, Math.max(0, change), cur) } : null);
    if (hasRet && !credit && payTotal < 0) notify(`${sold ? 'تم التبديل' : 'تم الترجيع'} — رجّع للزبون: ${money(state, -payTotal, cur)}`);
    else if (hasRet) notify(`${sold ? 'تم التبديل' : 'تم الترجيع'}${!credit && payTotal > 0 ? ` — الفرق: ${money(state, payTotal, cur)}${change > 0 ? ` · الباقي للزبون: ${money(state, change, cur)}` : ''}` : ''}`);
    else notify(change > 0 && !credit ? `تم البيع — الباقي للزبون: ${money(state, change, cur)}` : 'تم البيع');
    // درج النقود: بيفتح لحالو إذا في مصاري داخلة أو طالعة من الصندوق
    if (!credit && printer.drawer === 'cash' && (shown !== 0 || received)) void printer.openDrawer(true);
    if (autoPrint) {
      setTimeout(() => {
        void (async () => {
          await printer.print('receipt');
          // التبديل: إيصال المبيع وبعده إيصال المرتجع
          if (sold && back) {
            setLast(back);
            await new Promise((r) => setTimeout(r, 120));
            await printer.print('receipt');
            setLast(sold);
          }
        })();
      }, 50);
    }
    if (sold) autoSendInvoice(state, sold, invoiceText, notify);
  };

  /** فتح حجز (مسودة مبيع) بالسلة: من الكود المطبوع أو من قائمة الحجوزات. */
  const openReserve = (d: SavedDraft) => {
    type PosData = { pos?: { cart: CartLine[]; discount?: string } };
    const raw = d.data as (PosData & { lines?: { itemId: string | null; unit: string; qty: string; price: string; serials: string; note?: string }[] }) | undefined;
    let lines: CartLine[] = [];
    if (raw?.pos?.cart) lines = raw.pos.cart.filter((l) => state.items[l.itemId]).map((l) => ({ ...l, key: uid() }));
    else if (raw?.lines)
      // مسودة من شاشة الفاتورة: منحوّل أسطرها
      lines = raw.lines
        .filter((l) => l.itemId && state.items[l.itemId] && Number(cleanNumber(l.qty || '0')) > 0)
        .map((l) => ({ key: uid(), itemId: l.itemId!, unit: l.unit, qty: Number(cleanNumber(l.qty)), price: parsePrice(state, l.price || '0', d.currency), serials: l.serials ? l.serials.split(/\s+/).filter(Boolean) : [], ...(l.note ? { note: l.note } : {}), custom: true }));
    if (!lines.length) return notify(`الحجز رقم ${d.number} فاضي أو موادو انحذفت`, 'error');
    if (reserveId === d.id) return notify(`الحجز رقم ${d.number} مفتوح بالسلة`);
    // السلة الحالية إذا كانت حجز مفتوح: محفوظة بالحجوزات، فما منعلّقها (كانت تطلع «معلّقة» وتتكرّر)
    const holdCurrent = cart.length > 0 && !(reserveId && state.drafts?.[reserveId]);
    if (holdCurrent) setHeld((h) => [...h, { id: uid(), at: new Date().toISOString(), cart, partyId, currency: cur }]);
    setCart(lines);
    setCur(state.currencies[d.currency] ? d.currency : base);
    setPartyId(d.partyId && state.parties[d.partyId] ? d.partyId : null);
    setDiscount(raw?.pos?.discount ?? '');
    setReceived('');
    setRetMode(false);
    setReserveId(d.id);
    mobileTab.setTab('cart');
    notify(`انفتح الحجز رقم ${d.number}${holdCurrent ? ' (والسلة اللي كانت انعلّقت)' : ''}`);
    refocus();
  };

  /** «حجز وطباعة كود»: السلة بتنحفظ مسودة مبيع بالشركة، وبتنطبع ورقة فيها باركود الحجز بلا أسماء المواد. */
  const reserve = async () => {
    if (!cart.length || busy) return;
    if (hasRet) return notify('شيل القطع الراجعة من السلة قبل الحجز', 'error');
    if (discountError) return notify(discountError, 'error');
    const wh = Object.keys(state.warehouses)[0] ?? 'main';
    setBusy(true);
    const res = await call<SavedDraft>('saveDraft', {
      id: reserveId && state.drafts?.[reserveId] ? reserveId : uid(),
      kind: 'sale',
      date: today(),
      partyId: partyId ?? null,
      title: (partyId && state.parties[partyId]?.name) || 'زبون نقدي',
      currency: cur,
      lines: cart.map((l) => {
        const it = state.items[l.itemId];
        return { description: it ? itemTitle(it) : '', qty: l.qty, unit: l.unit || it?.unit || '', price: l.price, ...(l.note?.trim() ? { note: l.note.trim() } : {}) };
      }),
      subtotal,
      discount: disc,
      taxes: taxes.map((t) => ({ name: t.name, amount: Math.round((net * t.percent) / 100) })),
      total,
      notes: 'حجز من نقطة البيع',
      // نفس شكل مسودة شاشة الفاتورة (بتنفتح من «المسودات» كمان) + السلة متل ما هي
      data: {
        partyId,
        date: today(),
        currency: cur,
        rateText: '',
        warehouseId: wh,
        lines: cart.map((l) => ({ key: uid(), itemId: l.itemId, description: '', unit: l.unit, qty: String(l.qty), price: toInput(state, l.price, cur), discount: '', batch: '', expiry: '', serials: l.serials.join(' '), manualPrice: true, ...(l.note ? { note: l.note } : {}) })),
        discount,
        taxIds: taxes.map((t) => t.id),
        paidText: null,
        payMode: 'cash',
        cashAccountId: '',
        salesman: '',
        notes: 'حجز من نقطة البيع',
        pos: { cart, discount },
      },
    });
    setBusy(false);
    if (!res) return;
    setTicket(res.value);
    setCart([]);
    setReserveId(null);
    setPartyId(null);
    setDiscount('');
    setReceived('');
    setNoteFor(null);
    notify(`انحفظ الحجز رقم ${res.value.number} — الصق الورقة عالكيس وابعتها عالكاشير`);
    setTimeout(() => {
      void (async () => {
        await printer.print('receipt');
        setTicket(null);
      })();
    }, 80);
    refocus();
  };
  // من شاشة «الحجوزات»: navigate('pos', 'reserve:<id>') بيفتح الحجز بالسلة مرة وحدة
  const openedParam = useRef('');
  useEffect(() => {
    if (!param?.startsWith('reserve:') || openedParam.current === param) return;
    openedParam.current = param;
    const d = state.drafts?.[param.slice(8)];
    if (d) openReserve(d);
    else notify('الحجز مش موجود (يمكن انقبض أو انحذف)', 'error');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [param]);
  const reservations = Object.values(state.drafts ?? {})
    .filter((d) => d.kind === 'sale' && d.notes === 'حجز من نقطة البيع')
    .sort((a, b) => a.number - b.number);

  const cancelReserve = async (d: SavedDraft) => {
    if (cancelAsk !== d.id) return setCancelAsk(d.id);
    setCancelAsk(null);
    if (!(await call('deleteDraft', d.id, 'sale'))) return;
    notify(`انلغى الحجز رقم ${d.number}`);
    if (reserveId === d.id) {
      setCart([]);
      setReserveId(null);
    }
  };

  const hold = () => {
    if (!cart.length) return;
    // حجز مفتوح: محفوظ بالحجوزات، فبنسكّرو بس (بلا ما يصير «معلّقة»)
    if (!(reserveId && state.drafts?.[reserveId])) setHeld((h) => [...h, { id: uid(), at: new Date().toISOString(), cart, partyId, currency: cur }]);
    setReserveId(null);
    setCart([]);
    setPartyId(null);
    setReceived('');
    setDiscount('');
    setNoteFor(null);
    notify('انعلّقت الفاتورة، فيك ترجعلها من فوق');
    refocus();
  };
  const resume = (h: Held) => {
    setHeld((list) => [...list.filter((x) => x.id !== h.id), ...(cart.length ? [{ id: uid(), at: new Date().toISOString(), cart, partyId, currency: cur }] : [])]);
    setCart(h.cart);
    setCur(h.currency && state.currencies[h.currency] ? h.currency : base);
    setPartyId(h.partyId && state.parties[h.partyId] ? h.partyId : null);
    setReceived('');
    refocus();
  };

  // شاشة الزبون: السلة والمبلغ والمستلم مباشرة
  useCustomerDisplay(
    cart.length
      ? {
          lines: cart.map((l) => {
            const it = state.items[l.itemId];
            return { name: `${l.ret ? '↩ ' : ''}${it ? itemTitle(it) : ''}${l.unit ? ` (${l.unit})` : ''}`, qty: qtyText(l.qty), total: money(state, (l.ret ? -1 : 1) * Math.round(l.qty * l.price), cur), ...(l.note ? { note: l.note } : {}) };
          }),
          totals: [...(disc ? [{ label: 'المجموع', value: money(state, subtotal, cur) }, { label: 'الخصم', value: money(state, disc, cur) }] : []), ...(hasRet ? [{ label: 'مرتجع', value: money(state, -retTotal, cur) }] : [])],
          grand: money(state, payTotal, cur),
          paid: received && receivedMinor > 0 ? { received: money(state, receivedMinor, cur), change: money(state, Math.max(0, change), cur) } : null,
        }
      : null,
  );

  const todaySales = state.invoices.filter((i) => i.kind === 'sale' && !i.voidEntryId && i.date === today() && i.createdBy === user.id);
  // المرتجع من الصافي (الزبون كان يشوف المبيع بس ويفكّر الصندوق ما نقص)
  const todayReturns = state.invoices.filter((i) => i.kind === 'sale_return' && !i.voidEntryId && i.date === today() && i.createdBy === user.id);
  const quickNotes = profile.quickNotes ?? [];

  return (
    <div className={`pos ${mobileTab.className} ${cartOnly ? 'cart-only' : ''}`} data-cart-only={cartOnly ? '1' : undefined}>
      <CartTabs tab={mobileTab.tab} setTab={mobileTab.setTab} count={cart.length} />
      <div className="pos-products">
        <div className="pos-search">
          <ScanInput onScan={scan} placeholder="امسح الباركود أو باركود الميزان..." autoFocus inputRef={scanRef} />
          <input placeholder="بحث بالاسم..." value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="pos-modes">
            {canReturn && (
              <button type="button" className={`pos-ret-btn ${retMode ? 'on' : ''}`} data-ret-mode={retMode ? '1' : '0'} onClick={() => (setRetMode(!retMode), refocus())} title="القطع اللي بتقراها بعدها بترجع (ترجيع أو تبديل)">
                ↩ {retMode ? 'وضع الترجيع شغّال' : 'ترجيع / تبديل'}
              </button>
            )}
            <button type="button" className={`ghost ${cartOnly ? 'on' : ''}`} data-cart-only-btn onClick={() => (setCartOnly(!cartOnly), refocus())} title="إخفاء/إظهار شبكة المواد">
              <Icon name={cartOnly ? 'package' : 'receipt'} size={14} /> {cartOnly ? 'إظهار المواد' : 'سلة بس'}
            </button>
          </div>
        </div>
        {retMode && <div className="pos-ret-banner">وضع الترجيع: كل قطعة بتقراها أو بتختارها بتنزل راجعة (بالسالب). اكبس الزر تاني لترجع للبيع.</div>}
        {cartOnly && query.trim() && (
          <div className="pos-quick-results">
            {matching.slice(0, 8).map((i) => (
              <button key={i.id} type="button" onClick={() => (add(i), setQuery(''))}>
                <ItemName item={i} strong />
                {i.price > 0 && priceOf(i) !== null && <small>{money(state, priceOf(i)!, cur)}</small>}
              </button>
            ))}
            {!matching.length && <span className="muted">ما في مادة بهالاسم</span>}
          </div>
        )}
        {!cartOnly && categories.length > 0 && (
          <div className="pos-cats">
            <button className={!category ? 'active' : ''} onClick={() => setCategory('')}>
              الكل
            </button>
            {categories.map((c) => (
              <button key={c} className={category === c ? 'active' : ''} onClick={() => setCategory(c)}>
                {c}
              </button>
            ))}
          </div>
        )}
        {!cartOnly && <div className="pos-grid">
          {grid.map((i) => {
            const p = i.price > 0 ? priceOf(i) : null;
            return (
              <div key={i.id} className="pos-tile">
                <button
                  className={`pos-item ${inCart[i.id] ? 'in-cart' : ''} ${hasPrice(i) ? '' : 'no-price'}`}
                  onClick={() => {
                    if (i.price > 0) return add(i);
                    const u = i.units?.find((x) => (x.price ?? 0) > 0);
                    if (u) return add(i, { unit: u.name });
                    // ما إلها سعر: اللي معه تغيير السعر بيضيفها وبيكتب السعر، والباقي بيعرف ليش
                    if (!can('price.edit')) return notify(`«${i.name}» ما إلها سعر مبيع. حطلها سعر من المواد`, 'error');
                    add(i, { price: 0 });
                    notify(`«${i.name}» ما إلها سعر: اكبس على السعر بالسلة واكتبه`);
                  }}
                >
                  {inCart[i.id] ? (
                    <span key={inCart[i.id]} className="badge">
                      {inCart[i.id]}
                    </span>
                  ) : null}
                  {state.info?.itemImages && i.image && <img className="pos-img" src={i.image} alt="" />}
                  <ItemName item={i} strong />
                  <span className="pos-price">
                    {i.price > 0 ? (
                      p === null ? (
                        'لا يوجد سعر صرف'
                      ) : (
                        <>
                          <b>{money(state, p, cur)}</b> <i>لكل {i.unit}</i>
                        </>
                      )
                    ) : hasPrice(i) ? (
                      ''
                    ) : (
                      <i className="muted">بدون سعر</i>
                    )}
                  </span>
                  {i.kind === 'stock' && can('stock.qty') && (
                    <small>
                      {qtyText(state.stock[i.id]?.totalQty ?? 0)} {i.unit}
                    </small>
                  )}
                </button>
                {!!i.units?.length && (
                  <div className="unit-chips">
                    {i.units.slice(0, 4).map((u) => {
                      const up = priceOf(i, u.name);
                      return (
                        <button key={u.name} onClick={() => add(i, { unit: u.name })} title={`${u.name}${up !== null ? ' — ' + money(state, up, cur) : ''}`}>
                          {u.name}
                          {up !== null && <small>{money(state, up, cur)}</small>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>}
        {!cartOnly && matching.length > grid.length && (
          <button type="button" className="ghost pos-more" onClick={() => setLimit(limit + 120)}>
            عرض المزيد ({matching.length - grid.length} مادة كمان) — أو ابحث بالاسم أو الباركود
          </button>
        )}
      </div>

      <CartBar tab={mobileTab.tab} setTab={mobileTab.setTab} count={cart.length} total={money(state, payTotal, cur)} />
      <div className="pos-cart card">
        {reservations.length > 0 && (
          <div className="held-bar reserve-bar">
            <span className="muted">حجوزات:</span>
            <button type="button" className="held-chip" data-reserve-list onClick={() => setReserveList(true)} title="كل الحجوزات وشو فيها">
              <Icon name="file" size={14} /> القائمة ({reservations.length})
            </button>
            {reservations.slice(0, 12).map((d) => (
              <button key={d.id} className={`held-chip ${reserveId === d.id ? 'on' : ''}`} data-reserve={d.number} onClick={() => openReserve(d)} title="افتح الحجز بالسلة">
                <Icon name="package" size={14} /> {d.number} · {d.lines.length}
              </button>
            ))}
          </div>
        )}
        {held.length > 0 && (
          <div className="held-bar">
            <span className="muted">معلّقة:</span>
            {held.map((h, n) => (
              <button key={h.id} className="held-chip" onClick={() => resume(h)} title="رجّع هالفاتورة">
                <Icon name="receipt" size={14} /> {h.partyId && state.parties[h.partyId] ? state.parties[h.partyId]!.name : `#${n + 1}`} · {h.cart.length}
              </button>
            ))}
          </div>
        )}
        <div className="pos-head">
        {currencies.length > 1 && (
          <div className="cur-switch">
            <div className="segmented">
              {currencies.map((c) => (
                <button key={c.code} className={cur === c.code ? 'active' : ''} onClick={() => switchCurrency(c.code)} title={`البيع بـ${c.nameAr}`}>
                  {curLabel(c)}
                </button>
              ))}
            </div>
            <RateNote code={cur} />
          </div>
        )}
        <div className="with-button">
          <Picker
            options={invoicePartyOptions(state, 'customer')}
            value={partyId}
            onChange={setPartyId}
            placeholder="زبون نقدي"
            // زبون مش موجود: بينضاف من هون بكبسة (كان «لا نتائج» والاسم يضيع)
            {...(can('parties.manage')
              ? {
                  createLabel: 'زبون جديد',
                  onCreate: (name: string) =>
                    void (async () => {
                      const id = uid();
                      if (await call('saveParty', { id, kind: 'customer', name })) {
                        setPartyId(id);
                        notify(`انضاف «${name}» زبون جديد`);
                      }
                    })(),
                }
              : {})}
          />
          {partyId && (
            <button className="icon" onClick={() => setPartyId(null)}>
              <Icon name="close" size={16} />
            </button>
          )}
        </div>
        {partyId && can('balances.view') && (() => {
          // دين الزبون الحالي (كل العملات) لحتى الكاشير يعرف عليه قديش قبل ما يبيعه بالدين
          const b = Object.entries(partyBalance(state, partyId).byCurrency).filter(([c, v]) => {
            const dec = state.currencies[c]?.decimals ?? 0;
            return v !== 0 && !(dec >= 2 && Math.abs(v) < 5 * 10 ** (dec - 2));
          });
          if (!b.length) return null;
          const owes = b.filter(([, v]) => v > 0);
          const credit = b.filter(([, v]) => v < 0);
          return (
            <small className="pos-party-balance">
              {owes.length > 0 && <span className="bad">عليه من قبل: {owes.map(([c, v]) => money(state, v, c)).join(' + ')}</span>}
              {credit.length > 0 && <span className="good"> إله عندنا: {credit.map(([c, v]) => money(state, -v, c)).join(' + ')}</span>}
            </small>
          );
        })()}
        </div>
        {reserveList && (
          <Modal title={`الحجوزات (${reservations.length})`} onClose={() => (setReserveList(false), setCancelAsk(null))} width={760}>
            {reservations.length === 0 ? (
              <p className="muted center">ما في حجوزات</p>
            ) : (
              <table className="data" data-reserve-table>
                <thead>
                  <tr>
                    <th>رقم</th>
                    <th>الوقت</th>
                    <th>المواد</th>
                    <th>القطع</th>
                    <th>المبلغ</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {reservations.map((d) => (
                    <tr key={d.id} data-reserve-row={d.number}>
                      <td className="num">{d.number}</td>
                      <td className="muted">{new Date(d.createdAt).toLocaleString('ar', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                      <td>{d.lines.map((l) => `${l.description} × ${qtyText(l.qty)}`).join('، ')}</td>
                      <td className="num">{qtyText(d.lines.reduce((t, l) => t + l.qty, 0))}</td>
                      <td className="num">{money(state, d.total, d.currency)}</td>
                      <td className="row-actions">
                        <button type="button" className="small" onClick={() => (openReserve(d), setReserveList(false))}>
                          فتح
                        </button>
                        <button type="button" className="ghost small danger" data-reserve-del={d.number} onClick={() => void cancelReserve(d)}>
                          {cancelAsk === d.id ? 'متأكد؟' : 'إلغاء'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Modal>
        )}
        {reserveId && state.drafts?.[reserveId] && (
          <div className="pos-reserve-open" data-reserve-open>
            حجز رقم {state.drafts[reserveId]!.number} — بينشال من الحجوزات لما ينقبض
            <button type="button" className="ghost small danger" data-reserve-cancel onClick={() => void cancelReserve(state.drafts![reserveId]!)}>
              {cancelAsk === reserveId ? 'متأكد؟ اكبس كمان مرة' : 'إلغاء الحجز'}
            </button>
          </div>
        )}
        <div className="pos-lines">
          {cart.length === 0 && <p className="muted center">السلة فارغة</p>}
          {cart.map((l) => {
            const item = state.items[l.itemId]!;
            const weighed = !l.unit && WEIGHT_UNIT.test(item.unit);
            const notes = (l.note ?? '').split('،').map((x) => x.trim()).filter(Boolean);
            const toggleNote = (n: string) => setLine(l.key, { note: (notes.includes(n) ? notes.filter((x) => x !== n) : [...notes, n]).join('، ') });
            return (
              <div key={l.key} className={`pos-line-wrap ${l.ret ? 'ret' : ''}`} data-ret={l.ret ? '1' : undefined}>
                <div className="pos-line cart-line">
                  <div>
                    {l.ret && <span className="ret-tag">↩ راجعة</span>}
                    <ItemName item={item} strong />
                    <small>
                      {can('price.edit') ? (
                         <button className={`price-edit-btn ${l.custom ? 'on' : ''} ${belowCost(l) ? 'below-cost' : ''}`} title={belowCost(l) ? 'السعر أقل من سعر الكلفة: رح تبيع بخسارة' : 'غيّر السعر لهالزبون'} onClick={() => setPriceFor(priceFor === l.key ? null : l.key)}>
                          {money(state, l.price, cur)} / {l.unit || item.unit} ✎
                        </button>
                      ) : (
                        <>
                          {money(state, l.price, cur)} / {l.unit || item.unit}
                        </>
                      )}
                      <button className={`note-btn ${noteFor === l.key || l.note ? 'on' : ''}`} onClick={() => setNoteFor(noteFor === l.key ? null : l.key)} title={quickNotes.length ? 'طعمة / ملاحظة' : 'ملاحظة'}>
                        <Icon name="file" size={12} />
                        {quickNotes.length ? <span>طعمة</span> : null}
                      </button>
                      {l.note ? <em className="line-note"> · {l.note}</em> : null}
                    </small>
                    {showCost && canCost && lineUnitCost(l) > 0 && (() => {
                      const c = lineUnitCost(l);
                      const profit = (l.price - c) * l.qty;
                      return (
                        <small className="pos-line-cost">
                          رأس المال: {money(state, Math.round(c), cur)} / {l.unit || item.unit}
                          {can('profits.view') && <span className={profit >= 0 ? 'good' : 'bad'}> · ربح: {money(state, Math.round(profit), cur)}</span>}
                        </small>
                      );
                    })()}
                    {item.trackSerial && (
                      <input className="mono" placeholder="IMEI / الرقم التسلسلي" value={l.serials.join(' ')} onChange={(e) => setLine(l.key, { serials: e.target.value.split(/\s+/).filter(Boolean) })} />
                    )}
                  </div>
                  <div className="qty-box">
                    <button onClick={() => setCart(l.qty <= 1 ? cart.filter((x) => x.key !== l.key) : cart.map((x) => (x.key === l.key ? { ...x, qty: x.qty - 1 } : x)))}>−</button>
                    <QtyInput value={l.qty} onChange={(q) => setCart((c) => (q > 0 ? c.map((x) => (x.key === l.key ? { ...x, qty: q } : x)) : c))} />
                    <button onClick={() => setLine(l.key, { qty: l.qty + 1 })}>+</button>
                    <ScaleButton unit={l.unit || item.unit} onWeight={(q) => setLine(l.key, { qty: q })} />
                  </div>
                  <strong className={`num ${l.ret ? 'bad' : ''}`}>{money(state, (l.ret ? -1 : 1) * Math.round(l.qty * l.price), cur)}</strong>
                  {canReturn && (
                    <button className={`icon line-ret ${l.ret ? 'on' : ''}`} title={l.ret ? 'رجّعها بيع' : 'خليها راجعة (ترجيع/تبديل)'} aria-label={l.ret ? 'بيع' : 'راجعة'} onClick={() => setLine(l.key, { ret: !l.ret })}>
                      ↩
                    </button>
                  )}
                  <button className="icon line-remove" aria-label="شيل من السلة" onClick={() => setCart(cart.filter((x) => x.key !== l.key))}>
                    <Icon name="close" size={16} />
                  </button>
                </div>
                {weighed && (
                  <div className="line-tools">
                    {WEIGHTS.map(([label, q]) => (
                      <button key={label} className={l.qty === q ? 'on' : ''} onClick={() => setLine(l.key, { qty: q })}>
                        {label}
                      </button>
                    ))}
                    <button className={amountFor === l.key ? 'on' : ''} onClick={() => setAmountFor(amountFor === l.key ? null : l.key)}>
                      بالمبلغ
                    </button>
                  </div>
                )}
                {priceFor === l.key && (
                  <PriceBox
                    price={l.price}
                    qty={l.qty}
                    format={(v) => toInput(state, v, cur)}
                    onPick={(text, mode) => {
                      let v = 0;
                      try {
                        v = parseAmount(state, text, cur);
                      } catch {
                        v = -1;
                      }
                      if (!(v >= 0)) return notify('اكتب رقم صحيح', 'error');
                      const price = mode === 'total' && l.qty > 0 ? Math.round((v / l.qty) * 1e6) / 1e6 : v; // المجموع بيضل متل ما انكتب بالضبط
                      const original = priceOf(item, l.unit);
                      setLine(l.key, { price, custom: price !== original });
                      setPriceFor(null);
                      refocus();
                    }}
                    onReset={() => {
                      const original = priceOf(item, l.unit);
                      if (original !== null) setLine(l.key, { price: original, custom: false });
                      setPriceFor(null);
                      refocus();
                    }}
                  />
                )}
                {weighed && amountFor === l.key && (
                  <AmountToQty
                    onPick={(amountText) => {
                      let a = 0;
                      try {
                        a = parseAmount(state, amountText, cur);
                      } catch {
                        a = 0;
                      }
                      if (a > 0 && l.price > 0) {
                        setLine(l.key, { qty: Math.round((a / l.price) * 1000) / 1000 });
                        setAmountFor(null);
                        refocus();
                      }
                    }}
                  />
                )}
                {noteFor === l.key && (
                  <div className="line-note-box">
                    {quickNotes.length > 0 && (
                      <div className="quick-notes">
                        {quickNotes.map((n) => (
                          <button key={n} className={notes.includes(n) ? 'on' : ''} onClick={() => toggleNote(n)}>
                            {n}
                          </button>
                        ))}
                      </div>
                    )}
                    <input placeholder="اكتب ملاحظة بتنطبع عالإيصال..." value={l.note ?? ''} onChange={(e) => setLine(l.key, { note: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && (setNoteFor(null), refocus())} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="kv pos-totals pairs">
          <span>المجموع</span>
          <strong>{money(state, subtotal, cur)}</strong>
          {can('discount.give') && (
            <>
              <span>خصم</span>
              <DiscountPair state={state} currency={cur} of={subtotal} value={discount} onChange={setDiscount} invalid={!!discountError} title={discountError ?? undefined} />
              {discountError && <small className="bad pos-disc-error">{discountError}</small>}
            </>
          )}
          {taxes.map((t) => (
            <span key={t.id} style={{ display: 'contents' }}>
              <span>{t.name}</span>
              <strong>{t.percent}%</strong>
            </span>
          ))}
          {hasRet && (
            <>
              <span>مرتجع</span>
              <strong className="bad" data-ret-total>{money(state, -retTotal, cur)}</strong>
            </>
          )}
          <span className="grand">{hasRet ? (payTotal < 0 ? 'منرجّع للزبون' : 'الفرق') : 'الإجمالي'}</span>
          <strong className={`grand ${payTotal < 0 ? 'bad' : ''}`} data-pay-total>{money(state, Math.abs(payTotal), cur)}</strong>
          {otherCur && payTotal > 0 && convert(payTotal, cur, otherCur) !== null && (
            <>
              <span className="muted">يعادل</span>
              <strong className="muted">{money(state, convert(payTotal, cur, otherCur)!, otherCur)}</strong>
            </>
          )}
          {otherBoxes.length > 0 && (
            <div className="split-row" style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, alignItems: 'center' }}>
              <select value={splitBox} onChange={(e) => setSplitBox(e.target.value)} aria-label="جزء من صندوق تاني" style={{ flex: 1, minWidth: 0 }}>
                <option value="">دفع كاش كامل</option>
                {otherBoxes.map((b) => (
                  <option key={'all' + b.id} value={'all:' + b.id}>
                    كامل من {boxLabel(state, b, cur)}
                  </option>
                ))}
                {otherBoxes.map((b) => (
                  <option key={b.id} value={b.id}>
                    جزء من {boxLabel(state, b, cur)}
                  </option>
                ))}
              </select>
              {splitOn && !splitAll && <input className="num-input" style={{ width: '38%' }} value={splitText} placeholder="المبلغ" onChange={(e) => setSplitText(e.target.value)} inputMode="decimal" aria-label="مبلغ الصندوق التاني" />}
            </div>
          )}
          {payTotal > 0 && <span>{splitOn ? 'المستلم كاش' : 'المستلم'}</span>}
          {payTotal > 0 && <input
            className="num-input big-input"
            value={received}
            placeholder={toInput(state, cashDue, cur)}
            onChange={(e) => setReceived(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void pay(false)}
            inputMode="decimal"
            title="Enter = دفع نقداً"
          />}
          {payTotal <= 0 ? null : freeOn ? (
            <>
              <span>{freeDiff >= 0 ? 'زيادة عالسعر' : 'خصم'}</span>
              <strong className={freeDiff >= 0 ? 'good' : 'bad'} data-free-diff>
                {money(state, Math.abs(freeDiff), cur)}
              </strong>
            </>
          ) : (
            <>
              <span>الباقي للزبون</span>
              <strong className={change < 0 ? 'bad' : 'good'}>{money(state, Math.max(0, change), cur)}</strong>
            </>
          )}
          {!taxes.length && !hasRet && (
            <label className="check pos-free" style={{ gridColumn: '1 / -1' }} title="المبلغ اللي بتكتبو بالمستلم بيصير سعر البيعة: إذا أكتر من المجموع بينحسب زيادة عالسعر، وإذا أقل بينحسب خصم">
              <input type="checkbox" checked={freeRecv} onChange={(e) => setFreeRecv(e.target.checked)} data-free-recv /> استلام حر (المستلم هو السعر)
            </label>
          )}
          {cashSteps.length > 0 && (
            <div className="cash-quick">
              <button onClick={() => setReceived('')}>مضبوط</button>
              {cashSteps.map((v) => (
                <button key={v} onClick={() => setReceived(toInput(state, v, cur))}>
                  {money(state, v, cur)}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="pos-pay">
          <button className="primary big" disabled={busy || !cart.length} onClick={() => pay(false)} data-pay>
            {hasRet ? (payTotal < 0 ? 'رجّع للزبون' : saleLines.length ? 'تبديل' : 'ترجيع') : 'دفع نقداً'}
          </button>
          {can('sales.credit') && (
            <button className="big" disabled={busy || !cart.length} title={partyId ? undefined : 'اختار الزبون أول'} onClick={() => pay(true)}>
              على الحساب
            </button>
          )}
        </div>
        <div className="pos-footer">
          <label className="check">
            <input type="checkbox" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} />
            طباعة الإيصال تلقائياً
          </label>
          {cart.length > 0 && !hasRet && can('sales.create') && (
            <button className="ghost" onClick={() => void reserve()} disabled={busy} data-reserve-btn title="بتنحفظ السلة حجز وبتنطبع ورقة بكود: الكاشير بيقراها فبتنفتح الفاتورة">
              <Icon name="printer" size={14} /> حجز وطباعة كود
            </button>
          )}
          {cart.length > 0 && (
            <button className="ghost" onClick={hold} title="خلّي هالفاتورة على جنب وخدم زبون تاني">
              <Icon name="prev" size={14} /> تعليق الفاتورة
            </button>
          )}
          <CustomerDisplayButton />
          {printer.drawer !== 'off' && (
            <button className="ghost" onClick={() => void printer.openDrawer()} data-open-drawer title="بيفتح درج النقود المشبوك بطابعة الإيصالات">
              <Icon name="wallet" size={14} /> فتح الدرج
            </button>
          )}
          {canCost && (
            <button className={`ghost ${showCost ? 'on' : ''}`} onClick={toggleShowCost} title="إظهار/إخفاء رأس مال القطعة (بس إنت بتشوفه)">
              <Icon name="eye" size={14} /> {showCost ? 'إخفاء رأس المال' : 'أرني رأس المال'}
            </button>
          )}
          {last && (
            <button className="ghost" onClick={() => printer.print('receipt')}>
              إعادة طباعة آخر إيصال
            </button>
          )}
          <span className="muted today-sales">
            مبيعاتي اليوم: {todaySales.length} فاتورة{todayReturns.length ? <> · {todayReturns.length} مرتجع</> : null} ·{' '}
            {todayReturns.length ? 'الصافي ' : ''}
            {currencies
              .map((c) => [c.code, todaySales.reduce((s, i) => s + (i.currency === c.code ? i.total : 0), 0) - todayReturns.reduce((s, i) => s + (i.currency === c.code ? i.total : 0), 0)] as const)
              .filter(([c, v]) => v || c === base)
              .map(([c, v]) => money(state, v, c))
              .join(' + ')}
          </span>
        </div>
      </div>
      {ticket ? (
        <div className="print-only">
          <ReserveTicket draft={ticket} />
        </div>
      ) : (
        last && (
          <div className="print-only">
            <InvoiceDocument inv={last} />
          </div>
        )
      )}
    </div>
  );
}

/** ورقة الحجز اللي بتنلزق عالكيس: رقم وباركود وعدد القطع، بلا أسماء المواد (خصوصية الزبون). */
function ReserveTicket({ draft }: { draft: SavedDraft }) {
  const { state } = useCompany();
  const pieces = draft.lines.reduce((s, l) => s + l.qty, 0);
  return (
    <div className="thermal-doc print-area reserve-ticket" data-reserve-ticket>
      <div className="rt-shop">{state.info?.name}</div>
      <div className="rt-title">حجز رقم {draft.number}</div>
      <Barcode value={reserveCode(draft.number)} height={50} />
      <div className="rt-code">{reserveCode(draft.number)}</div>
      <div className="rt-row">
        <span>عدد القطع</span>
        <b>{qtyText(pieces)}</b>
      </div>
      <div className="rt-row">
        <span>المبلغ</span>
        <b>{money(state, draft.total, draft.currency)}</b>
      </div>
      <div className="rt-row muted">
        <span>{state.users[draft.createdBy]?.displayName ?? ''}</span>
        <span>{new Date(draft.createdAt).toLocaleString('ar-SY-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' })}</span>
      </div>
      <div className="rt-foot">قدّم هالورقة للكاشير</div>
    </div>
  );
}

/** "عطيني بـ 500": بيحوّل المبلغ لوزن حسب سعر الكيلو. */
/** سعر حر للسطر: سعر القطعة أو المجموع كله (والبرنامج بيحسب سعر القطعة). */
function PriceBox({ price, qty, format, onPick, onReset }: { price: number; qty: number; format: (v: number) => string; onPick: (text: string, mode: 'unit' | 'total') => void; onReset: () => void }) {
  const [mode, setMode] = useState<'unit' | 'total'>('unit');
  const [text, setText] = useState(format(price));
  return (
    <div className="amount-box price-box">
      <select
        value={mode}
        onChange={(e) => {
          const m = e.target.value as 'unit' | 'total';
          setMode(m);
          setText(format(m === 'total' ? Math.round(price * qty) : price));
        }}
      >
        <option value="unit">سعر القطعة</option>
        <option value="total">المجموع كله</option>
      </select>
      <input
        autoFocus
        inputMode="decimal"
        value={text}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && onPick(text, mode)}
        // السعر الجديد بيتطبّق حتى لو ما انكبس «تم» (الزبون كتب 5 وكبس «دفع» على طول فانباعت بالسعر القديم)
        onBlur={(e) => {
          if (e.relatedTarget && e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) return;
          if (text.trim() && text !== format(mode === 'total' ? Math.round(price * qty) : price)) onPick(text, mode);
        }}
      />
      <button className="primary" onClick={() => onPick(text, mode)}>
        تم
      </button>
      <button className="ghost" onClick={onReset}>
        سعر المادة
      </button>
    </div>
  );
}

function AmountToQty({ onPick }: { onPick: (amount: string) => void }) {
  const [text, setText] = useState('');
  return (
    <div className="amount-box">
      <input autoFocus inputMode="decimal" placeholder="المبلغ اللي بدو ياه الزبون" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onPick(text)} />
      <button className="primary" onClick={() => onPick(text)}>
        احسب الوزن
      </button>
    </div>
  );
}

/** حقل كمية يقبل الكسور أثناء الكتابة (1.25 كيلو) ويثبّت القيمة عند الخروج منه. */
function QtyInput({ value, onChange }: { value: number; onChange: (q: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    const q = Number((text ?? '').replace(',', '.'));
    if (text !== null && q > 0) onChange(q);
    setText(null);
  };
  return (
    <input
      value={text ?? qtyText(value)}
      inputMode="decimal"
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        const q = Number(t.replace(',', '.'));
        if (q > 0 && !t.endsWith('.') && !t.endsWith(',')) onChange(q);
      }}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  );
}
