// قراءة جدول أسعار من PDF ← أسطر بأعمدة «استيراد من Excel» (الاسم، التصنيف، سعر المبيع...)
// الكود هون بدون واجهة: بيشتغل بالمتصفح وبـ node (الاختبارات) مع pdfjs-dist.
//
// 1. النص والمواقع من getTextContent، والخطوط والمستطيلات الملوّنة من getOperatorList.
// 2. الأعمدة من الخطوط العمودية (أو من مواقع العناوين إذا ما في خطوط)، والأسطر من الخطوط الأفقية.
// 3. ملفات «Microsoft Print to PDF» بتضيّع حروف عربية مركّبة (الذهبي ← الذه): pdf.js بيعطيها رموز غريبة
//    (رقم الحرف بالخط)، منعلّمها «فراغ» ومنقرا الخلية كصورة (ocr) ومنعبّي الكلمات الناقصة بس.
// 4. الخلية الملوّنة المدموجة على كذا سطر بعمود بلا عنوان = تصنيف لكل أسطرها.

export const HOLE = '�';

export type PdfBox = { x0: number; y0: number; x1: number; y1: number }; // إحداثيات PDF (y لفوق)
/** القراءة كصورة لمنطقة من صفحة: بترجع النص بكذا دقة (ممكن فاضي) */
export type OcrFn = (pageIndex: number, box: PdfBox, opts: { multiline: boolean; scales: number[] }) => Promise<string[]>;

export type PdfRow = Record<string, string | number>;
export type PdfTable = { rows: PdfRow[]; columns: string[]; headers: string[]; title: string; holes: number; ocrUsed: boolean; /** أعمدة أرقام تانية بيقدر الزبون يختارها كسعر */ priceCols?: string[]; /** انقرا بطريقة «أي قائمة» */ loose?: boolean; /** للدعم لما ما ينقرا شي: صفحات/نصوص/سطر عناوين */ diag?: string };

type Item = { s: string; x0: number; x1: number; y: number; h: number };
type Rect = { x0: number; y0: number; x1: number; y1: number; color: string };
type Page = { items: Item[]; rects: Rect[]; index: number };

// ───────────── النص ─────────────

const OK_CHAR = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿ -~ -ÿ‐-‧‰-⁞₠-⃏×÷]/;
const ARABIC_DIGITS: Record<string, string> = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '٫': '.' };

export function normText(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[٠-٩٫]/g, (c) => ARABIC_DIGITS[c] ?? c)
    .replace(/[ـ‎‏‪-‮ً-ْ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** الحروف اللي ما إلها معنى (رقم الحرف بالخط بدل الحرف) ← فراغ */
function markHoles(s: string): string {
  let out = '';
  for (const ch of s) out += ch === HOLE || OK_CHAR.test(ch) ? ch : HOLE;
  return out;
}

const isRtl = (s: string) => /[؀-ۿﭐ-﷿ﹰ-﻿]/.test(s);

/** نص خلية: الأسطر من فوق لتحت، وجوّا السطر من اليمين للشمال (pdf.js بيعطي كل قطعة بترتيبها المنطقي) */
function cellText(items: Item[]): { text: string; lines: number } {
  const parts = items.filter((i) => i.s.trim());
  if (!parts.length) return { text: '', lines: 0 };
  const holeOnly = (i: Item) => !i.s.replace(new RegExp(HOLE, 'g'), '').trim();
  const real = parts.filter((i) => !holeOnly(i));
  const lines: Item[][] = [];
  for (const it of [...real].sort((a, b) => b.y - a.y)) {
    const line = lines.find((l) => Math.abs(l[0]!.y - it.y) < Math.max(2, it.h * 0.45));
    if (line) line.push(it);
    else lines.push([it]);
  }
  // الحروف الناقصة (نقاط وتركيبات) بتطلع فوق/تحت شوي: لأقرب سطر
  for (const it of parts) {
    if (!holeOnly(it)) continue;
    const best = lines.length ? lines.reduce((a, b) => (Math.abs(a[0]!.y - it.y) <= Math.abs(b[0]!.y - it.y) ? a : b)) : null;
    if (best) best.push(it);
    else lines.push([it]);
  }
  const rtl = parts.some((p) => isRtl(p.s));
  const out = lines
    .sort((a, b) => b[0]!.y - a[0]!.y)
    .map((line) => {
      line.sort((a, b) => (rtl ? b.x1 - a.x1 : a.x0 - b.x0));
      let s = '';
      let prev: Item | null = null;
      for (const it of line) {
        // الحرف الناقص بلا عرض (نقطة) ما بيقرر مسافات
        const thin = it.x1 - it.x0 < 0.5;
        let str = it.s;
        // بسطر عربي: الأقواس مرسومة بالعكس
        if (rtl && !/[A-Za-z]/.test(str)) str = str.replace(/[()]/g, (c) => (c === '(' ? ')' : '('));
        if (prev && !thin) {
          const gap = rtl ? prev.x0 - it.x1 : it.x0 - prev.x1;
          if (gap > Math.max(1.2, it.h * 0.18) && !s.endsWith(' ') && !str.startsWith(' ')) s += ' ';
        }
        s += str;
        if (!thin) prev = it;
      }
      return s;
    });
  return { text: normText(out.join(' ')), lines: out.length };
}

// ───────────── الصفحة ─────────────

type M6 = [number, number, number, number, number, number];
const mul = (m: M6, n: M6): M6 => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];
const apply = (m: M6, x: number, y: number): [number, number] => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];

