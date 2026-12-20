// بروشورين وجه وقفا (البرنامج + الاتصال عن بعد): node marketing/brochure-2026/build.mjs ← out/
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const dir = path.dirname(fileURLToPath(import.meta.url));
const b = await chromium.launch({ executablePath: process.env.PW_EXE ?? '/opt/pw-browsers/chromium' });
const p = await b.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2.5 });
p.on('requestfailed', (r) => console.log('FAIL', r.url()));
await p.goto('file://' + dir + '/src.html');
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(400);
const sets = { 'Wazn-Brochure': ['regular-front', 'regular-back'], 'Wazn-Brochure-Remote': ['remote-front', 'remote-back'] };
for (const [name, ids] of Object.entries(sets)) {
  for (const id of ids) await p.locator('#' + id).screenshot({ path: `${dir}/out/${name}-${id.endsWith('front') ? 'front' : 'back'}.png` });
  await p.evaluate((keep) => document.querySelectorAll('.page').forEach((s) => (s.style.display = keep.includes(s.id) ? '' : 'none')), ids);
  await p.pdf({ path: `${dir}/out/${name}.pdf`, format: 'A4', printBackground: true, preferCSSPageSize: true });
  await p.evaluate(() => document.querySelectorAll('.page').forEach((s) => (s.style.display = '')));
}
await b.close();
console.log('ok');
