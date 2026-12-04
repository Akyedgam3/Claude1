// لغة الواجهة: عربي (الأصل) أو تركي. الاختيار محفوظ بالجهاز، وأول مرة بيجي من لغة ملف التنصيب.
import { makeTranslator, type Dict, type Translator } from './translate';
import { startDomTranslation } from './dom';

export type Lang = 'ar' | 'tr';
export const LANGS: { id: Lang; label: string }[] = [
  { id: 'ar', label: 'العربية' },
  { id: 'tr', label: 'Türkçe' },
];
const KEY = 'wazn.lang';

let current: Lang = 'ar';
let translator: Translator | null = null;

export function getLang(): Lang {
  return current;
}

function stored(): Lang | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'tr' || v === 'ar' ? v : null;
  } catch {
    return null;
  }
}

/** هل المستخدم اختار لغة قبل (منعرض الاختيار بشاشة البداية إذا لا). */
export function langChosen(): boolean {
  return stored() !== null;
}

export function setLang(lang: Lang): void {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* ignore */
  }
  if (lang !== current) void apply(lang);
}

let stop: (() => void) | null = null;
const listeners = new Set<() => void>();
/** للمكوّنات اللي بدها تتحدّث لما تتغيّر اللغة (زر اللغة نفسه). */
export function onLangChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function apply(lang: Lang): Promise<void> {
  current = lang;
  const html = document.documentElement;
  html.lang = lang;
  html.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.body?.classList.toggle('ltr-ui', lang !== 'ar');
  stop?.();
  stop = null;
  translator = null;
  if (lang !== 'ar') {
    translator = makeTranslator(await loadDict(lang));
    if (current === lang) stop = startDomTranslation(translator);
  }
  listeners.forEach((fn) => fn());
}

/** القاموس التركي: ملفات tr/*.json (كل قسم لحالو). */
async function loadDict(lang: Lang): Promise<Dict> {
  if (lang !== 'tr') return {};
  const mods = import.meta.glob<{ default: Dict }>('./tr/*.json');
  const parts = await Promise.all(Object.values(mods).map((m) => m()));
  return Object.assign({}, ...parts.map((p) => p.default));
}

/** نص من الكود (toast، confirm...) باللغة الحالية. */
export function tr(s: string): string {
  return translator?.text(s) ?? s;
}

/** قبل عرض الواجهة: بيحدد اللغة والاتجاه وبيشغّل الترجمة. */
export async function initI18n(installLang?: string | null): Promise<void> {
  const lang = stored() ?? (installLang === 'tr' ? 'tr' : 'ar');
  if (lang !== 'ar') await apply(lang);
}
