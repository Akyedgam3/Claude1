import { newId } from './ids';
import type { CompanyState, Item, ScaleSettings } from './types';

export const DEFAULT_SCALE: ScaleSettings = { prefix: '21', itemDigits: 5, valueDigits: 5, valueType: 'weight', valueDecimals: 3 };

/** رقم التحقق لباركود EAN-13. */
export function ean13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 ? 3 : 1);
  return (10 - (sum % 10)) % 10;
}

export interface ScanResult {
  item: Item;
  unit?: string; // إن طابق الباركود وحدة إضافية (كرتونة)
  qty?: number; // من باركود الميزان (وزن)
  price?: number; // من باركود الميزان (سعر)
  serial?: string; // إذا الممسوح رقم IMEI / تسلسلي لجهاز موجود بالمخزون
}

/**
 * يبحث عن مادة بالباركود أو الرمز أو رقم القطعة، ويفك باركود الميزان
 * (مثال 21 + 00123 + 01250 + تحقق = 1.250 كيلو من المادة 00123).
 */
export function resolveScan(state: CompanyState, code: string): ScanResult | null {
  const c = code.trim();
  if (!c) return null;
  const hit = resolveExact(state, c);
  if (hit) return hit;
  // القارئ على كيبورد عربي بيكتب حروف عربية بدل الإنكليزية، والأرقام الهندية: منرجّعهن متل ما انطبعوا
  const fixed = scanText(c);
  if (fixed && fixed !== c) {
    const again = resolveExact(state, fixed);
    if (again) return again;
  }
  // القارئ على كيبورد ويندوز تركي (Q): ı/İ بدل i/I، و* بدل -، وç بدل . ...
  const turk = turkishScanText(c);
  if (turk !== c) {
    const again = resolveExact(state, turk);
    if (again) return again;
  }
  // القارئ على كيبورد فرنسي (AZERTY): à&é"'(-è_ç بدل الأرقام، وa/q وz/w متبادلين
  const fr = frenchScanText(c);
  if (fr !== c) {
    const again = resolveExact(state, fr);
    if (again) return again;
  }
  // الرمز بحروف صغيرة/كبيرة، أو الرمز فيه حروف ما بتنطبع بالباركود (عربي) فانطبع بدونها
  for (const key of new Set([(fixed || c).toUpperCase(), turk.toUpperCase(), fr.toUpperCase()])) {
    const item = Object.values(state.items).find((i) => !i.archived && (i.code.toUpperCase() === key || barcodeText(i.code).toUpperCase() === key || (i.barcode ?? '').toUpperCase() === key));
    if (item) return { item };
  }
  return null;
}

// كيبورد ويندوز التركي (Q): الحرف اللي بيطلع ← زر الكيبورد الإنكليزي اللي بعتو القارئ
const TR_KEYS: [string, string][] = [
  ['ı', 'i'], ['İ', 'I'], ['ö', ','], ['Ö', '<'], ['ç', '.'], ['Ç', '>'], ['ş', ';'], ['Ş', ':'], ['ğ', '['], ['Ğ', '{'], ['ü', ']'], ['Ü', '}'], ['*', '-'],
];

/** قراءة قارئ على كيبورد تركي متل ما انطبعت. */
export function turkishScanText(s: string): string {
  let t = s.trim();
  for (const [a, l] of TR_KEYS) t = t.split(a).join(l);
  return t;
}

// كيبورد AZERTY (فرنسي/بلجيكي): صف الأرقام بلا Shift بيطلع رموز، وبعض الحروف متبادلة
const FR_KEYS: Record<string, string> = {
  '&': '1', 'é': '2', '"': '3', "'": '4', '(': '5', '-': '6', '§': '6', 'è': '7', '_': '8', '!': '8', 'ç': '9', 'à': '0',
  a: 'q', q: 'a', z: 'w', w: 'z', A: 'Q', Q: 'A', Z: 'W', W: 'Z', ',': 'm', '?': 'M', ')': '-',
};

