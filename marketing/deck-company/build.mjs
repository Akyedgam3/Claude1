// node marketing/deck-company/build.mjs  ← out/Wazn-Presentation.pdf + صور الشرايح
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');
const dir = path.dirname(new URL(import.meta.url).pathname);
const icons = {};
for (const m of fs.readFileSync('/workspace/mizan-updates/assets/img/icons.svg', 'utf8').matchAll(/<symbol id="([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/symbol>/g)) icons[m[1]] = m[2];
const html = fs.readFileSync(`${dir}/src.html`, 'utf8').replace(/\{\{icon:([a-z0-9-]+)\}\}/g, (_, n) => {
  if (!icons[n]) throw new Error('icon ' + n);
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[n]}</svg>`;
});
fs.writeFileSync(`${dir}/index.html`, html);
fs.mkdirSync(`${dir}/out`, { recursive: true });
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await p.goto('file://' + dir + '/index.html');
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(500);
const n = await p.locator('section.s').count();
for (let i = 0; i < n; i++) await p.locator('section.s').nth(i).screenshot({ path: `${dir}/out/slide-${String(i + 1).padStart(2, '0')}.png` });
await p.pdf({ path: `${dir}/out/Wazn-Presentation.pdf`, width: '1920px', height: '1080px', printBackground: true, preferCSSPageSize: true });
await b.close();
console.log('ok', n);
