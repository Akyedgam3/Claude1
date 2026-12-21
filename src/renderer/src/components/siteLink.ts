// «ربط الموقع (API)»: نسخة المواد اللي بتنرفع للموقع، وتحويل طلب الموقع لمسودة فاتورة مبيع.
import { itemTitle, type CompanyState, type Item } from '../../../core';
import type { SiteCatalog, SiteCatalogItem, SiteLinkPublic, SiteOrder } from '../../../app/site-link';
import { parsePrice, toInput, today, uid } from '../api';
import { itemPrice } from '../screens/InvoiceEditor';

const realMajor = (state: CompanyState, minor: number, currency: string) => minor / 10 ** (state.currencies[currency]?.decimals ?? 2);
const realMinor = (state: CompanyState, major: number, currency: string) => Math.round(major * 10 ** (state.currencies[currency]?.decimals ?? 2));

/** المواد اللي بتطلع بالموقع: مش مخفية ولا محذوفة ولا «مش للبيع». */
export function siteItems(state: CompanyState): Item[] {
  return Object.values(state.items).filter((i) => !i.hidden && !i.noSale && !i.used && !i.archived && !i.dealerId);
}

/** نسخة المواد والأسعار للموقع (السعر حسب القائمة المختارة، بعملة سعر المادة). */
export function buildSiteCatalog(state: CompanyState, cfg: Pick<SiteLinkPublic, 'list' | 'showQty' | 'inStockOnly'>): SiteCatalog {
  const date = today();
  const list = cfg.list || 'retail';
  const items: SiteCatalogItem[] = [];
  for (const it of siteItems(state)) {
    const cur = it.priceCurrency;
    if (!state.currencies[cur]) continue;
    const priceOf = (unit?: string) => {
      const text = itemPrice(state, it, { currency: cur, date, list, ...(unit ? { unit } : {}) });
      return text ? realMajor(state, parsePrice(state, text, cur), cur) : 0;
    };
    const price = priceOf();
    if (!(price > 0)) continue; // اللي بلا سعر ما بتنعرض
    const stocked = it.kind === 'stock';
    const qty = stocked ? (state.stock[it.id]?.totalQty ?? 0) : undefined;
    const inStock = !stocked || (qty ?? 0) > 0;
    if (cfg.inStockOnly && !inStock) continue;
    const units = (it.units ?? []).map((u) => ({ name: u.name, factor: u.factor, price: priceOf(u.name) })).filter((u) => u.price > 0);
    items.push({
      id: it.id,
      code: it.code,
      name: itemTitle(it),
      ...(it.category ? { category: it.category } : {}),
      unit: it.unit,
      ...(it.barcode ? { barcode: it.barcode } : {}),
      price,
      currency: cur,
      ...(units.length ? { units } : {}),
      ...(cfg.showQty && qty !== undefined ? { qty: Math.max(0, qty) } : {}),
      inStock,
    });
  }
  return { shop: { name: state.info?.name ?? '', currency: state.info?.baseCurrency ?? '' }, items };
}

const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');

/** زبون بنفس الرقم (آخر 9 أرقام) إذا موجود. */
function partyByPhone(state: CompanyState, phone: string): string | null {
  const p = digits(phone).slice(-9);
  if (p.length < 7) return null;
  const hit = Object.values(state.parties).find((x) => (x.kind === 'customer' || x.kind === 'both') && !x.archived && x.phone && digits(x.phone).slice(-9) === p);
  return hit?.id ?? null;
}

export function siteOrderNotes(o: SiteOrder): string {
  return [`طلب من الموقع ${o.id}${o.ref ? ` (رقمو بالموقع ${o.ref})` : ''}`, `الاسم: ${o.customer.name}`, `الهاتف: ${o.customer.phone}`, o.customer.address ? `العنوان: ${o.customer.address}` : '', o.customer.email ? `الإيميل: ${o.customer.email}` : '', o.notes ? `ملاحظات: ${o.notes}` : ''].filter(Boolean).join('\n');
}

/** طلب الموقع ← مسودة فاتورة مبيع (بتنفتح بالفاتورة وبتنعتمد متل أي مسودة). */
export function siteOrderDraft(state: CompanyState, o: SiteOrder, list?: string) {
  const base = state.info?.baseCurrency ?? 'SYP';
  const curs = [...new Set(o.lines.map((l) => l.currency))];
  const currency = curs.length === 1 && state.currencies[curs[0]!] ? curs[0]! : base;
  const date = today();
  const partyId = partyByPhone(state, o.customer.phone);
  const lines = [];
  const snapshot = [];
  let subtotal = 0;
  for (const l of o.lines) {
    const item = state.items[l.id] ?? Object.values(state.items).find((i) => i.code === l.code);
    const unit = item && l.unit && l.unit !== item.unit ? l.unit : '';
    const priceText = l.currency === currency ? toInput(state, realMinor(state, l.price, currency), currency) : item ? itemPrice(state, item, { currency, date, list: list || 'retail', ...(unit ? { unit } : {}) }) : '';
    const price = priceText ? parsePrice(state, priceText, currency) : 0;
    subtotal += Math.round(l.qty * price);
    lines.push({ key: uid(), itemId: item?.id ?? null, description: item ? '' : l.name, unit, qty: String(l.qty), price: priceText, discount: '', batch: '', expiry: '', serials: '', manualPrice: true });
    snapshot.push({ description: item ? itemTitle(item) : l.name, qty: l.qty, unit: l.unit || item?.unit || '', price });
  }
  const notes = siteOrderNotes(o);
  const isCustomer = !!partyId;
  return {
    id: uid(),
    kind: 'sale' as const,
    date,
    partyId,
    title: partyId ? state.parties[partyId]!.name : o.customer.name,
    currency,
    lines: snapshot,
    subtotal,
    discount: 0,
    taxes: [],
    total: subtotal,
    notes,
    data: {
      partyId,
      date,
      currency,
      rateText: '',
      warehouseId: Object.keys(state.warehouses)[0] ?? 'main',
      lines,
      discount: '',
      taxIds: [],
      paidText: null,
      payMode: isCustomer ? 'credit' : 'cash',
      cashAccountId: '',
      salesman: '',
      notes,
      ref: o.id,
    },
  };
}