/** قراءة قارئ على كيبورد فرنسي متل ما انطبعت (بس إذا فيها حرف من صف أرقام AZERTY). */
export function frenchScanText(s: string): string {
  const t = s.trim();
  if (!/[&éè_çà§]/.test(t)) return t;
  return [...t].map((ch) => FR_KEYS[ch] ?? ch).join('');
}

// كيبورد ويندوز العربي (101): الحرف العربي ← الزر الإنكليزي (الكبير بالـShift)
const AR_KEYS: [string, string][] = [
  ['لإ', 'T'], ['لأ', 'G'], ['لآ', 'B'], ['لا', 'b'],
  ['ض', 'q'], ['ص', 'w'], ['ث', 'e'], ['ق', 'r'], ['ف', 't'], ['غ', 'y'], ['ع', 'u'], ['ه', 'i'], ['خ', 'o'], ['ح', 'p'], ['ج', '['], ['د', ']'],
  ['ش', 'a'], ['س', 's'], ['ي', 'd'], ['ب', 'f'], ['ل', 'g'], ['ا', 'h'], ['ت', 'j'], ['ن', 'k'], ['م', 'l'], ['ك', ';'], ['ط', "'"],
  ['ئ', 'z'], ['ء', 'x'], ['ؤ', 'c'], ['ر', 'v'], ['ى', 'n'], ['ة', 'm'], ['و', ','], ['ز', '.'], ['ظ', '/'],
  ['َ', 'Q'], ['ً', 'W'], ['ُ', 'E'], ['ٌ', 'R'], ['إ', 'Y'], ['‘', 'U'], ['÷', 'I'], ['×', 'O'], ['؛', 'P'],
  ['ِ', 'A'], ['ٍ', 'S'], ['أ', 'H'], ['ـ', 'J'], ['،', 'K'], ['ْ', 'X'], ['آ', 'N'], ['’', 'M'], ['؟', '?'],
];

/** نص قراءة القارئ متل ما انطبع: الأرقام الهندية ← إنكليزية، والحروف العربية (كيبورد عربي) ← الأزرار الإنكليزية. */
export function scanText(s: string): string {
  let t = s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
  if (/[\u0600-\u06ff‘’÷×]/.test(t)) for (const [a, l] of AR_KEYS) t = t.split(a).join(l);
  return t.trim();
}

/** النص اللي بينطبع بالباركود (Code 128 بيقبل بس الحروف والأرقام الإنكليزية والعلامات): الأرقام الهندية بتصير إنكليزية والباقي بينشال. */
export function barcodeText(s: string): string {
  return [...s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))]
    .filter((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) < 127)
    .join('');
}

function resolveExact(state: CompanyState, c: string): ScanResult | null {
  const items = Object.values(state.items).filter((i) => !i.archived);
  for (const item of items) {
    if (item.barcode === c || item.code === c) return { item };
    const unit = item.units?.find((u) => u.barcode === c);
    if (unit) return { item, unit: unit.name };
  }
  const scale = state.info?.scale ?? DEFAULT_SCALE;
  if (/^\d{13}$/.test(c) && c.startsWith(scale.prefix) && ean13CheckDigit(c.slice(0, 12)) === Number(c[12])) {
    const start = scale.prefix.length;
    const itemCode = c.slice(start, start + scale.itemDigits);
    const raw = Number(c.slice(start + scale.itemDigits, start + scale.itemDigits + scale.valueDigits));
    const item = items.find((i) => i.weighed && (i.code === itemCode || i.code === String(Number(itemCode))));
    if (item) {
      const value = raw / 10 ** scale.valueDecimals;
      return scale.valueType === 'weight' ? { item, qty: value } : { item, price: Math.round(value * 10 ** (state.currencies[item.priceCurrency]?.decimals ?? 2)) };
    }
  }
  const byPart = items.find((i) => i.partNumber === c);
  if (byPart) return { item: byPart };
  // رقم IMEI أو تسلسلي لجهاز بالمخزون: بينزل الجهاز نفسه مع رقمه
  for (const item of items) if (item.trackSerial && state.stock[item.id]?.serials?.[c]) return { item, serial: c };
  // آخر أرقام الـ IMEI (4 أو أكتر): إذا جهاز واحد بس رقمه بينتهي فيهن
  if (c.length >= 4) {
    const m = matchSerials(state, c).filter((x) => x.serial.endsWith(c));
    if (m.length === 1) return { item: m[0]!.item, serial: m[0]!.serial };
  }
  return null;
}

