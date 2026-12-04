// يجمع كل النصوص العربية من الواجهة والـcore (نصوص JSX، سلاسل، قوالب) لملف الترجمة.
// node scripts/i18n-extract.mjs > out.json
import ts from 'typescript';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const AR = /[؀-ۿ]/;
const roots = process.argv.slice(2).length ? process.argv.slice(2) : ['src/renderer/src', 'src/core', 'src/app', 'src/cloud', 'src/license'];
const files = [];
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|mts)$/.test(f) && !/\.d\.ts$/.test(f)) files.push(p);
  }
};
roots.forEach(walk);
const out = new Map();
const add = (s, file) => {
  s = s.replace(/\s+/g, ' ').trim();
  if (!s || !AR.test(s)) return;
  if (!out.has(s)) out.set(s, new Set());
  out.get(s).add(file.replace(/^src\//, ''));
};
for (const file of files) {
  const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (n) => {
    if (ts.isJsxText(n)) add(n.text, file);
    else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      if (!ts.isImportDeclaration(n.parent) && !(n.parent && 'name' in n.parent && n.parent.name === n)) add(n.text, file);
    } else if (ts.isTemplateExpression(n)) {
      let s = n.head.text;
      n.templateSpans.forEach((sp, i) => (s += `{${i}}` + sp.literal.text));
      add(s, file);
    }
    ts.forEachChild(n, visit);
  };
  visit(src);
}
const list = [...out.entries()].map(([s, f]) => ({ s, f: [...f] }));
process.stdout.write(JSON.stringify(list, null, 1));