/* eslint-disable @typescript-eslint/no-explicit-any */
async function readPage(pdfjs: any, page: any, index: number): Promise<Page> {
  const tc = await page.getTextContent();
  const items: Item[] = [];
  for (const it of tc.items as any[]) {
    if (typeof it.str !== 'string' || !it.str) continue;
    const t = it.transform as number[];
    const h = Math.hypot(t[2]!, t[3]!) || Math.abs(t[3]!) || 10;
    items.push({ s: markHoles(it.str), x0: t[4]!, x1: t[4]! + (it.width || 0), y: t[5]!, h });
  }
  const ops = await page.getOperatorList();
  const O = pdfjs.OPS;
  let ctm: M6 = [1, 0, 0, 1, 0, 0];
  let fill = '#000000';
  const stack: { ctm: M6; fill: string }[] = [];
  const rects: Rect[] = [];
  const hex = (a: any[]): string => {
    if (typeof a[0] === 'string') return a[0].toLowerCase();
    const [r, g, b] = a.map((v) => Math.round(Math.max(0, Math.min(1, Number(v))) * 255));
    return '#' + [r, g, b].map((v) => (v ?? 0).toString(16).padStart(2, '0')).join('');
  };
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i];
    if (fn === O.save) stack.push({ ctm, fill });
    else if (fn === O.restore) ({ ctm, fill } = stack.pop() ?? { ctm, fill });
    else if (fn === O.transform) ctm = mul(args as M6, ctm);
    else if (fn === O.setFillRGBColor) fill = hex(args);
    else if (fn === O.setFillGray) fill = hex([args[0], args[0], args[0]]);
    else if (fn === O.constructPath) {
      // pdf.js 5: [عملية الرسم، [بيانات المسار]، حدود] (0 moveTo، 1 lineTo، 2 curveTo، 3 closePath)؛ القديم: [عمليات، إحداثيات]
      const sub: number[][] = [];
      const data = Array.isArray(args[1]) && args[1].length && typeof args[1][0] !== 'number' ? args[1][0] : null;
      if (data && typeof args[0] === 'number') {
        let cur: number[] = [];
        for (let k = 0; k < data.length; ) {
          const op = data[k++];
          const n = op === 0 || op === 1 ? 2 : op === 2 ? 6 : 0;
          if (op === 0 && cur.length) (sub.push(cur), (cur = []));
          for (let q = 0; q < n; q += 2) cur.push(data[k + q], data[k + q + 1]);
          k += n;
          if (op === 3 && cur.length) (sub.push(cur), (cur = []));
        }
        if (cur.length) sub.push(cur);
      } else if (Array.isArray(args[0]) && Array.isArray(args[1])) {
        // الشكل القديم: rectangle = 19
        let k = 0;
        let cur: number[] = [];
        for (const op of args[0] as number[]) {
          if (op === O.rectangle) {
            const [x, y, w, h] = (args[1] as number[]).slice(k, k + 4);
            sub.push([x!, y!, x! + w!, y! + h!]);
            k += 4;
          } else if (op === O.moveTo || op === O.lineTo) {
            if (op === O.moveTo && cur.length) (sub.push(cur), (cur = []));
            cur.push(args[1][k], args[1][k + 1]);
            k += 2;
          } else if (op === O.curveTo) k += 6;
          else if (op === O.curveTo2 || op === O.curveTo3) k += 4;
        }
        if (cur.length) sub.push(cur);
      }
      for (const pts of sub) {
        if (pts.length < 4) continue;
        let x0 = Infinity,
          y0 = Infinity,
          x1 = -Infinity,
          y1 = -Infinity;
        for (let q = 0; q < pts.length; q += 2) {
          const [x, y] = apply(ctm, pts[q]!, pts[q + 1]!);
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
        rects.push({ x0, y0, x1, y1, color: fill });
      }
    }
  }
  return { items, rects, index };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// ───────────── الجدول ─────────────

const NAME_KEYS = ['الصنف', 'المادة', 'اسم', 'البيان', 'المنتج', 'الاسم', 'الوصف'];
const PRICE_KEYS = ['سعر', 'السعر', 'price'];
const PACK_KEYS = ['سعة', 'تعبئة', 'التعبئة', 'العدد'];
const CODE_KEYS = ['الرمز', 'كود', 'رقم المادة', 'code'];
const BARCODE_KEYS = ['باركود', 'الباركود', 'barcode'];
const has = (s: string, keys: string[]) => keys.some((k) => s.toLowerCase().includes(k.toLowerCase()));

type Role = 'name' | 'price' | 'code' | 'barcode' | 'pack' | 'extra' | 'none';
type Col = { x0: number; x1: number; head: string; role: Role };

function cluster(vals: number[], tol: number): number[] {
  const out: number[][] = [];
  for (const v of [...vals].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && v - last[last.length - 1]! <= tol) last.push(v);
    else out.push([v]);
  }
  return out.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
}

const inside = (it: Item, x0: number, x1: number, yTop: number, yBot: number) => {
  const cx = (it.x0 + it.x1) / 2;
  return cx >= x0 && cx <= x1 && it.y <= yTop && it.y >= yBot;
};

function lines(page: Page) {
  const v = page.rects.filter((r) => r.x1 - r.x0 <= 2.5 && r.y1 - r.y0 > 6);
  const h = page.rects.filter((r) => r.y1 - r.y0 <= 2.5 && r.x1 - r.x0 > 6);
  return { v, h };
}

function roleOf(head: string, used: Set<Role>): Role {
  if (!head) return 'none';
  if (has(head, NAME_KEYS) && !used.has('name')) return 'name';
  if (has(head, PRICE_KEYS) && !used.has('price')) return 'price';
  if (has(head, BARCODE_KEYS)) return 'barcode';
  if (has(head, CODE_KEYS)) return 'code';
  if (has(head, PACK_KEYS)) return 'pack';
  return 'extra';
}

/** سطر العناوين: سطر فيه كلمة للاسم وكلمة للسعر */
function findHeader(page: Page): { y: number; items: Item[] } | null {
  const rows = cluster(
    page.items.map((i) => i.y),
    2,
  );
  for (const y of rows.sort((a, b) => b - a)) {
    const its = page.items.filter((i) => Math.abs(i.y - y) <= 3);
    const t = cellText(its).text;
    if (has(t, NAME_KEYS) && has(t, PRICE_KEYS)) return { y, items: its };
  }
  return null;
}

