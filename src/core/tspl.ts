/**
 * طباعة الملصقات مباشرة للطابعة بأوامر TSPL (Xprinter وTSC وأغلب طابعات الملصقات الصينية)
 * بدون تعريف ويندوز: الطابعة بتعرف مقاس الملصق والفراغ من الأوامر نفسها، فما بيزحط الملصق
 * وما بيندار. كل ملصق صورة أبيض وأسود (8 نقاط بالمليمتر = 203dpi) مرسومة بالواجهة.
 */

/** صورة ملصق 1-bit: كل سطر `widthBytes` بايت، البت 1 = أسود. */
export interface LabelBitmap {
  widthBytes: number;
  height: number;
  /** طول = widthBytes × height */
  bits: Uint8Array;
}

export interface TsplOptions {
  /** مقاس الملصق بالمليمتر */
  w: number;
  h: number;
  /** الفراغ بين الملصقات بالمليمتر (0 = ورق متصل بعلامة سودا أو بدون فراغ) */
  gap: number;
  /** قلب الطباعة 180° إذا طالعة بالمقلوب */
  flip?: boolean;
  /** إزاحة بالمليمتر (يمين/يسار، فوق/تحت) إذا الطابعة مزحوطة شوي */
  dx?: number;
  dy?: number;
  /** غمق الطباعة 0..15 */
  density?: number;
  /** سرعة 1..6 */
  speed?: number;
}

export const TSPL_DOTS_PER_MM = 8;

const num = (n: number, min: number, max: number, def: number) => (Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def);
const mm = (n: number) => String(Math.round(n * 10) / 10);

/** أوامر الطابعة لكل الملصقات: كل صورة مع عدد نسخها. */
export function tsplJob(labels: { bitmap: LabelBitmap; copies: number }[], o: TsplOptions): Uint8Array {
  const w = num(o.w, 10, 120, 40);
  const h = num(o.h, 10, 300, 30);
  const gap = num(o.gap, 0, 20, 2);
  const dots = (v: number | undefined) => Math.round(num(v ?? 0, -10, 10, 0) * TSPL_DOTS_PER_MM);
  const head = [
    `SIZE ${mm(w)} mm,${mm(h)} mm`,
    `GAP ${mm(gap)} mm,0 mm`,
    `DIRECTION ${o.flip ? 0 : 1},0`,
    `REFERENCE ${Math.max(0, dots(o.dx))},${Math.max(0, dots(o.dy))}`,
    'OFFSET 0 mm',
    `DENSITY ${Math.round(num(o.density ?? 8, 0, 15, 8))}`,
    `SPEED ${Math.round(num(o.speed ?? 4, 1, 6, 4))}`,
    'SET TEAR ON',
    '',
  ].join('\r\n');
  const parts: Uint8Array[] = [ascii(head)];
  for (const { bitmap, copies } of labels) {
    const n = Math.round(num(copies, 0, 500, 0));
    if (!n) continue;
    const x = Math.max(0, -dots(o.dx));
    const y = Math.max(0, -dots(o.dy));
    parts.push(ascii(`CLS\r\nBITMAP ${x},${y},${bitmap.widthBytes},${bitmap.height},0,`));
    // بـ TSPL البت 0 = أسود، فمنقلب
    const data = new Uint8Array(bitmap.bits.length);
    for (let i = 0; i < data.length; i++) data[i] = ~bitmap.bits[i]! & 0xff;
    parts.push(data);
    parts.push(ascii(`\r\nPRINT 1,${n}\r\n`));
  }
  return concat(parts);
}

/** صفحة تجريبية: إطار على حدود الملصق وخط بالنص، لتعرف إذا المقاس والفراغ مظبوطين. */
export function tsplTest(o: TsplOptions): Uint8Array {
  const wd = Math.round(num(o.w, 10, 120, 40) * TSPL_DOTS_PER_MM);
  const hd = Math.round(num(o.h, 10, 300, 30) * TSPL_DOTS_PER_MM);
  const widthBytes = Math.ceil(wd / 8);
  const bits = new Uint8Array(widthBytes * hd);
  const set = (x: number, y: number) => {
    if (x >= 0 && x < wd && y >= 0 && y < hd) bits[y * widthBytes + (x >> 3)]! |= 0x80 >> (x & 7);
  };
  for (let t = 0; t < 3; t++) {
    for (let x = 0; x < wd; x++) (set(x, t), set(x, hd - 1 - t));
    for (let y = 0; y < hd; y++) (set(t, y), set(wd - 1 - t, y));
  }
  for (let x = 0; x < wd; x++) set(x, hd >> 1);
  for (let y = 0; y < hd; y++) set(wd >> 1, y);
  return tsplJob([{ bitmap: { widthBytes, height: hd, bits }, copies: 2 }], o);
}

