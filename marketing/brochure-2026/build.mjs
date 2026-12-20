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

// المطوي (A4 عرضي، وجهين)
const b2 = await chromium.launch({ executablePath: process.env.PW_EXE ?? '/opt/pw-browsers/chromium' });
const q = await b2.newPage({ viewport: { width: 1123, height: 794 }, deviceScaleFactor: 2.5 });
q.on('requestfailed', (r) => console.log('FAIL', r.url()));
await q.goto('file://' + dir + '/trifold.html');
await q.evaluate(() => document.fonts.ready);
await q.waitForTimeout(400);
const folds = { 'Wazn-Trifold': ['reg-out', 'reg-in'], 'Wazn-Trifold-Remote': ['rem-out', 'rem-in'] };
for (const [name, ids] of Object.entries(folds)) {
  for (const id of ids) await q.locator('#' + id).screenshot({ path: `${dir}/out/${name}-${id.endsWith('out') ? 'outside' : 'inside'}.png` });
  await q.evaluate((keep) => document.querySelectorAll('.sheet').forEach((s) => (s.style.display = keep.includes(s.id) ? '' : 'none')), ids);
  await q.pdf({ path: `${dir}/out/${name}.pdf`, width: '297mm', height: '210mm', printBackground: true, preferCSSPageSize: true });
  await q.evaluate(() => document.querySelectorAll('.sheet').forEach((s) => (s.style.display = '')));
}
await b2.close();
console.log('trifold ok');