function columnsFor(page: Page, header: { y: number; items: Item[] } | null, prev: Col[] | null): Col[] | null {
  const { v } = lines(page);
  const xs = cluster(
    v.filter((r) => r.y1 - r.y0 > 12).map((r) => (r.x0 + r.x1) / 2),
    2.5,
  );
  let cols: Col[] = [];
  if (xs.length >= 3) {
    for (let k = 0; k + 1 < xs.length; k++) if (xs[k + 1]! - xs[k]! > 6) cols.push({ x0: xs[k]!, x1: xs[k + 1]!, head: '', role: 'none' });
  } else if (header) {
    // بلا خطوط: كل عنوان عمود، والحدود بنص المسافة بيناتهن
    const hs = header.items.filter((i) => i.s.trim()).sort((a, b) => a.x0 - b.x0);
    const centers = cluster(
      hs.map((i) => (i.x0 + i.x1) / 2),
      8,
    );
    for (let k = 0; k < centers.length; k++)
      cols.push({ x0: k ? (centers[k - 1]! + centers[k]!) / 2 : -1e6, x1: k + 1 < centers.length ? (centers[k]! + centers[k + 1]!) / 2 : 1e6, head: '', role: 'none' });
  } else if (prev) {
    return prev.map((c) => ({ ...c }));
  }
  if (!cols.length) return null;
  if (header) {
    const used = new Set<Role>();
    for (const c of cols) {
      c.head = cellText(header.items.filter((i) => inside(i, c.x0, c.x1, header.y + 4, header.y - 4))).text;
      c.role = roleOf(c.head, used);
      used.add(c.role);
    }
  } else if (prev) {
    // صفحة بلا عناوين: نفس أدوار أعمدة الصفحة الأولى حسب الموقع
    for (const c of cols) {
      const mid = (c.x0 + c.x1) / 2;
      const p = prev.reduce((a, b) => (Math.abs((a.x0 + a.x1) / 2 - mid) <= Math.abs((b.x0 + b.x1) / 2 - mid) ? a : b));
      if (Math.abs((p.x0 + p.x1) / 2 - mid) < Math.max(12, (p.x1 - p.x0) / 2)) Object.assign(c, { head: p.head, role: p.role });
    }
  } else return null;
  return cols;
}

/** حدود الأسطر: الخطوط الأفقية اللي بتقطع عمود الاسم، وإلا كل سطر نص بعمود الاسم سطر */
function rowBands(page: Page, nameCol: Col, below: number): [number, number][] {
  const { h } = lines(page);
  const mid = (nameCol.x0 + nameCol.x1) / 2;
  const ys = cluster(
    h.filter((r) => r.x0 <= mid && r.x1 >= mid && (r.y0 + r.y1) / 2 < below).map((r) => (r.y0 + r.y1) / 2),
    1.5,
  ).sort((a, b) => b - a);
  if (ys.length >= 2) {
    const out: [number, number][] = [];
    for (let k = 0; k + 1 < ys.length; k++) if (ys[k]! - ys[k + 1]! > 4) out.push([ys[k]!, ys[k + 1]!]);
    return out;
  }
  const base = cluster(
    page.items.filter((i) => inside(i, nameCol.x0, nameCol.x1, below, -1e6) && i.s.trim()).map((i) => i.y),
    2,
  ).sort((a, b) => b - a);
  return base.map((y) => [y + 8, y - 4]);
}

/** الخلايا المدموجة بعمود: المناطق الملوّنة، وإلا حسب الخطوط الأفقية اللي بتقطع العمود (الخلية المدموجة ما فيها خطوط) */
function mergedRegions(page: Page, c: Col): [number, number][] {
  const fills = fillRegions(page, c);
  if (fills.length) return fills;
  const mid = (c.x0 + c.x1) / 2;
  const ys = cluster(
    lines(page)
      .h.filter((r) => r.x0 <= mid && r.x1 >= mid)
      .map((r) => (r.y0 + r.y1) / 2),
    1.5,
  ).sort((a, b) => b - a);
  const out: [number, number][] = [];
  for (let k = 0; k + 1 < ys.length; k++) if (ys[k]! - ys[k + 1]! > 4) out.push([ys[k]!, ys[k + 1]!]);
  return out;
}

/** المناطق الملوّنة بعمود: المستطيلات المتلاصقة بنفس اللون = خلية مدموجة وحدة */
function fillRegions(page: Page, c: Col): [number, number][] {
  const w = c.x1 - c.x0;
  const rs = page.rects
    .filter((r) => r.x1 - r.x0 > 3 && r.y1 - r.y0 > 3 && Math.min(r.x1, c.x1) - Math.max(r.x0, c.x0) > w * 0.6)
    .sort((a, b) => b.y1 - a.y1);
  const out: { top: number; bot: number; color: string }[] = [];
  for (const r of rs) {
    const last = out[out.length - 1];
    if (last && last.color === r.color && last.bot - r.y1 < 2) last.bot = Math.min(last.bot, r.y0);
    else out.push({ top: r.y1, bot: r.y0, color: r.color });
  }
  return out.filter((r) => r.color !== '#ffffff' && r.color !== '#000000').map((r) => [r.top, r.bot]);
}

// ───────────── دمج النص مع القراءة كصورة ─────────────

