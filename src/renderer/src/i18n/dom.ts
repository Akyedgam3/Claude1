// بيترجم الواجهة وهي معروضة: كل نص أو خاصية (placeholder, title...) بينضاف أو بيتغيّر بالصفحة.
// React بيضل يكتب النص العربي، ونحنا منبدّله فوراً؛ النص الأصلي محفوظ فإذا React غيّره منرجع نترجم الجديد.
import type { Translator } from './translate';

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'data-label', 'label'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE']);
const AR = /[؀-ۿ]/;

const original = new WeakMap<Text, string>();
const written = new WeakMap<Text, string>();
const attrWritten = new WeakMap<Element, Map<string, string>>();
const attrOriginal = new WeakMap<Element, Map<string, string>>();

function skipped(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (SKIP.has(e.tagName) || e.hasAttribute('data-no-tr') || (e as HTMLElement).isContentEditable) return true;
  }
  return false;
}

/** النص الأصلي (العربي) لعقدة نص: إذا آخر شي فيها نحنا كتبناه بيرجع الأصل. */
function sourceOf(t: Text): string {
  const v = t.nodeValue ?? '';
  if (written.get(t) === v) return original.get(t) ?? v;
  original.set(t, v);
  return v;
}

function write(t: Text, v: string): void {
  written.set(t, v);
  if (t.nodeValue !== v) t.nodeValue = v;
}

function element(el: Element, tr: Translator): void {
  if (skipped(el)) return;
  // عقد النص المتتالية (React بيقسم «عندك {n} مادة» لكذا عقدة، وأحياناً جنبها أيقونة): كل مجموعة منترجمها جملة وحدة
  const runs: Text[][] = [];
  let run: Text[] = [];
  for (const n of el.childNodes) {
    if (n.nodeType === 3) run.push(n as Text);
    else if (n.nodeType === 1) {
      if (run.length) runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  for (const texts of runs) {
    const src = texts.map(sourceOf);
    let done = false;
    if (texts.length > 1) {
      const joined = src.join('');
      const t = AR.test(joined) ? tr.text(joined) : null;
      if (t !== null) {
        texts.forEach((n, i) => write(n, i === 0 ? t : ''));
        done = true;
      }
    }
    if (!done)
      texts.forEach((n, i) => {
        const s = src[i]!;
        const t = AR.test(s) ? tr.text(s) : null;
        write(n, t ?? s);
      });
  }
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v || !AR.test(v)) continue;
    const mine = attrWritten.get(el);
    if (mine?.get(a) === v) continue;
    const t = tr.text(v);
    if (t === null) continue;
    (mine ?? attrWritten.set(el, new Map()).get(el)!).set(a, t);
    (attrOriginal.get(el) ?? attrOriginal.set(el, new Map()).get(el)!).set(a, v);
    el.setAttribute(a, t);
  }
  if (el instanceof HTMLInputElement && (el.type === 'button' || el.type === 'submit') && AR.test(el.value)) {
    const t = tr.text(el.value);
    if (t !== null) el.value = t;
  }
}

function subtree(root: Element, tr: Translator): void {
  element(root, tr);
  const all = root.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) element(all[i]!, tr);
}

export function startDomTranslation(tr: Translator, root: Element = document.documentElement): () => void {
  let pending = new Set<Element>();
  let scheduled = false;
  const flush = () => {
    scheduled = false;
    const list = pending;
    pending = new Set();
    for (const el of list) if (el.isConnected) subtree(el, tr);
    const title = document.title;
    if (AR.test(title)) {
      const t = tr.text(title);
      if (t !== null) document.title = t;
    }
  };
  const queue = (el: Element | null) => {
    if (!el) return;
    pending.add(el);
    if (!scheduled) {
      scheduled = true;
      // قبل الرسم: ما بيبيّن العربي ولا لحظة
      queueMicrotask(flush);
    }
  };
  const obs = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') queue(r.target.parentElement);
      else if (r.type === 'attributes') queue(r.target as Element);
      else {
        // عقدة نص جديدة: منعيد العنصر كله (ممكن صارت جملة مقسومة)
        queue(r.target as Element);
        for (const n of r.addedNodes) if (n.nodeType === 1) queue(n as Element);
      }
    }
  });
  obs.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS, 'value'] });
  subtree(root as Element, tr);
  return () => {
    obs.disconnect();
    restore(root);
  };
}

/** رجوع للعربي: كل نص وخاصية ترجمناهن بيرجعوا متل ما كتبهن React. */
function restore(root: Element): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    if (written.get(n) === n.nodeValue && original.has(n)) n.nodeValue = original.get(n)!;
    written.delete(n);
  }
  const all = root.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i]!;
    const orig = attrOriginal.get(el);
    const mine = attrWritten.get(el);
    if (!orig || !mine) continue;
    for (const [a, v] of orig) if (el.getAttribute(a) === mine.get(a)) el.setAttribute(a, v);
    attrWritten.delete(el);
  }
}