/**
 * نفس الملصقات بس لطابعة إيصالات (كاشير، ESC/POS) حاطين فيها رول ملصقات: هي ما بتفهم TSPL
 * (بتطبع الأوامر كنص)، فمنبعت كل ملصق صورة بأمر GS v 0 ومنلفّ الورق بطول الملصق + الفراغ.
 * رأس الطباعة أعرض من الملصق، فالإزاحة الأفقية (dx، حتى 70 مم) بتجيب الصورة فوق الملصق.
 */
export function escposJob(labels: { bitmap: LabelBitmap; copies: number }[], o: TsplOptions): Uint8Array {
  const h = num(o.h, 10, 300, 30);
  const gap = num(o.gap, 0, 20, 2);
  const left = Math.round(num(o.dx ?? 0, 0, 70, 0) * TSPL_DOTS_PER_MM);
  const labelDots = Math.round(h * TSPL_DOTS_PER_MM);
  const pitch = Math.round((h + gap) * TSPL_DOTS_PER_MM);
  // طابعة الإيصالات ما بتحس بالفراغ بين الملصقات: الإزاحة فوق/تحت = لفّ ورق قبل أول ملصق
  // (أي قيمة، بتنحسب على طول ملصق + فراغ)، وبالآخر منكمّل الدورة فالطباعة الجاية بتبلش من نفس المكان.
  const shift = ((Math.round(num(o.dy ?? 0, -400, 400, 0) * TSPL_DOTS_PER_MM) % pitch) + pitch) % pitch;
  const parts: Uint8Array[] = [new Uint8Array([0x1b, 0x40, 0x1b, 0x33, 0x00])]; // ESC @ ، ESC 3 0 (بلا فراغ أسطر)
  if (shift) parts.push(feed(shift));
  for (const { bitmap, copies } of labels) {
    const n = Math.round(num(copies, 0, 500, 0));
    if (!n) continue;
    const img = padBitmap(o.flip ? rotate180(bitmap) : bitmap, left, 0, labelDots);
    const one = concat([...rasterBands(img), feed(pitch - img.height)]);
    for (let c = 0; c < n; c++) parts.push(one);
  }
  if (shift) parts.push(feed(pitch - shift));
  return concat(parts);
}

/** صفحة تجريبية لطابعة الإيصالات: نفس إطار tsplTest. */
export function escposTest(o: TsplOptions): Uint8Array {
  const t = testBitmap(o);
  return escposJob([{ bitmap: t, copies: 2 }], o);
}

function testBitmap(o: TsplOptions): LabelBitmap {
  const wd = Math.round(num(o.w, 10, 120, 40) * TSPL_DOTS_PER_MM);
  const hd = Math.round(num(o.h, 10, 300, 30) * TSPL_DOTS_PER_MM);
  const widthBytes = Math.ceil(wd / 8);
  const bits = new Uint8Array(widthBytes * hd);
  const set = (x: number, y: number) => {
    if (x >= 0 && x < wd && y >= 0 && y < hd) bits[y * widthBytes + (x >> 3)]! |= 0x80 >> (x & 7);
  };
  for (let t = 0; t < 3; t++) {
    for (let x = 0; x < wd; x++) (set(x, t), set(x, hd - 1 - t));
    for (let y = 0; y < hd; y++) (set(t, y), set(wd - 1 - t, y));
  }
  for (let x = 0; x < wd; x++) set(x, hd >> 1);
  for (let y = 0; y < hd; y++) set(wd >> 1, y);
  return { widthBytes, height: hd, bits };
}