function ratio(a: string, b: string): number {
  if (!a && !b) return 1;
  const m = lcs(a, b);
  return (2 * m) / (a.length + b.length);
}
/** طول أطول تسلسل مشترك */
function lcs(a: string, b: string): number {
  const A = [...a];
  const B = [...b];
  let prev = new Array(B.length + 1).fill(0);
  for (let i = 1; i <= A.length; i++) {
    const cur = new Array(B.length + 1).fill(0);
    for (let j = 1; j <= B.length; j++) cur[j] = A[i - 1] === B[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  return prev[B.length];
}

export function agreement(layer: string, ocr: string): number {
  const known = layer.replace(new RegExp(HOLE, 'g'), '').replace(/ /g, '');
  if (!known) return 0;
  let s = lcs(known, ocr.replace(/ /g, '')) / [...known].length;
  const d = (t: string) => (t.match(/\d+/g) ?? []).join(',');
  if (d(layer) === d(ocr)) s += 0.2;
  return s;
}

function wordSim(lw: string, ow: string): number {
  const known = lw.replace(new RegExp(HOLE, 'g'), '');
  if (!known) return /\d/.test(ow) ? 0.1 : 0.35;
  let r = ratio(known, ow);
  if (lw.includes(HOLE)) r = Math.max(r, (lcs(known, ow) / [...known].length) * 0.9);
  return r;
}

/** نص الملف هو الأساس (كلماته دقيقة)، والكلمات الناقصة بس بتنآخد من القراءة كصورة */
export function fillHoles(layer: string, ocr: string): string {
  const H = new RegExp(HOLE, 'g');
  if (!layer.includes(HOLE)) return layer;
  const L = layer.split(' ').filter(Boolean);
  if (!ocr) return L.map((w) => w.replace(H, '')).filter(Boolean).join(' ');
  const Ow = ocr.split(' ').filter(Boolean);
  const n = L.length;
  const m = Ow.length;
  const GAP = -0.15;
  const pair = (i: number, j: number) => {
    const s = wordSim(L[i]!, Ow[j]!);
    return s >= 0.3 ? s : -0.5;
  };
  const S: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 1; i <= n; i++) S[i]![0] = S[i - 1]![0]! + GAP;
  for (let j = 1; j <= m; j++) S[0]![j] = S[0]![j - 1]! + GAP;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) S[i]![j] = Math.max(S[i - 1]![j - 1]! + pair(i - 1, j - 1), S[i - 1]![j]! + GAP, S[i]![j - 1]! + GAP);
  const anyHoleOnly = L.some((w) => !w.replace(H, ''));
  const out: string[] = [];
  let i = n;
  let j = m;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && near(S[i]![j]!, S[i - 1]![j - 1]! + pair(i - 1, j - 1))) {
      const lw = L[i - 1]!;
      const ow = Ow[j - 1]!;
      if (!lw.includes(HOLE)) out.push(lw);
      else {
        const ld = lw.replace(H, '').match(/[\d.]+/g) ?? [];
        const od = ow.match(/[\d.]+/g) ?? [];
        // الأرقام من الملف (القراءة بتغلط فيها)، والحروف من القراءة
        out.push(ld.length && ld.length === od.length ? ow.replace(/[\d.]+/g, () => ld.shift()!) : ow);
      }
      i--;
      j--;
    } else if (i > 0 && near(S[i]![j]!, S[i - 1]![j]! + GAP)) {
      const lw = L[i - 1]!;
      // كلمة ناقصة ما إلها مقابل: القراءة غطّتها (إلا إذا فيها أرقام مش بالقراءة)
      if (!lw.includes(HOLE) || (lw.match(/\d+/g) ?? []).some((d) => !ocr.includes(d))) {
        const t = lw.replace(H, '');
        if (t) out.push(t);
      }
      i--;
    } else {
      const ow = Ow[j - 1]!;
      // كلمة بالقراءة جنب كلمة ناقصة (الفراغ بينهن ضايع بالملف: «زع��الأم���» ← «زعتر الأمين»)
      const nextToHole = (L[i - 1]?.includes(HOLE) || L[i]?.includes(HOLE)) && /[؀-ۿ]{2}/.test(ow);
      if ((anyHoleOnly || nextToHole) && !/\d/.test(ow)) out.push(ow);
      j--;
    }
  }
  return out.reverse().join(' ');
}

const DOT_LETTERS = new Set([...'بتثنيىئ']);
function dotSlip(w: string, best: string): boolean {
  // فرق حرف منقّط واحد بس (الذهي/الذهى ← الذهبي)
  let a = 0;
  while (a < w.length && a < best.length && w[a] === best[a]) a++;
  let b = 0;
  while (b < w.length - a && b < best.length - a && w[w.length - 1 - b] === best[best.length - 1 - b]) b++;
  const x = w.slice(a, w.length - b);
  const y = best.slice(a, best.length - b);
  const changed = [...x, ...y];
  return changed.length > 0 && x.length <= 1 && y.length <= 2 && changed.every((c) => DOT_LETTERS.has(c));
}

/** تصحيح بالأغلبية: كلمة بينها وبين كلمة متكررة بالملف حرف منقّط بس بتصير متلها */
export function voteWords(rows: PdfRow[], keys: string[]): void {
  const cnt = new Map<string, number>();
  for (const r of rows) for (const k of keys) for (const w of String(r[k] ?? '').split(' ')) if (w && !/\d/.test(w)) cnt.set(w, (cnt.get(w) ?? 0) + 1);
  const common = [...cnt].filter(([, n]) => n >= 3).map(([w]) => w);
  const fix = new Map<string, string>();
  for (const [w, n] of cnt) {
    if (w.length < 3) continue;
    const c = common.filter((c) => c !== w && cnt.get(c)! >= 2 * n && dotSlip(w, c)).sort((a, b) => cnt.get(b)! - cnt.get(a)!)[0];
    if (c) fix.set(w, c);
  }
  if (!fix.size) return;
  for (const r of rows)
    for (const k of keys)
      if (typeof r[k] === 'string' && r[k])
        r[k] = String(r[k])
          .split(' ')
          .map((w) => fix.get(w) ?? w)
          .join(' ');
}

// ───────────── الكل ─────────────

