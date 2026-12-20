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
