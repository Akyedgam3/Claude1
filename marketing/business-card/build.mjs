// كرت وزن (90×50 مم): node marketing/business-card/build.mjs ← out/Wazn-card.pdf (مقصوص) و out/Wazn-card-print.pdf (مع 3 مم زيادة للقص)
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const qrgen = require('qrcode-generator');
const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(here, 'out'); fs.mkdirSync(out, { recursive: true });
const F = '/workspace/mizan-updates/assets/fonts';
const font = (f) => 'data:font/woff2;base64,' + fs.readFileSync(`${F}/${f}`).toString('base64');
const logo = 'data:image/png;base64,' + fs.readFileSync(path.join(here, '../../build/icon.png')).toString('base64');
const q = qrgen(0, 'M'); q.addData('https://waznsy.com'); q.make();
const qr = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }).replace('<svg ', '<svg class="qr" ');
const ico = {
  phone: '<svg viewBox="0 0 24 24"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1z"/></svg>',
  web: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-2.9a15.6 15.6 0 0 0-1.4-3.6A8 8 0 0 1 18.9 8zM12 4a14 14 0 0 1 1.9 4h-3.8A14 14 0 0 1 12 4zM4.3 14a8 8 0 0 1 0-4h3.4a16.5 16.5 0 0 0 0 4zm.8 2h2.9a15.6 15.6 0 0 0 1.4 3.6A8 8 0 0 1 5.1 16zM8 8H5.1a8 8 0 0 1 4.3-3.6A15.6 15.6 0 0 0 8 8zm4 12a14 14 0 0 1-1.9-4h3.8A14 14 0 0 1 12 20zm2.3-6H9.7a14.7 14.7 0 0 1 0-4h4.6a14.7 14.7 0 0 1 0 4zm.3 5.6a15.6 15.6 0 0 0 1.4-3.6h2.9a8 8 0 0 1-4.3 3.6zm1.7-5.6a16.5 16.5 0 0 0 0-4h3.4a8 8 0 0 1 0 4z"/></svg>',
  mail: '<svg viewBox="0 0 24 24"><path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm8 7.2L4.4 6.5h15.2zM4 8.3V18h16V8.3l-8 5z"/></svg>',
  wa: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.8 14.1c-.25.7-1.4 1.3-2 1.4-.5.07-1.2.1-1.9-.12-.44-.14-1-.33-1.7-.64A13.5 13.5 0 0 1 7 12.4a5.8 5.8 0 0 1-1.2-3.1 3.3 3.3 0 0 1 1-2.5 1.1 1.1 0 0 1 .8-.37h.57c.18 0 .43-.07.67.5l.9 2.2c.08.15.13.33.03.53l-.3.5-.45.5c-.15.15-.3.31-.13.6a9 9 0 0 0 1.65 2.05 8.2 8.2 0 0 0 2.4 1.48c.3.15.47.13.65-.08s.75-.87.95-1.17.4-.25.67-.15 1.75.83 2.05.98.5.22.57.35a2.5 2.5 0 0 1-.18 1.43z"/></svg>',
};
function html(bleed) {
  const b = bleed ? 3 : 0, W = 90 + 2 * b, H = 50 + 2 * b;
  return `<!doctype html><html dir="rtl"><head><meta charset="utf-8"><style>
@font-face{font-family:A;font-weight:400;src:url(${font('almarai-arabic-400-normal.woff2')})}
@font-face{font-family:A;font-weight:700;src:url(${font('almarai-arabic-700-normal.woff2')})}
@font-face{font-family:A;font-weight:800;src:url(${font('almarai-arabic-800-normal.woff2')})}
@font-face{font-family:L;font-weight:700;src:url(${font('cairo-latin-700-normal.woff2')})}
@font-face{font-family:L;font-weight:400;src:url(${font('cairo-latin-400-normal.woff2')})}
@page{size:${W}mm ${H}mm;margin:0}
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:A,L,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{width:${W}mm;height:${H}mm;position:relative;overflow:hidden;page-break-after:always}
.safe{position:absolute;inset:${b + 4}mm}
/* الوجه: أخضر الزجاجة مع خطوط دفتر وزاوية عنبر */
.front{background:#0b3a32}
.front .lines{position:absolute;inset:0;background:repeating-linear-gradient(180deg,transparent 0 3.6mm,rgba(255,255,255,.045) 3.6mm 3.8mm)}
.front .tri{position:absolute;left:-${16 - b}mm;bottom:-${16 - b}mm;width:${34}mm;height:${34}mm;background:#f2b13c;transform:rotate(45deg)}
.front .tri2{position:absolute;left:${b + 6}mm;bottom:-${22 - b}mm;width:30mm;height:30mm;border:.5mm solid rgba(242,177,60,.55);transform:rotate(45deg)}
.front .tri3{position:absolute;right:-${12 - b}mm;top:-${12 - b}mm;width:24mm;height:24mm;background:#12785f;transform:rotate(45deg)}
.front .center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.6mm;color:#fff}
.front img{width:17mm;height:17mm;border-radius:4mm;box-shadow:0 0 0 .5mm rgba(255,255,255,.18)}
.front .name{font-weight:800;font-size:6.2mm;line-height:1}
.front .tag{font-weight:700;font-size:2.4mm;opacity:.92;max-width:52mm;text-align:center;line-height:1.5}
.front .web{font-family:L;font-weight:700;font-size:2.4mm;color:#f2b13c;letter-spacing:.25mm;direction:ltr}
/* الضهر: أبيض مع شريط أخضر وزاوية */
.back{background:#fff;color:#0b3a32}
.back .band{position:absolute;right:0;top:0;bottom:0;width:${b + 3.2}mm;background:#0b3a32}
.back .band:after{content:'';position:absolute;left:0;top:${b + 6}mm;width:100%;height:9mm;background:#f2b13c}
.back .corner{position:absolute;left:-${14 - b}mm;top:-${14 - b}mm;width:26mm;height:26mm;background:#f3f7f4;transform:rotate(45deg)}
.back .corner2{position:absolute;left:-${17 - b}mm;bottom:-${17 - b}mm;width:28mm;height:28mm;border:.45mm solid #12785f;transform:rotate(45deg);opacity:.5}
.back .safe{display:flex;gap:4mm;align-items:center;right:${b + 7}mm}
.back .info{flex:1;display:flex;flex-direction:column;gap:1.9mm}
.back .head{display:flex;align-items:center;gap:2mm;margin-bottom:.6mm}
.back .head img{width:8.5mm;height:8.5mm;border-radius:2mm}
.back .head b{display:block;font-weight:800;font-size:4.6mm;line-height:1}
.back .head span{display:block;font-weight:700;font-size:2.15mm;color:#12785f;margin-top:.8mm}
.row{display:flex;align-items:center;gap:1.8mm;font-size:2.85mm;font-weight:700}
.row i{flex:none;width:4.4mm;height:4.4mm;border-radius:1.2mm;background:#0b3a32;display:grid;place-items:center}
.row i svg{width:2.7mm;height:2.7mm;fill:#fff}
.row i.wa{background:#12785f}
.row .n{font-family:L,A;direction:ltr;letter-spacing:.15mm;unicode-bidi:isolate}
.qrbox{flex:none;display:flex;flex-direction:column;align-items:center;gap:1mm}
.qr{width:15mm;height:15mm}
.qrbox small{font-size:1.9mm;font-weight:700;color:#12785f}
</style></head><body>
<div class="page front"><div class="lines"></div><div class="tri3"></div><div class="tri2"></div><div class="tri"></div>
 <div class="center"><img src="${logo}"><div class="name">وزن</div><div class="tag">برنامج محاسبة وإدارة محلات<br>بيشتغل بدون إنترنت</div><div class="web">waznsy.com</div></div></div>
<div class="page back"><div class="corner"></div><div class="corner2"></div><div class="band"></div>
 <div class="safe"><div class="info">
  <div class="head"><img src="${logo}"><div><b>وزن</b><span>المحاسبة والمخزون ونقطة البيع، كمبيوتر وجوال</span></div></div>
  <div class="row"><i class="wa">${ico.wa}</i><span class="n">+963 968 037 609</span></div>
  <div class="row"><i class="wa">${ico.wa}</i><span class="n">+963 980 072 891</span></div>
  <div class="row"><i>${ico.web}</i><span class="n">waznsy.com</span></div>
  <div class="row"><i>${ico.mail}</i><span class="n">info@waznsy.com</span></div>
 </div><div class="qrbox">${qr}<small>نزّل وجرّب</small></div></div></div>
</body></html>`;
}
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const p = await (await b.newContext({ deviceScaleFactor: 4 })).newPage();
for (const [bleed, name] of [[false, 'Wazn-card.pdf'], [true, 'Wazn-card-print.pdf']]) {
  await p.setContent(html(bleed)); await p.evaluate(() => document.fonts.ready);
  await p.pdf({ path: path.join(out, name), preferCSSPageSize: true, printBackground: true });
}
// معاينة PNG للوجهين
await p.setViewportSize({ width: 1100, height: 700 });
await p.setContent(html(false).replace('</style>', '.page{margin:6mm auto;box-shadow:0 2mm 6mm rgba(0,0,0,.25);border-radius:3mm}body{background:#d9dfdc;padding:4mm}</style>'));
await p.evaluate(() => document.fonts.ready);
const pages = p.locator('.page');
for (let i = 0; i < 2; i++) await pages.nth(i).screenshot({ path: path.join(out, `preview-${i ? 'back' : 'front'}.png`), scale: 'device' });
await b.close();
console.log('ok', fs.readdirSync(out));