// ───────────── أي PDF تاني: قائمة بلا خطوط ولا عناوين معروفة ─────────────
// الأسطر من مواقع النص، الخانات من الفراغات، الأعمدة من تطابق الخانات بين الأسطر.
// سطر مادة = فيه نص + رقم. سطر نص لحاله بين المواد = تصنيف. عمود السعر بينختار تلقائياً والزبون بيقدر يغيّره.

type Cell = { text: string; x0: number; x1: number; num: number | null };
const CUR = String.raw`(?:[$€£₺]|usd|tl|syp|ل\.?\s?س\.?|ليرة|دولار)`;
const NUM_RE = new RegExp(String.raw`^(?:${CUR}\s*)?-?\d[\d,٬. ]*\s*(?:${CUR})?$`, 'i');
/** «1,250.50» ← 1250.5 · «12,5» ← 12.5 · «$8.90» ← 8.9 · «1.250,50» ← 1250.5 · «ل.س 9,500» ← 9500 */
export function parseNum(text: string): number | null {
  const t = normText(text).trim();
  if (!t || !NUM_RE.test(t)) return null;
  let d = t.replace(/[^\d.,-]/g, '').replace(/^[.,]+|[.,]+$/g, '');
  if (!/\d/.test(d)) return null;
  const lastDot = d.lastIndexOf('.');
  const lastComma = d.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) d = lastComma > lastDot ? d.replace(/\./g, '').replace(',', '.') : d.replace(/,/g, '');
  else if (lastComma >= 0) d = /^-?\d{1,3}(,\d{3})+$/.test(d) ? d.replace(/,/g, '') : /^-?\d+,\d+$/.test(d) ? d.replace(',', '.') : '';
  else if ((d.match(/\./g)?.length ?? 0) > 1) d = /^-?\d{1,3}(\.\d{3})+$/.test(d) ? d.replace(/\./g, '') : '';
  const n = d ? Number(d) : NaN;
  return Number.isFinite(n) ? n : null;
}
const LETTERS = /[A-Za-z؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/g;

/** «........ ل» ← نقاط لحال وحرف لحال (العرض بالتقريب حسب عدد الحروف) */
function splitLeaders(items: Item[]): Item[] {
  const out: Item[] = [];
  for (const it of items) {
    const parts = it.s.split(/([.…·_]{3,})/).filter((x) => x);
    if (parts.length < 2) {
      out.push(it);
      continue;
    }
    const w = (it.x1 - it.x0) / [...it.s].length;
    // بالـPDF العربي الحروف مرتّبة بالعرض (من الشمال)
    let x = it.x0;
    for (const s of parts) {
      const len = [...s].length;
      out.push({ ...it, s, x0: x, x1: x + w * len });
      x += w * len;
    }
  }
  return out;
}

function lineCells(items: Item[]): Cell[] {
  const its = splitLeaders(items.filter((i) => i.s.trim())).filter((i) => i.s.trim()).sort((a, b) => a.x0 - b.x0);
  const groups: Item[][] = [];
  let cut = false;
  for (const it of its) {
    // نقاط/خطوط بين الاسم والسعر = فاصل
    if (/^[\s.…·_\-–—]+$/.test(it.s) && it.s.replace(/\s/g, '').length >= 2) {
      cut = true;
      continue;
    }
    if (cut) (groups.push([it]), (cut = false));
    else {
    const g = groups[groups.length - 1];
    const last = g?.[g.length - 1];
    // فراغ أعرض من حرفين تقريباً = خانة جديدة
    if (g && last && it.x0 - Math.max(...g.map((x) => x.x1)) < Math.max(4, Math.min(it.h, last.h) * 1.1)) g.push(it);
    else groups.push([it]);
    }
  }
  return groups.map((g) => {
    const text = cellText(g).text.replace(new RegExp(HOLE, 'g'), '');
    return { text, x0: Math.min(...g.map((i) => i.x0)), x1: Math.max(...g.map((i) => i.x1)), num: parseNum(text) };
  }).filter((c) => c.text);
}

function pageLines(page: Page): { y: number; cells: Cell[] }[] {
  const its = page.items.filter((i) => i.s.trim());
  const lines: { y: number; h: number; items: Item[] }[] = [];
  for (const it of [...its].sort((a, b) => b.y - a.y)) {
    const l = lines.find((x) => Math.abs(x.y - it.y) < Math.max(2, Math.min(x.h, it.h) * 0.5));
    if (l) l.items.push(it);
    else lines.push({ y: it.y, h: it.h, items: [it] });
  }
  return lines.sort((a, b) => b.y - a.y).map((l) => ({ y: l.y, cells: lineCells(l.items) })).filter((l) => l.cells.length);
}

type LCol = { x0: number; x1: number; cells: Map<number, Cell> };
const rtlOf = (cells: Cell[]) => cells.some((c) => isRtl(c.text));
const overlap = (a: { x0: number; x1: number }, b: { x0: number; x1: number }) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);

