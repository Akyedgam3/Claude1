// نسخة الويب (الآيفون): بعد كل نسخة جديدة ملفات الموقع بتتغيّر، فصفحة مفتوحة من قبل (أو محفوظة بسفاري)
// بتفشل لما تحمّل جزء («Importing a module script failed»). الحل: نعيد تحميل الصفحة مرة وحدة.
const KEY = 'wazn.chunkReload';
const CHUNK_ERR = /Importing a module script failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Unable to preload|module script/i;

export function isChunkError(e: unknown): boolean {
  return CHUNK_ERR.test(String((e as Error)?.message ?? e));
}

/** إذا الخطأ من ملف قديم: إعادة تحميل (مرة بالدقيقة) وبيرجع true. */
export function reloadForChunk(e: unknown): boolean {
  if (!isChunkError(e)) return false;
  let last = 0;
  try {
    last = Number(sessionStorage.getItem(KEY) ?? 0);
  } catch {
    /* */
  }
  if (Date.now() - last < 60_000) return false;
  try {
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* */
  }
  location.reload();
  return true;
}

/** تحميل جزء: إذا فشل لأنو الملف من نسخة قديمة بتنعاد الصفحة، وإلا رسالة مفهومة. */
export async function loadChunk<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (e) {
    if (reloadForChunk(e)) return new Promise<T>(() => {});
    if (isChunkError(e)) throw new Error('نزلت نسخة جديدة من وزن. سكّر الصفحة وافتحها من جديد (أو اسحبها لتحت لتتحدّث).');
    throw e;
  }
}

/** أي خطأ تحميل ما انمسك (vite:preloadError أو وعد مرفوض) ← إعادة تحميل. */
export function watchChunkErrors(): void {
  window.addEventListener('vite:preloadError', (ev) => {
    if (reloadForChunk((ev as Event & { payload?: unknown }).payload ?? 'Unable to preload')) ev.preventDefault();
  });
  window.addEventListener('unhandledrejection', (ev) => {
    reloadForChunk(ev.reason);
  });
}
