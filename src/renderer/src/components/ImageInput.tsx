import { useRef, useState } from 'react';
import { Icon } from './icons';

// الحد الأقصى لطول الـdata URL (الدفتر بيرفض أكبر من 200 ألف): منخليه أصغر حتى ما يكبر حجم البيانات والمزامنة
const MAX_LEN = 90_000;

/**
 * بيقرا صورة من ملف وبيصغّرها (canvas) لـ JPEG صغير (data URL).
 * بيرجّع أصغر نسخة تحت الحد؛ إذا ما قدر بيرمي خطأ.
 */
export async function resizeImageFile(file: File, maxDim = 480): Promise<string> {
  // منقرا الملف كـ data URL (مش blob:) حتى يشتغل مع سياسة الأمان بالكمبيوتر والجوال سوا
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ما قدرت أقرا الصورة'));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('ما قدرت أقرا الصورة'));
    el.src = src;
  });
  // نحاول بأبعاد وجودة متناقصة لحتى تصير الصورة تحت الحد
  for (const dim of [maxDim, 360, 280, 200]) {
    const scale = Math.min(1, dim / Math.max(img.naturalWidth || dim, img.naturalHeight || dim));
    const w = Math.max(1, Math.round((img.naturalWidth || dim) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || dim) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('المتصفح ما بيدعم معالجة الصور');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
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
        accept="image/*"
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