export function readLoose(pages: Page[]): Omit<PdfTable, 'holes' | 'ocrUsed'> {
  type L = { y: number; cells: Cell[]; page: number; id: number };
  const all: L[] = [];
  for (const pg of pages) for (const l of pageLines(pg)) all.push({ ...l, page: pg.index, id: all.length });
  // «اسم ..... 24.5$» بخانة وحدة: السعر بآخر السطر لحاله
  for (const l of all) {
    if (l.cells.some((c) => c.num !== null)) continue;
    const last = l.cells[l.cells.length - (rtlOf(l.cells) ? 1 : 1)]!;
    const cell = rtlOf(l.cells) ? l.cells.reduce((a, b) => (b.x0 < a.x0 ? b : a)) : last;
    const m = /^(.*?[^\s.…:=\-–])[\s.…:=\-–]*?\s[\s.…:=\-–]*((?:[$€£₺]\s?)?\d[\d,٬]*(?:\.\d+)?\s*(?:[$€£₺]|ل\.?\s?س\.?|ليرة|دولار|usd|tl)?)$/i.exec(cell.text);
    if (!m || (m[1]!.match(LETTERS)?.length ?? 0) < 2) continue;
    const n = parseNum(m[2]!);
    if (n === null) continue;
    const name = m[1]!.replace(/[\s.…:=\-–]+$/, '').trim();
    const w = cell.x1 - cell.x0;
    const numCell: Cell = { text: m[2]!.trim(), num: n, x0: rtlOf(l.cells) ? cell.x0 : cell.x1 - w * 0.15, x1: rtlOf(l.cells) ? cell.x0 + w * 0.15 : cell.x1 };
    const nameCell: Cell = { text: name, num: null, x0: rtlOf(l.cells) ? cell.x0 + w * 0.2 : cell.x0, x1: rtlOf(l.cells) ? cell.x1 : cell.x1 - w * 0.2 };
    l.cells = l.cells.flatMap((c) => (c === cell ? [nameCell, numCell] : [c]));
  }
  const isText = (c: Cell) => c.num === null && (c.text.match(LETTERS)?.length ?? 0) >= 2;
  const isRow = (l: L) => l.cells.some(isText) && l.cells.some((c) => c.num !== null);
  const rowLines = all.filter(isRow);
  if (!rowLines.length) return { rows: [], columns: [], headers: [], title: '' };
  const rtl = all.some((l) => l.cells.some((c) => isRtl(c.text)));
  // الأعمدة: كل خانة على العمود اللي بيتقاطع معها أكتر (وما فيه خانة من نفس السطر)
  const cols: LCol[] = [];
  for (const l of rowLines) {
    for (const c of l.cells) {
      let best: LCol | null = null;
      let bo = 0;
      for (const col of cols) {
        const o = overlap(col, c);
        if (o > bo && !col.cells.has(l.id)) (best = col), (bo = o);
      }
      if (best) {
        best.cells.set(l.id, c);
        best.x0 = Math.min(best.x0, c.x0);
        best.x1 = Math.max(best.x1, c.x1);
      } else cols.push({ x0: c.x0, x1: c.x1, cells: new Map([[l.id, c]]) });
    }
  }
  // أعمدة بتتقاطع وما بتجتمع بنفس السطر = نفس العمود
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i < cols.length && !merged; i++)
      for (let j = i + 1; j < cols.length && !merged; j++) {
        const a = cols[i]!, b = cols[j]!;
        if (overlap(a, b) > 0 && ![...b.cells.keys()].some((k) => a.cells.has(k))) {
          for (const [k, v] of b.cells) a.cells.set(k, v);
          a.x0 = Math.min(a.x0, b.x0);
          a.x1 = Math.max(a.x1, b.x1);
          cols.splice(j, 1);
          merged = true;
        }
      }
  }
  // ترتيب القراءة
  cols.sort((a, b) => (rtl ? b.x1 - a.x1 : a.x0 - b.x0));
  const numShare = (c: LCol) => [...c.cells.values()].filter((x) => x.num !== null).length / c.cells.size;
  const textCols = cols.filter((c) => numShare(c) < 0.5);
  const numCols = cols.filter((c) => numShare(c) >= 0.5);
  const weight = (c: LCol) => [...c.cells.values()].reduce((s, x) => s + (x.text.match(LETTERS)?.length ?? 0), 0);
  const nameCol = textCols.reduce<LCol | null>((a, b) => (!a || weight(b) > weight(a) ? b : a), null);
  if (!nameCol) return { rows: [], columns: [], headers: [], title: '' };
  // العناوين: آخر سطر قبل أول مادة كل خاناته نص وبيتقاطع مع الأعمدة
  const firstRow = rowLines[0]!;
  const head = all.filter((l) => l.id < firstRow.id && l.cells.length >= 2 && l.cells.every((c) => c.num === null)).pop();
  const headOf = (col: LCol) => head?.cells.filter((c) => overlap(c, col) > -6).map((c) => c.text).join(' ') ?? '';
  const headers = head ? head.cells.map((c) => c.text) : [];
  // نوع كل عمود أرقام
  const vals = (c: LCol) => [...c.cells.values()].map((x) => x.num).filter((n): n is number => n !== null);
  const isSerial = (c: LCol) => { const v = vals(c); return v.length >= 2 && v.every((n, i) => Number.isInteger(n) && (i === 0 || n === v[i - 1]! + 1)); };
  const isBarcode = (c: LCol) => vals(c).every((n) => Number.isInteger(n) && String(n).length >= 8);
  const TOTAL = ['إجمالي', 'الإجمالي', 'المجموع', 'total', 'amount', 'القيمة الكلية'];
  const QTY = ['الكمية', 'كمية', 'العدد', 'qty', 'quantity', 'عدد'];
  const named = numCols.map((c, k) => {
    const h = headOf(c);
    const kind = isSerial(c) ? 'serial' : isBarcode(c) ? 'barcode' : has(h, PRICE_KEYS) || /إفرادي|الافرادي|unit/i.test(h) ? 'price' : has(h, TOTAL) ? 'total' : has(h, QTY) ? 'qty' : has(h, CODE_KEYS) ? 'code' : 'num';
    return { c, kind, key: h || `رقم ${k + 1}` };
  });
  const cand = named.filter((n) => n.kind === 'price').concat(named.filter((n) => n.kind === 'num'));
  // سعر من بين الأرقام: عنوانه سعر، وإلا أكتر عمود معبّى (وبالتساوي آخر عمود بالقراءة قبل الإجمالي)
  const price = cand.length ? cand.reduce((a, b) => (b.kind === 'price' && a.kind !== 'price') || (b.kind === a.kind && b.c.cells.size > a.c.cells.size) ? b : a) : named.find((n) => n.kind === 'total') ?? null;
  // التصنيف: سطر نص لحاله قبل مادة (إذا في تصنيفين عالأقل)
  const cats = new Map<number, string>();
  let cur = '';
  // أول سطر بالملف (قبل المواد) = عنوان مش تصنيف
  const top = all[0] && all[0].id < firstRow.id ? all[0] : null;
  const catLines = all.filter((l) => l !== top && !isRow(l) && l.cells.length === 1 && isText(l.cells[0]!) && l.cells[0]!.text.length <= 40 && l.id > (head?.id ?? -1));
  const useCats = new Set(catLines.map((l) => l.cells[0]!.text)).size >= 2;
  const rows: PdfRow[] = [];
  const extraKeys: string[] = [];
  for (const l of all) {
    if (useCats && catLines.includes(l)) cur = l.cells[0]!.text;
    if (!isRow(l)) continue;
    const name = nameCol.cells.get(l.id)?.text ?? l.cells.filter(isText).map((c) => c.text).join(' ');
    if (!name || has(name, NAME_KEYS) && has(l.cells.map((c) => c.text).join(' '), PRICE_KEYS)) continue;
    const row: PdfRow = { الاسم: name };
    if (cur) row['التصنيف'] = cur;
    if (price) { const v = price.c.cells.get(l.id)?.num; if (v != null) row['سعر المبيع'] = v; }
    for (const n of named) {
      if (n === price || n.kind === 'serial') continue;
      const cell = n.c.cells.get(l.id);
      if (!cell) continue;
      const key = n.kind === 'barcode' ? 'الباركود' : n.key;
      row[key] = n.kind === 'barcode' ? cell.text.replace(/\D/g, '') : cell.text;
      if (!extraKeys.includes(key)) extraKeys.push(key);
    }
    for (const t of textCols) {
      if (t === nameCol) continue;
      const cell = t.cells.get(l.id);
      const key = headOf(t) || 'ملاحظات';
      if (cell) { row[key] = cell.text; if (!extraKeys.includes(key)) extraKeys.push(key); }
    }
    rows.push(row);
  }
  const titleLine = top && top !== head ? top : null;
  const priceCols = named.filter((n) => n !== price && n.kind !== 'serial' && n.kind !== 'barcode').map((n) => n.key);
  return { rows, columns: ['الاسم', 'التصنيف', 'سعر المبيع', ...extraKeys], headers: [...headers, ...(price ? [headOf(price.c)] : [])], title: titleLine?.cells.map((c) => c.text).join(' ') ?? '', priceCols, loose: true };
}

