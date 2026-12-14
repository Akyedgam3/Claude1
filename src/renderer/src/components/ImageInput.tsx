import { useRef, useState } from 'react';
import { Icon } from './icons';

// الحد الأقصى لطول الـdata URL (الدفتر بيرفض أكبر من 200 ألف): منخليه أصغر حتى ما يكبر حجم البيانات والمزامنة
const MAX_LEN = 90_000;

type Drawable = { el: CanvasImageSource; w: number; h: number };

function readDataUrl(file: Blob): Promise<string> {
  // منقرا الملف كـ data URL (مش blob:) حتى يشتغل مع سياسة الأمان بالكمبيوتر والجوال سوا
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ما قدرت أقرا الصورة'));
    reader.readAsDataURL(file);
  });
}

async function viaImg(file: Blob): Promise<Drawable> {
  const src = await readDataUrl(file);
  const el = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ما قدرت أقرا الصورة'));
    img.src = src;
  });
  return { el, w: el.naturalWidth, h: el.naturalHeight };
}

async function viaBitmap(file: Blob): Promise<Drawable> {
  const bmp = await createImageBitmap(file);
  return { el: bmp, w: bmp.width, h: bmp.height };
}

/** صور الآيفون (HEIC/HEIF): المتصفح ما بيقراها، فمنفكّها بـ libheif (wasm، بدون eval حتى تمشي مع سياسة الأمان) */
async function viaHeic(file: Blob): Promise<Drawable> {
  const { default: factory } = await import('libheif-js/libheif-wasm/libheif-bundle.mjs');
  const libheif = await factory();
  const images = new libheif.HeifDecoder().decode(new Uint8Array(await file.arrayBuffer()));
  const image = images[0];
  if (!image) throw new Error('ما قدرت أقرا الصورة');
  const w = image.get_width();
  const h = image.get_height();
  const out = new ImageData(w, h);
  await new Promise<void>((resolve, reject) => image.display({ data: out.data, width: w, height: h }, (r: unknown) => (r ? resolve() : reject(new Error('ما قدرت أقرا الصورة')))));
  for (const im of images) im.free?.();
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('المتصفح ما بيدعم معالجة الصور');
  ctx.putImageData(out, 0, 0);
  return { el: canvas, w, h };
}

/** TIFF (سكانر): منفكّها بـ UTIF */
async function viaTiff(file: Blob): Promise<Drawable> {
  const mod = await import('utif2');
  const UTIF = (mod.default ?? mod) as typeof mod.default;
  const buf = await file.arrayBuffer();
  const ifds = UTIF.decode(buf);
  const page = ifds[0];
  if (!page) throw new Error('ما قدرت أقرا الصورة');
  UTIF.decodeImage(buf, page);
  const rgba = UTIF.toRGBA8(page);
  const canvas = document.createElement('canvas');
  canvas.width = page.width;
  canvas.height = page.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('المتصفح ما بيدعم معالجة الصور');
  ctx.putImageData(new ImageData(Uint8ClampedArray.from(rgba), page.width, page.height), 0, 0);
  return { el: canvas, w: page.width, h: page.height };
}

/** بيجرّب كل الطرق لحتى وحدة تنجح: أي صورة بتنقبل (JPEG، PNG، WebP، AVIF، BMP، GIF، SVG، HEIC، TIFF...) */
async function decodeAny(file: File): Promise<Drawable> {
  const name = file.name.toLowerCase();
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const brand = String.fromCharCode(...head.slice(4, 12));
  const isHeic = /\.(heic|heif)$/.test(name) || /heic|heif/.test(file.type) || /^ftyp(hei|hev|mif1|msf1|heix)/.test(brand);
  const isTiff = /\.tiff?$/.test(name) || file.type === 'image/tiff' || (head[0] === 0x49 && head[1] === 0x49 && head[2] === 42) || (head[0] === 0x4d && head[1] === 0x4d && head[3] === 42);
  const tries = [...(isHeic ? [viaHeic] : []), ...(isTiff ? [viaTiff] : []), viaImg, viaBitmap, ...(isHeic ? [] : [viaHeic]), ...(isTiff ? [] : [viaTiff])];
  for (const t of tries) {
    try {
      const d = await t(file);
      if (d.w > 0 && d.h > 0) return d;
    } catch {
      /* الطريقة اللي بعدها */
    }
  }
  throw new Error('ما قدرت أقرا الصورة: جرّب تبعتها لحالك عالواتساب وتحفظها من هناك، أو خود لقطة شاشة إلها');
}

/**
 * بيقرا صورة من ملف وبيصغّرها (canvas) لـ JPEG صغير (data URL).
 * بيرجّع أصغر نسخة تحت الحد؛ إذا ما قدر بيرمي خطأ.
 */
export async function resizeImageFile(file: File, maxDim = 480): Promise<string> {
  const { el, w: nw, h: nh } = await decodeAny(file);
  // نحاول بأبعاد وجودة متناقصة لحتى تصير الصورة تحت الحد
  for (const dim of [maxDim, 360, 280, 200]) {
    const scale = Math.min(1, dim / Math.max(nw, nh));
    const w = Math.max(1, Math.round(nw * scale));
    const h = Math.max(1, Math.round(nh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('المتصفح ما بيدعم معالجة الصور');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(el, 0, 0, w, h);
    for (const q of [0.72, 0.6, 0.5, 0.4]) {
      const data = canvas.toDataURL('image/jpeg', q);
      if (data.length <= MAX_LEN) return data;
    }
  }
  throw new Error('الصورة كبيرة كتير، جرّب صورة أوضوح أو أصغر');
}

/** خانة اختيار صورة للمادة: معاينة + «صورة» (من المعرض أو الكاميرا) + شيل. */
export function ImageInput({ value, onChange, onError }: { value?: string; onChange: (v: string | undefined) => void; onError?: (msg: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="image-input">
      {value ? (
        <img src={value} alt="" className="image-input-preview" onClick={() => ref.current?.click()} title="بدّل الصورة" />
      ) : (
        <button type="button" className="image-input-drop" onClick={() => ref.current?.click()} disabled={busy}>
          <Icon name="camera" size={22} />
          <span>{busy ? 'عم تنحمّل...' : 'صورة'}</span>
        </button>
      )}
      <input
        ref={ref}
        type="file"
        accept="image/*,.heic,.heif,.tif,.tiff,.webp,.avif,.bmp,.jfif"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setBusy(true);
          try {
            onChange(await resizeImageFile(file));
          } catch (err) {
            onError?.((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
      {value && (
        <button type="button" className="image-input-remove" onClick={() => onChange(undefined)} title="شيل الصورة">
          <Icon name="close" size={14} /> شيل الصورة
        </button>
      )}
    </div>
  );
}