export interface SerialMatch {
  item: Item;
  serial: string;
  sold?: boolean; // مبيوع (للمرتجعات)
  price?: { amount: number; currency: string }; // سعر بيعه (للمرتجعات)
  partyId?: string | null; // لمين انباع
}

/**
 * الأجهزة اللي رقمها التسلسلي / IMEI بينتهي بالأرقام المكتوبة (أو فيه)، الأقرب أولاً.
 * بالمرتجع (`sold`) منفتّش بالأجهزة المبيوعة بدل الموجودة بالمخزون.
 */
export function matchSerials(state: CompanyState, query: string, opts: { sold?: boolean; limit?: number } = {}): SerialMatch[] {
  const q = query.trim().toLowerCase();
  if (q.length < 3) return [];
  const pool = new Map<string, SerialMatch>();
  if (opts.sold) {
    const inStock = new Set(Object.values(state.stock).flatMap((s) => Object.keys(s.serials ?? {})));
    for (const inv of state.invoices) {
      if (inv.kind !== 'sale' || inv.voidEntryId) continue;
      for (const l of inv.lines) {
        const item = l.itemId ? state.items[l.itemId] : undefined;
        if (item) for (const serial of l.serials ?? []) if (!inStock.has(serial)) pool.set(serial, { item, serial, sold: true, price: { amount: Math.round(l.price - (l.discount ?? 0) / Math.max(1, l.qty)), currency: inv.currency }, partyId: inv.partyId ?? null });
      }
    }
  } else {
    for (const [itemId, lvl] of Object.entries(state.stock)) {
      const item = state.items[itemId];
      if (item && !item.archived) for (const serial of Object.keys(lvl.serials ?? {})) pool.set(serial, { item, serial });
    }
  }
  const ends: SerialMatch[] = [];
  const has: SerialMatch[] = [];
  for (const m of pool.values()) {
    const s = m.serial.toLowerCase();
    if (s.endsWith(q)) ends.push(m);
    else if (s.includes(q)) has.push(m);
  }
  return [...ends, ...has].slice(0, opts.limit ?? 30);
}

/** يولّد مواد المقاسات والألوان لموديل ألبسة/أحذية. */
export function generateVariants(base: Omit<Item, 'id' | 'code' | 'attributes'>, codePrefix: string, sizes: string[], colors: string[]): Item[] {
  const out: Item[] = [];
  const s = sizes.length ? sizes : [''];
  const cs = colors.length ? colors : [''];
  let n = 1;
  for (const color of cs) {
    for (const size of s) {
      const attrs: Record<string, string> = {};
      if (size) attrs['المقاس'] = size;
      if (color) attrs['اللون'] = color;
      out.push({
        ...base,
        id: newId(),
        code: `${codePrefix}-${String(n++).padStart(2, '0')}`,
        name: [base.name, color, size].filter(Boolean).join(' '),
        group: base.group ?? base.name,
        attributes: attrs,
      });
    }
  }
  return out;
}

/**
 * رقم تسلسلي/IMEI نضيف: الأرقام الهندية ← إنكليزية، وأي حرف مش من الرقم (علامات لزقت من قارئ على كيبورد عربي:
 * «؛ ʼ و»…) بينشال. بيضل: حروف إنكليزية وأرقام و - _ / . : #
 */
export function cleanSerial(s: string): string {
  const t = s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[^A-Za-z0-9#\-_/.:]/g, '');
  return t.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
}

/** خانة الأرقام التسلسلية ← قائمة أرقام نضيفة (فواصل: مسافة، سطر، فاصلة، ؛ · ). */
export function serialTokens(text: string): string[] {
  return text.split(/[\s,،؛;·]+/).map(cleanSerial).filter(Boolean);
}