/** صفحة ممسوحة (صورة بلا نص): كلماتها بمواقعها (إحداثيات PDF) */
export type OcrPageFn = (pageIndex: number) => Promise<{ s: string; x0: number; x1: number; y: number; h: number }[]>;
export type ReadOptions = { ocr?: OcrFn; ocrPage?: OcrPageFn; onProgress?: (done: number, total: number) => void; onPageOcr?: (done: number, total: number) => void };

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function readPdfTable(pdfjs: any, doc: any, opts: ReadOptions = {}): Promise<PdfTable> {
  const pages: Page[] = [];
  for (let p = 1; p <= doc.numPages; p++) pages.push(await readPage(pdfjs, await doc.getPage(p), p - 1));
  // صفحات ممسوحة: منقراها كصورة كاملة
  const scanned = pages.filter((pg) => pg.items.filter((i) => i.s.replace(new RegExp(HOLE, 'g'), '').trim()).length < 3);
  let pageOcr = false;
  if (opts.ocrPage && scanned.length) {
    let done = 0;
    for (const pg of scanned) {
      opts.onPageOcr?.(done, scanned.length);
      const words = await opts.ocrPage(pg.index);
      if (words.length) (pg.items = words.map((w) => ({ ...w, s: normText(w.s) })).filter((w) => w.s)), (pageOcr = true);
      opts.onPageOcr?.(++done, scanned.length);
    }
  }
  /* eslint-enable @typescript-eslint/no-explicit-any */
  let cols: Col[] | null = null;
  let title = '';
  let holes = 0;
  let ocrUsed = pageOcr;
  const work: { page: Page; box: PdfBox; layer: string; multiline: boolean; set: (t: string) => void }[] = [];
  const rows: PdfRow[] = [];
  const headCols: string[] = [];
  const headers: string[] = [];
  for (const page of pages) {
    const header = findHeader(page);
    if (header && !title) {
      // العنوان: النص اللي فوق سطر العناوين
      title = cellText(page.items.filter((i) => i.y > header.y + 4)).text;
    }
    const c = columnsFor(page, header, cols);
    if (!c) continue;
    if (!cols) headers.push(...c.map((x) => x.head).filter(Boolean));
    if (!cols) for (const x of c) if (x.head && x.role !== 'name' && x.role !== 'price' && !headCols.includes(x.head)) headCols.push(x.head);
    cols = c;
    const nameCol = c.find((x) => x.role === 'name');
    if (!nameCol) continue;
    const top = header ? header.y - 3 : 1e6;
    const bands = rowBands(page, nameCol, top);
    const catCols = c.filter((x) => x.role === 'none');
    const regions = new Map<Col, { top: number; bot: number; text: string; box: PdfBox }[]>();
    for (const cc of catCols) {
      regions.set(
        cc,
        mergedRegions(page, cc)
          .filter(([t]) => t <= top + 1)
          .map(([t, b]) => {
            const its = page.items.filter((i) => inside(i, cc.x0, cc.x1, t, b));
            // القراءة كصورة على مكان الكتابة بس (الخانة المدموجة طويلة والكلمة صغيرة بنصها)
            const box = its.length
              ? { x0: cc.x0, x1: cc.x1, y0: Math.max(b, Math.min(...its.map((i) => i.y)) - 4), y1: Math.min(t, Math.max(...its.map((i) => i.y + i.h)) + 4) }
              : { x0: cc.x0, y0: b, x1: cc.x1, y1: t };
            return { top: t, bot: b, text: cellText(its).text, box };
          }),
      );
    }
    const textAt = (col: Col, band: [number, number]) => {
      const its = page.items.filter((i) => inside(i, col.x0, col.x1, band[0], band[1]));
      return { ...cellText(its), box: { x0: col.x0, y0: band[1], x1: col.x1, y1: band[0] } };
    };
    for (const band of bands) {
      const name = textAt(nameCol, band);
      if (!name.text || has(name.text, NAME_KEYS)) continue;
      const row: PdfRow = {};
      for (const col of c) {
        if (col.role === 'none') continue;
        const t = col === nameCol ? name : textAt(col, band);
        const key = col.role === 'name' ? 'الاسم' : col.role === 'price' ? 'سعر المبيع' : col.role === 'code' ? 'الرمز' : col.role === 'barcode' ? 'الباركود' : col.head;
        if (col.role === 'price') {
          const m = t.text.replace(new RegExp(HOLE, 'g'), '').match(/\d+(?:[.,]\d+)?/);
          if (m) row[key] = Number(m[0].replace(',', '.'));
          continue;
        }
        row[key] = t.text;
        if (t.text.includes(HOLE)) {
          holes++;
          work.push({ page, box: t.box, layer: t.text, multiline: t.lines > 1, set: (v) => (row[key] = v) });
        }
      }
      // التصنيف
      const mid = (band[0] + band[1]) / 2;
      for (const cc of catCols) {
        const reg = regions.get(cc)?.find((r) => mid <= r.top && mid >= r.bot);
        if (reg) {
          if (reg.text && !/^[\d.\s]+$/.test(reg.text.replace(new RegExp(HOLE, 'g'), ''))) {
            row['التصنيف'] = reg.text;
            if (reg.text.includes(HOLE) && !work.some((w) => w.box === reg.box)) {
              holes++;
              const r0 = reg;
              work.push({ page, box: reg.box, layer: reg.text, multiline: false, set: (v) => (r0.text = v) });
            }
            (row as Record<string, unknown>)['__reg'] = reg;
          }
          break;
        }
        const t = textAt(cc, band).text;
        if (t && !/^[\d.\s]+$/.test(t)) {
          row['التصنيف'] = t;
          break;
        }
      }
      rows.push(row);
    }
  }
  // القراءة كصورة للخلايا الناقصة
  if (opts.ocr && work.length) {
    ocrUsed = true;
    let done = 0;
    for (const w of work) {
      let cands = await opts.ocr(w.page.index, w.box, { multiline: w.multiline, scales: [300 / 72, 220 / 72] });
      cands = cands.map(normText).filter(Boolean);
      // ما اتفقوا (أو ما طلع شي): دقة أعلى، وأقل (الكلمة الكبيرة لحالها بتضيع على القراءة بالدقة العالية)
      if (cands.length < 2 || cands[0] !== cands[1]) {
        const more = await opts.ocr(w.page.index, w.box, { multiline: w.multiline, scales: cands.length === 2 ? [400 / 72, 150 / 72] : [150 / 72] });
        cands.push(...more.map(normText).filter(Boolean));
      }
      const best = cands.length ? cands.reduce((a, b) => {
        const ca = cands.filter((x) => x === a).length;
        const cb = cands.filter((x) => x === b).length;
        return cb > ca || (cb === ca && agreement(w.layer, b) > agreement(w.layer, a)) ? b : a;
      }) : '';
      w.set(fillHoles(w.layer, best));
      opts.onProgress?.(++done, work.length);
    }
  }
  const H = new RegExp(HOLE, 'g');
  for (const r of rows) {
    const reg = (r as Record<string, unknown>)['__reg'] as { text: string } | undefined;
    if (reg) r['التصنيف'] = reg.text;
    delete (r as Record<string, unknown>)['__reg'];
    for (const k of Object.keys(r)) if (typeof r[k] === 'string') r[k] = normText(String(r[k]).replace(H, ''));
  }
  voteWords(rows, ['الاسم', 'التصنيف']);
  const diag0 = `p${pages.length} t${pages.reduce((n, pg) => n + pg.items.length, 0)} r${pages.reduce((n, pg) => n + pg.rects.length, 0)} h${pages.filter((pg) => findHeader(pg)).length} c${cols ? cols.map((c) => c.role[0]).join('') : '-'}`;
  if (!rows.length) {
    const l = readLoose(pages);
    return { ...l, holes, ocrUsed, diag: `${diag0} L${l.rows.length} «${normText(pages[0]?.items.slice(0, 12).map((i) => i.s).join(' ') ?? '').slice(0, 60)}»` };
  }
  const columns = ['الاسم', 'التصنيف', 'سعر المبيع', ...headCols];
  const diag = `p${pages.length} t${pages.reduce((n, pg) => n + pg.items.length, 0)} r${pages.reduce((n, pg) => n + pg.rects.length, 0)} h${pages.filter((pg) => findHeader(pg)).length} c${cols ? cols.map((c) => c.role[0]).join('') : '-'} «${normText(pages[0]?.items.slice(0, 12).map((i) => i.s).join(' ') ?? '').slice(0, 60)}»`;
  return { rows, columns, headers, title, holes, ocrUsed, diag };
}

/** العملة والوحدة من العناوين والعنوان: «$» ← دولار، «سعر الطرد» ← طرد */
export function guessDefaults(t: PdfTable): { currency: 'USD' | ''; unit: string } {
  const all = [t.title, ...t.headers].join(' ');
  const currency = /\$|دولار|usd/i.test(all) ? 'USD' : '';
  const unit = /الطرد|طرد/.test(all) ? 'طرد' : /كرتونة|الكرتونة/.test(all) ? 'كرتونة' : /علبة/.test(all) ? 'علبة' : '';
  return { currency, unit };
}
