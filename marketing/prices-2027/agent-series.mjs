// سلسلة 5 بوسترات إعلانية لكل وكيل/نقطة بيع (agent-series.html) بأسمائهن وأرقامهن من اللوحة (/api/contacts).
// node marketing/prices-2027/agent-series.mjs  ← out/agents-series/<الاسم>/1..5.png + <الاسم>.zip
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'out', 'agents-series');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const POINTS = /digital world/i; // نقاط البيع (اللوحة ما بتبعت النوع بـ /api/contacts)
const fixCity = (c) => c.replace(/^غزاز$/, 'عزاز').replace(/^ادلب/, 'إدلب').replace('منطقه', 'منطقة').replace(/\s*شرق دوار.*$/, '');
const fmtPhone = (p) => { const d = p.replace(/\D/g, ''); return p.startsWith('+') ? p : d.length === 10 ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : p; };
const r = await fetch('https://wazn-panel.wazn.workers.dev/api/contacts');
const agents = (await r.json()).agents.map((a) => ({ name: a.name.replace(/\s*\.$/, '').replace('التجاريه', 'التجارية'), city: fixCity(a.city), phone: fmtPhone(a.phone), kind: POINTS.test(a.name) ? 'point' : '' }));

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--allow-file-access-from-files'] });
for (const a of agents) {
  const safe = a.name.replace(/[\\/:*?"<>|]/g, '');
  const dir = path.join(out, safe);
  fs.mkdirSync(dir, { recursive: true });
  for (let v = 1; v <= 5; v++) {
    const p = await b.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 2 });
    await p.goto(`file://${path.join(here, 'agent-series.html')}#${new URLSearchParams({ v: String(v), name: a.name, city: a.city, phone: a.phone, kind: a.kind })}`);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(400);
    const over = await p.evaluate(() => { const ag = document.querySelector('.agent'); return ag.getBoundingClientRect().bottom > 1350 || ag.scrollWidth > ag.clientWidth + 2; });
    if (over) console.log('WARNING:', a.name, v);
    await p.screenshot({ path: path.join(dir, `${v}.png`), clip: { x: 0, y: 0, width: 1080, height: 1350 } });
    await p.close();
  }
  execFileSync('zip', ['-qj', path.join(out, `${safe}.zip`), ...[1, 2, 3, 4, 5].map((v) => path.join(dir, `${v}.png`))]);
  console.log(a.name, a.city, a.phone, a.kind);
}
await b.close();
