// نسخة ويندوز 7/8 (كروم 108 ما بيعرف color-mix): كل color-mix بيصير لون واحد
// باللون الأقرب (اللي نسبتو أكبر). بس ببناء WAZN_LEGACY=1.

/** بيلاقي آخر قوس مسكّر للقوس اللي بيبلش عند start (بعد «color-mix(») */
function close(s, start) {
  let d = 1;
  for (let i = start; i < s.length; i++) {
    if (s[i] === '(') d++;
    else if (s[i] === ')' && --d === 0) return i;
  }
  return -1;
}

/** بيقسم على الفواصل اللي برّا الأقواس */
function split(s) {
  const out = [];
  let d = 0;
  let last = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') d++;
    else if (s[i] === ')') d--;
    else if (s[i] === ',' && d === 0) {
      out.push(s.slice(last, i));
      last = i + 1;
    }
  }
  out.push(s.slice(last));
  return out.map((x) => x.trim());
}

/** color-mix(in srgb, A p%, B q%) ← A أو B */
export function flattenColorMix(value) {
  let s = value;
  for (let guard = 0; guard < 100000; guard++) {
    const at = s.indexOf('color-mix(');
    if (at < 0) return s;
    const end = close(s, at + 'color-mix('.length);
    if (end < 0) return s;
    const parts = split(s.slice(at + 'color-mix('.length, end));
    const col = (p) => {
      const m = /^(.*?)(?:\s+(\d+(?:\.\d+)?)%)?$/s.exec(p);
      return { c: m[1].trim(), p: m[2] === undefined ? null : Number(m[2]) };
    };
    const a = col(parts[1] ?? 'transparent');
    const b = col(parts[2] ?? 'transparent');
    const pa = a.p ?? (b.p === null ? 50 : 100 - b.p);
    s = s.slice(0, at) + (pa >= 50 ? a.c : b.c) + s.slice(end + 1);
  }
  return s;
}

/** هالملف بس لبناء ويندوز 7/8، فمنبدّل كل color-mix (حتى بالمتغيّرات --x اللي ما إلها بديل) */
export function legacyCss(css) {
  const flat = css.includes('color-mix(') ? flattenColorMix(css) : css;
  // كروم 108 بيقسم الشروط الطويلة (columns: 2) على صفحات زيادة بالطباعة: عمود واحد
  return flat.includes('doc-terms') ? `${flat}\n.invoice-doc .doc-terms.long{columns:auto!important}\n` : flat;
}

export function legacyCssPlugin() {
  return {
    name: 'wazn-legacy-css',
    generateBundle(_o, bundle) {
      for (const f of Object.values(bundle)) if (f.type === 'asset' && f.fileName.endsWith('.css')) f.source = legacyCss(String(f.source));
    },
  };
}
