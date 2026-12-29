// صور الترجمة (لكل سطر) والكروت (عنوان، ملخص، تمرين) بخط Cairo: npx tsx overlays.mts <epdir> <vo/epXX.lines.json> <cards.json>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
const [dir, linesF, cardsF, tagText] = process.argv.slice(2);
const lines = JSON.parse(fs.readFileSync(linesF, 'utf8')) as { i: number; text: string }[];
const cards = JSON.parse(fs.readFileSync(cardsF, 'utf8')) as Record<string, { kicker?: string; title: string; items?: string[]; big?: boolean }>;
fs.mkdirSync(`${dir}/ov`, { recursive: true });
const F = '/workspace/mizan-updates/assets/fonts';
const css = `
@font-face{font-family:C;src:url(file://${F}/cairo-arabic-700-normal.woff2)}@font-face{font-family:C;src:url(file://${F}/cairo-latin-700-normal.woff2)}
@font-face{font-family:C;font-weight:900;src:url(file://${F}/cairo-arabic-900-normal.woff2)}@font-face{font-family:C;font-weight:900;src:url(file://${F}/cairo-latin-900-normal.woff2)}
@font-face{font-family:C;font-weight:400;src:url(file://${F}/cairo-arabic-400-normal.woff2)}@font-face{font-family:C;font-weight:400;src:url(file://${F}/cairo-latin-400-normal.woff2)}
*{margin:0;box-sizing:border-box}body{background:transparent;font-family:C;direction:rtl}
.sub{width:1920px;height:170px;display:flex;align-items:center;justify-content:center}
.sub span{max-width:1300px;text-align:center;color:#fff;font-weight:700;font-size:40px;line-height:1.45;text-shadow:0 2px 10px rgba(0,0,0,.45)}
.card{width:1920px;height:1080px;background:radial-gradient(1200px 700px at 80% 0%,#1d7a66 0%,#0f4f43 45%,#0a2f29 100%);color:#fff;display:flex;flex-direction:column;justify-content:center;padding:0 200px;position:relative;overflow:hidden}
.card:before{content:'';position:absolute;inset:auto -200px -380px auto;width:900px;height:900px;border-radius:50%;border:2px solid rgba(255,255,255,.08)}
.logo{position:absolute;top:70px;right:200px;display:flex;align-items:center;gap:18px;font-weight:900;font-size:44px}
.logo img{width:76px;height:76px;border-radius:18px}
.kick{display:inline-block;align-self:flex-start;background:#f59e0b;color:#1b1b1b;font-weight:900;font-size:34px;padding:6px 26px;border-radius:999px;margin-bottom:26px}
h1{font-weight:900;font-size:96px;line-height:1.25}
h2{font-weight:900;font-size:64px;margin-bottom:34px}
ul{list-style:none;display:grid;gap:22px}
li{font-size:44px;font-weight:700;display:flex;gap:22px;align-items:flex-start;line-height:1.4}
li:before{content:'';flex:none;width:18px;height:18px;border-radius:50%;background:#f59e0b;margin-top:24px}
.foot{position:absolute;bottom:70px;right:200px;font-size:30px;opacity:.75;font-weight:400}`;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
const logo = 'data:image/png;base64,' + fs.readFileSync('/workspace/Claude1/build/icon.png').toString('base64');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
for (const l of lines) {
  await p.setContent(`<style>${css}</style><div class="sub"><span>${esc(l.text)}</span></div>`);
  await p.evaluate(() => document.fonts.ready);
  await p.locator('.sub').screenshot({ path: `${dir}/ov/sub${String(l.i).padStart(3, '0')}.png`, omitBackground: true });
}
await p.setContent(`<style>${css}.tag{display:inline-flex;align-items:center;gap:12px;color:#fff;font-weight:700;font-size:24px;padding:6px 4px}.tag img{width:34px;height:34px;border-radius:9px}</style><div class="tag"><img src="${logo}">${esc(tagText ?? 'دورات وزن')}</div>`);
await p.evaluate(() => document.fonts.ready);
await p.locator('.tag').screenshot({ path: `${dir}/ov/tag.png`, omitBackground: true });
for (const [k, c] of Object.entries(cards)) {
  await p.setContent(`<style>${css}</style><div class="card"><div class="logo"><img src="${logo}">دورات وزن</div>${c.kicker ? `<span class="kick">${esc(c.kicker)}</span>` : ''}${c.items ? `<h2>${esc(c.title)}</h2><ul>${c.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : `<h1>${esc(c.title)}</h1>`}<div class="foot">waznsy.com · مستخدم وزن</div></div>`);
  await p.evaluate(() => document.fonts.ready);
  await p.locator('.card').screenshot({ path: `${dir}/ov/card-${k}.png` });
}
await b.close();
console.log('overlays', lines.length, Object.keys(cards).length);
