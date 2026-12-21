// قراءة الوزن من ميزان موصول عالكمبيوتر (RS-232 / USB سيريال): تحليل اللي بيبعتو الميزان
// (CAS «ST,GS,+  1.234kg»، وأغلب الموازين: رقم + وحدة، أو رقم بس) وتحويل الوزن لوحدة المادة.

export interface ScaleReading {
  /** الوزن بالكيلو */
  kg: number;
  /** ثابت (مش عم يتحرّك) */
  stable: boolean;
  /** السطر اللي انقرا منه */
  frame: string;
}

const UNIT_RE = /(kg|kgs|g|gr|lb|lbs|oz)\b/i;
const NUM_RE = /([-+])?\s*(\d+(?:[.,]\d+)?)/g;

const toKg = (n: number, unit: string): number => {
  const u = unit.toLowerCase();
  if (u === 'g' || u === 'gr') return n / 1000;
  if (u === 'lb' || u === 'lbs') return n * 0.45359237;
  if (u === 'oz') return n * 0.028349523125;
  return n;
};

/** سطر واحد: الرقم (جنب الوحدة إذا في وحدة) والثبات. */
function parseFrame(raw: string, fallbackUnit: 'kg' | 'g'): ScaleReading | null {
  const frame = raw.replace(/[\x00-\x1f\x7f]/g, ' ').trim();
  if (!/\d/.test(frame)) return null;
  if (/\b(OL|OVER|ERR|ERROR)\b/i.test(frame)) return null;
  const unitMatch = UNIT_RE.exec(frame.replace(/(\d)(kg|kgs|g|gr|lb|lbs|oz)\b/gi, '$1 $2'));
  const nums = [...frame.matchAll(NUM_RE)];
  if (!nums.length) return null;
  let pick = nums[nums.length - 1]!;
  if (unitMatch) {
    // الرقم اللي قبل الوحدة مباشرة
    const at = frame.search(new RegExp(`\\d\\s*${unitMatch[1]}\\b`, 'i'));
    const before = nums.filter((m) => (m.index ?? 0) <= at);
    if (before.length) pick = before[before.length - 1]!;
  }
  const n = Number(pick[2]!.replace(',', '.')) * (pick[1] === '-' ? -1 : 1);
  if (!Number.isFinite(n)) return null;
  const kg = Math.round(toKg(n, unitMatch?.[1] ?? fallbackUnit) * 100000) / 100000;
  // US = مش ثابت (CAS، A&D)، M/? = عم يتحرّك (بعض الموازين)
  const stable = !/\b(US|UNST|UNSTABLE|MOTION)\b|\?/i.test(frame) && !/^(M|S D)\b/.test(frame);
  return { kg, stable, frame };
}

/**
 * من كل اللي بعتو الميزان: آخر قراءة كاملة. الموازين اللي بتبعت بلا توقف بنقرا آخر سطر مكتمل
 * (الأخير ممكن يكون مقطوع)، والثابت بياخد الأولوية على اللي عم يتحرّك.
 */
export function parseScale(text: string, fallbackUnit: 'kg' | 'g' = 'kg'): ScaleReading | null {
  const parts = String(text ?? '').split(/[\r\n\x02\x03]+/);
  const complete = /[\r\n\x03]$/.test(text) ? parts.filter(Boolean) : parts.slice(0, -1).filter(Boolean);
  const frames = complete.length ? complete : parts.filter(Boolean);
  let loose: ScaleReading | null = null;
  for (let i = frames.length - 1; i >= 0; i--) {
    const r = parseFrame(frames[i]!, fallbackUnit);
    if (!r) continue;
    if (r.stable) return r;
    loose ??= r;
  }
  return loose;
}

/** كم غرام بالوحدة (كيلو، غرام، طن...)، أو null إذا الوحدة مش وزن. */
export function unitGrams(unit: string | undefined): number | null {
  const u = String(unit ?? '').trim().toLowerCase().replace(/\.$/, '');
  if (!u) return null;
  if (['كيلو', 'كيلوغرام', 'كيلو غرام', 'كيلوجرام', 'كغ', 'كغم', 'كلغ', 'kg', 'kgs', 'kilo', 'kilogram'].includes(u)) return 1000;
  if (['غرام', 'غ', 'غم', 'جرام', 'جم', 'g', 'gr', 'gram'].includes(u)) return 1;
  if (['طن', 'ton', 't'].includes(u)) return 1_000_000;
  if (['lb', 'lbs', 'pound'].includes(u)) return 453.59237;
  return null;
}

/** الكمية بوحدة السطر من وزن الميزان (مقرّبة لـ 3 خانات)، أو null إذا الوحدة مش وزن. */
export function qtyFromScale(kg: number, unit: string | undefined): number | null {
  const g = unitGrams(unit);
  if (!g || !(kg > 0)) return null;
  return Math.round(((kg * 1000) / g) * 1000) / 1000;
}