/** فراغ عاليسار (left نقطة) وفوق/قص من فوق (top)، والطول ما بيزيد عن الملصق. */
function padBitmap(b: LabelBitmap, left: number, top: number, maxH: number): LabelBitmap {
  const srcW = b.widthBytes * 8;
  const widthBytes = Math.ceil((srcW + left) / 8);
  const height = Math.min(maxH, Math.max(1, b.height + top));
  const bits = new Uint8Array(widthBytes * height);
  for (let y = 0; y < height; y++) {
    const sy = y - top;
    if (sy < 0 || sy >= b.height) continue;
    for (let x = 0; x < srcW; x++) {
      if (!(b.bits[sy * b.widthBytes + (x >> 3)]! & (0x80 >> (x & 7)))) continue;
      const dx = x + left;
      bits[y * widthBytes + (dx >> 3)]! |= 0x80 >> (dx & 7);
    }
  }
  return { widthBytes, height, bits };
}

function rotate180(b: LabelBitmap): LabelBitmap {
  const w = b.widthBytes * 8;
  const bits = new Uint8Array(b.bits.length);
  for (let y = 0; y < b.height; y++)
    for (let x = 0; x < w; x++)
      if (b.bits[y * b.widthBytes + (x >> 3)]! & (0x80 >> (x & 7))) {
        const nx = w - 1 - x;
        const ny = b.height - 1 - y;
        bits[ny * b.widthBytes + (nx >> 3)]! |= 0x80 >> (nx & 7);
      }
  return { ...b, bits };
}

/** GS v 0 على شرايح 255 سطر (بعض الطابعات ذاكرتها صغيرة). */
function rasterBands(b: LabelBitmap): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let y = 0; y < b.height; y += 255) {
    const rows = Math.min(255, b.height - y);
    out.push(new Uint8Array([0x1d, 0x76, 0x30, 0x00, b.widthBytes & 0xff, b.widthBytes >> 8, rows & 0xff, rows >> 8]));
    out.push(b.bits.slice(y * b.widthBytes, (y + rows) * b.widthBytes));
  }
  return out;
}

/** لفّ الورق n نقطة (ESC J بحد 255 كل مرة). */
function feed(dots: number): Uint8Array {
  const out: number[] = [];
  for (let d = Math.max(0, dots); d > 0; d -= 255) out.push(0x1b, 0x4a, Math.min(255, d));
  return new Uint8Array(out);
}

/** صورة RGBA (من canvas) ← 1-bit: الغامق أسود. */
export function toBitmap(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, threshold = 160): LabelBitmap {
  const widthBytes = Math.ceil(width / 8);
  const bits = new Uint8Array(widthBytes * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = rgba[i + 3]! / 255;
      const lum = (0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!) * a + 255 * (1 - a);
      if (lum < threshold) bits[y * widthBytes + (x >> 3)]! |= 0x80 >> (x & 7);
    }
  return { widthBytes, height, bits };
}

function ascii(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) (out.set(p, at), (at += p.length));
  return out;
}

/** عرض رأس الطباعة بالنقاط (203 dpi): 80 مم = 72 مم طباعة (576)، 58 مم = 48 مم (384). */
export const RECEIPT_DOTS: Record<'80mm' | '58mm', number> = { '80mm': 576, '58mm': 384 };

/**
 * الإيصال مباشرة لطابعة الكاشير (ESC/POS) بلا تعريف: صورة الإيصال بطولها الحقيقي + لفّ لمكان القص + قص.
 * هيك ما في مقاس ورق بالتعريف (لا فراغات بالنص ولا ذيل فاضي) والطابعة بتقص بين كل إيصال والتاني.
 */
export function escposReceipt(bitmap: LabelBitmap, o: { copies?: number; cut?: boolean } = {}): Uint8Array {
  const img = trimBitmap(bitmap);
  const copies = Math.round(num(o.copies ?? 1, 1, 5, 1));
  const one = concat([...rasterBands(img), feed(3 * TSPL_DOTS_PER_MM), o.cut === false ? new Uint8Array() : new Uint8Array([0x1d, 0x56, 0x42, 0x10])]); // GS V 66 n: لفّ لمكان القص وقص
  const parts: Uint8Array[] = [new Uint8Array([0x1b, 0x40, 0x1b, 0x33, 0x00])];
  for (let c = 0; c < copies; c++) parts.push(one);
  return concat(parts);
}

