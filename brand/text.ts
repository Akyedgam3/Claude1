// تبديل اسم البرنامج ولونو بنص الملفات وقت بناء «دكان». وزن ما بيمرق من هون أبداً.
import type { Brand } from '../src/brand';

/**
 * «وزن» يعني اسم البرنامج إلا بهالسياقات (وزن البضاعة). «الوزن» و«بالوزن» و«وزنها» و«الوزنات» و«ميزان» ما بيتغيّروا
 * لأنهن مش الكلمة لحالها. إذا كتبت جملة جديدة فيها «وزن» بمعنى الثقل، ضيف سياقها هون (tests/brand.test.ts بيعدّهن).
 */
const WEIGHT_AFTER = /^ (?:القفص|الفارغ|الطير|الأقفاص|كل دفعة|من الميزان|مفهوم|غير صالح)/;
const WEIGHT_BEFORE = /(?:بدون |موازين |«[^»]*» مش )$/;
const NAME = /(?<!\p{Script=Arabic})([وبلف]?)وزن(?!\p{Script=Arabic})/gu;

export function isWeight(text: string, at: number, length: number): boolean {
  return WEIGHT_AFTER.test(text.slice(at + length, at + length + 24)) || WEIGHT_BEFORE.test(text.slice(Math.max(0, at - 40), at));
}

export function brandText(text: string, to: Brand): string {
  const host = to.site.replace('https://', '');
  return (
    text
      .replace(NAME, (m: string, prefix: string, at: number) => (isWeight(text, at, m.length) ? m : prefix + to.name))
      .replace(/akyedgam3\.github\.io\/mizan-updates/g, host)
      .replace(/\bwaznsy\.com\b/g, host)
      .replace(/https:\/\/wazn-panel\.wazn\.workers\.dev/g, to.panel)
      .replace(/https:\/\/wazn-cloud\.wazn\.workers\.dev/g, to.cloudService)
      // الاسم اللاتيني كلمة لحالها (مش WaznPrint و restoreWazn: أسماء داخلية)
      .replace(/\bWazn(?=\b|2026)/g, to.nameEn)
      // لاحقة ملف النسخة: «.wazn»
      .replace(/(?<=^|[\s("'`}«])\.wazn(?![\w.-])/g, `.${to.backupExt}`)
      .replace(/(?<=\})\.wazn(?=[`'"])/g, `.${to.backupExt}`)
      // مفاتيح localStorage: 'wazn.x' و 'mizan.x'
      .replace(/(['"`])(?:wazn|mizan)\.(?=[a-zA-Z])/g, `$1${to.id}.`)
      // ملفات مؤقتة وملف لغة التنصيب
      .replace(/(['"`\\])wazn-(?=lang\.txt|receipt-|raw-|restore-|recover-)/g, `$1${to.id}-`)
  );
}

// ───────── الألوان ─────────

/** أخضر وزن (الهوية، القائمة، شاشة البداية). أخضر «تمام/ربح» درجتو أقل من 158 فبيضل أخضر. */
const FROM_HUE = 168;
const isBrandHue = (h: number, s: number) => h >= 157.9 && h <= 177 && s > 0.04;

function toHsl(r: number, g: number, b: number): [number, number, number] {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const d = max - min;
  const l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const h = max === x ? ((y - z) / d) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return [(h * 60 + 360) % 360, d / (1 - Math.abs(2 * l - 1)), l];
}

function toRgb(h: number, s: number, l: number): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}

function shift(r: number, g: number, b: number, hue: number): [number, number, number] | null {
  const [h, s, l] = toHsl(r, g, b);
  if (!isBrandHue(h, s)) return null;
  // الأزرق والبنفسجي بيبيّنوا أغمق من الأخضر بنفس الدرجة، فمنفتّح الوسط (الأزرار) شوي ومنخلّي الخلفيات الغامقة
  const light = l > 0.18 && l < 0.45 ? Math.min(0.45, l * 1.3) : l;
  return toRgb((hue + (h - FROM_HUE) + 360) % 360, s, light);
}

const hex2 = (n: number) => n.toString(16).padStart(2, '0');

/** كل لون من أخضر الهوية ← نفس الإشباع تقريباً والغمق باللون الجديد. */
export function brandColors(text: string, hue: number): string {
  return text
    .replace(/#([0-9a-f]{6})([0-9a-f]{2})?(?![0-9a-z_-])/gi, (m, c: string, alpha: string | undefined) => {
      const n = parseInt(c, 16);
      const out = shift(n >> 16, (n >> 8) & 255, n & 255, hue);
      return out ? `#${out.map(hex2).join('')}${alpha ?? ''}` : m;
    })
    .replace(/(rgba?\()\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g, (m, fn: string, r: string, g: string, b: string) => {
      const out = shift(+r, +g, +b, hue);
      return out ? `${fn}${out.join(', ')}` : m;
    });
}
