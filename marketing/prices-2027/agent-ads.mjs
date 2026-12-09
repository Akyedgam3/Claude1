// بوستر لكل وكيل: node marketing/prices-2027/agent-ads.mjs  (بياخد agents-list.json، أو --name "اسم" --city "مدينة" --phone "+963...")
// الخرج: out/agents/<الاسم>.png (1080×1350)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (k) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : undefined; };
const list = arg('name') ? [{ name: arg('name'), city: arg('city') || '', phone: arg('phone') || '' }] : JSON.parse(fs.readFileSync(path.join(here, 'agents-list.json'), 'utf8'));
const out = path.join(here, 'out', 'agents');
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.PW_EXE, args: ['--no-sandbox', '--allow-file-access-from-files'] });
for (const a of list) {
  const p = await b.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 2 });
  const h = new URLSearchParams({ name: a.name, city: a.city || '', phone: a.phone || '', kind: a.kind || '' }).toString();
  await p.goto(`file://${path.join(here, 'agent-ad.html')}#${h}`);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  const over = await p.evaluate(() => document.querySelector('.foot').getBoundingClientRect().bottom > 1350 || document.querySelector('.nm').scrollWidth > document.querySelector('.hero').clientWidth);
  if (over) console.log('WARNING: يطلع برّا:', a.name);
  await p.screenshot({ path: path.join(out, `${a.name.replace(/[\\/:*?"<>|]/g, '')}.png`), clip: { x: 0, y: 0, width: 1080, height: 1350 } });
  await p.close();
}
await b.close();
console.log('تمام:', list.length, '→', out);