/** فتح درج النقود المشبوك بطابعة الإيصالات (ESC p): نبضة على الرجلين 2 و5 لأن بعض الأدراج على 5. */
export function escposDrawer(): Uint8Array {
  return new Uint8Array([0x1b, 0x40, 0x1b, 0x70, 0x00, 0x19, 0xfa, 0x1b, 0x70, 0x01, 0x19, 0xfa]);
}

/**
 * الإيصال لطابعة باركود بوضع الملصقات (Xprinter XP-365B وأخواتها، TSPL) على ورق رول متصل:
 * ملصق واحد بطول الإيصال بالظبط (GAP 0 = ورق بلا فراغات)، فما بينقطع الطويل ولا بيطلع ذيل فاضي.
 */
export function tsplReceipt(bitmap: LabelBitmap, o: { copies?: number; paperMm?: number } = {}): Uint8Array {
  const img = trimBitmap(bitmap);
  const paper = num(o.paperMm ?? 80, 40, 112, 80);
  const imgMm = (img.widthBytes * 8) / TSPL_DOTS_PER_MM;
  const x = Math.max(0, Math.round(((paper - imgMm) / 2) * TSPL_DOTS_PER_MM));
  const h = img.height / TSPL_DOTS_PER_MM + 6; // 3 مم فوق و3 تحت
  const head = [`SIZE ${mm(paper)} mm,${mm(h)} mm`, 'GAP 0 mm,0 mm', 'DIRECTION 1,0', 'REFERENCE 0,0', 'OFFSET 0 mm', 'DENSITY 8', 'SPEED 4', 'SET TEAR ON', 'CLS', ''].join('\r\n');
  const data = new Uint8Array(img.bits.length);
  for (let i = 0; i < data.length; i++) data[i] = ~img.bits[i]! & 0xff;
  const copies = Math.round(num(o.copies ?? 1, 1, 5, 1));
  return concat([ascii(head + `BITMAP ${x},${3 * TSPL_DOTS_PER_MM},${img.widthBytes},${img.height},0,`), data, ascii(`\r\nPRINT 1,${copies}\r\n`)]);
}

/** طابعة باركود (وضع ملصقات TSPL) بينطبع عليها إيصال كاشير: Xprinter XP-365B، XP-360B، XP-420B... */
export function isLabelReceiptPrinterName(name: string): boolean {
  return /xp-?\d{3}b\b|xp-?dt\d{3}b/.test(name.toLowerCase());
}

/** شيل الأسطر البيضا من فوق وتحت (الإيصال بيبلش وبيخلص بالحبر). */
export function trimBitmap(b: LabelBitmap): LabelBitmap {
  const blank = (y: number) => {
    for (let i = y * b.widthBytes, e = i + b.widthBytes; i < e; i++) if (b.bits[i]) return false;
    return true;
  };
  let top = 0;
  let bottom = b.height;
  while (top < bottom && blank(top)) top++;
  while (bottom > top && blank(bottom - 1)) bottom--;
  if (bottom <= top) return { widthBytes: b.widthBytes, height: 1, bits: new Uint8Array(b.widthBytes) };
  return { widthBytes: b.widthBytes, height: bottom - top, bits: b.bits.slice(top * b.widthBytes, bottom * b.widthBytes) };
}

/** اسم طابعة كاشير معروفة (بتفهم ESC/POS)، فالوضع التلقائي بيبعتلها الإيصال مباشرة. */
export function isReceiptPrinterName(name: string): boolean {
  const n = name.toLowerCase();
  if (/label|ملصق|barcode|zebra|tsc|godex|zd\d/.test(n)) return false;
  // Xprinter «B» (XP-365B، XP-360B، XP-420B...) طابعات باركود بتشتغل بوضع ملصقات (TSPL) وبتتجاهل أوامر الإيصال
  if (/xp-?\d{3}b\b|xp-?dt\d{3}b/.test(n)) return false;
  return /xprinter|xp-?\d|pos[- ]?(80|58)|80\s?mm|58\s?mm|thermal|receipt|حراري|كاشير|tm-?[tm]\d|epson tm|rongta|rp\d{2,3}|gprinter|sewoo|bixolon|srp-|hprt|zjiang|zj-?\d|sunmi|star tsp|tsp\d{3}|citizen ct|ct-s\d|wazn-80|wazn-58|printer-80|printer80|black copper|bc-?\d{2}/.test(n);
}
