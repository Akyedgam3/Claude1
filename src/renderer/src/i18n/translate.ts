// مترجم نصوص الواجهة: النص العربي ← نص اللغة التانية من قاموس.
// القاموس مفاتيحه النص العربي متل ما هو بالكود (مسافات موحّدة)، والقوالب فيها {0} {1}... مكان القيم.
// بيترجم: تطابق كامل، أو مع علامات بالأطراف (: ؟ ! « »...)، أو قالب (والقيم اللي جواه بتترجم كمان إذا بالقاموس).

export type Dict = Record<string, string>;

const AR = /[؀-ۿ]/;
const SEPS = [' · ', ' — ', ' | '];
const EDGE = /^([\s:؛،.؟?!«»()\-–—•·*+✓×→←…"']*)([\s\S]*?)([\s:؛،.؟?!«»()\-–—•·*+✓×→←…"']*)$/;
const PUNCT_TR: Record<string, string> = { '؟': '?', '،': ',', '؛': ';' };
const fixPunct = (s: string) => s.replace(/[؟،؛]/g, (c) => PUNCT_TR[c]!);
const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface Pattern {
  re: RegExp;
  out: string;
  slots: number[];
  /** طول النص الثابت: الأدق أول */
  weight: number;
  /** القالب نفسه فيه فاصل (« · »...) */
  sep: boolean;
}

export interface Translator {
  /** الترجمة، أو null إذا ما في عربي أو ما لقينا. */
  text(s: string): string | null;
  size: number;
}

export function makeTranslator(dict: Dict): Translator {
  const exact = new Map<string, string>();
  const byHead = new Map<string, Pattern[]>();
  const noHead: Pattern[] = [];
  for (const [k0, v] of Object.entries(dict)) {
    if (!v) continue;
    const k = norm(k0);
    if (!/\{\d+\}/.test(k)) {
      exact.set(k, v);
      continue;
    }
    const slots: number[] = [];
    const parts = k.split(/\{(\d+)\}/);
    let src = '^';
    parts.forEach((p, i) => {
      if (i % 2) {
        slots.push(Number(p));
        src += '([\\s\\S]+?)';
      } else src += escape(p).replace(/ /g, '\\s+');
    });
    // قالب ما فيه عربي غير القيم ({0} {1}) بيلقط أي نص، فما منستعمله
    if (!AR.test(k.replace(/\{\d+\}/g, ''))) continue;
    const pat: Pattern = { re: new RegExp(src + '$'), out: v, slots, weight: k.replace(/\{\d+\}/g, '').length, sep: SEPS.some((x) => k.includes(x)) };
    const head = parts[0]!.trim().split(' ')[0];
    if (head) (byHead.get(head) ?? byHead.set(head, []).get(head)!).push(pat);
    else noHead.push(pat);
  }
  for (const list of [...byHead.values(), noHead]) list.sort((a, b) => b.weight - a.weight);
  const cache = new Map<string, string | null>();

  const core = (s: string, depth: number, sepOnly = false): string | null => {
    const hit = exact.get(s);
    if (hit !== undefined) return hit;
    const head = s.split(' ')[0]!;
    for (const list of [byHead.get(head), noHead]) {
      if (!list) continue;
      for (const p of list) {
        if (sepOnly && !p.sep) continue;
        const m = p.re.exec(s);
        if (!m) continue;
        const vals: string[] = [];
        p.slots.forEach((slot, i) => (vals[slot] = m[i + 1]!));
        return p.out.replace(/\{(\d+)\}/g, (_, n) => {
          const v = vals[Number(n)] ?? '';
          return depth < 3 && AR.test(v) ? (one(v, depth + 1) ?? v) : v;
        });
      }
    }
    return null;
  };

  const one = (raw: string, depth = 0): string | null => {
    if (!AR.test(raw)) return null;
    const s = norm(raw);
    if (depth === 0 && cache.has(s)) return cache.get(s)!;
    // «عنوان · عنوان»: كل قطعة لحالها (إلا إذا في قالب كامل فيه الفاصل نفسه)
    const sep = depth === 0 ? SEPS.find((x) => s.includes(x)) : undefined;
    let r: string | null = sep ? core(s, depth, true) : null;
    if (r === null && sep) {
      let any = false;
      const out = s.split(sep).map((p) => {
        const t = one(p, depth + 1);
        if (t !== null) any = true;
        return t ?? p;
      });
      if (any) r = out.join(sep);
    }
    if (r === null) r = core(s, depth);
    if (r === null) {
      const m = EDGE.exec(s)!;
      if (m[2] && (m[1] || m[3])) {
        const mid = core(m[2], depth);
        if (mid !== null) r = fixPunct(m[1]!) + mid + fixPunct(m[3]!);
      }
    }
    // رقم أو رمز جنب كلمة («38 قطعة»، «ليرة تركية ₺»): منترجم الجزء العربي
    if (r === null && depth < 2) {
      const m = /^([^؀-ۿ]*?)([؀-ۿ](?:[\s\S]*[؀-ۿ])?)([^؀-ۿ]*)$/.exec(s);
      if (m && (m[1] || m[3])) {
        const t = one(m[2]!, depth + 1);
        if (t !== null) r = m[1] + t + m[3];
      }
    }
    if (depth === 0) cache.set(s, r);
    return r;
  };

  return {
    text: (s) => {
      if (!AR.test(s)) return null;
      // أسطر متعددة: كل سطر لحالو
      if (s.includes('\n')) {
        const lines = s.split('\n');
        let any = false;
        const out = lines.map((l) => {
          const t = one(l);
          if (t !== null) any = true;
          return t === null ? l : l.match(/^\s*/)![0] + t;
        });
        if (any) return out.join('\n');
      }
      const t = one(s);
      if (t === null) return null;
      const lead = s.match(/^\s*/)![0];
      const trail = s.match(/\s*$/)![0];
      return lead + t + trail;
    },
    size: exact.size,
  };
}
