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
const q = qrgen(0, 'H'); q.addData('https://waznsy.com'); q.make();
const qr = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }).replace('<svg ', '<svg class="qr" ');
const ico = {
  phone: '<svg viewBox="0 0 24 24"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1z"/></svg>',
  web: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-2.9a15.6 15.6 0 0 0-1.4-3.6A8 8 0 0 1 18.9 8zM12 4a14 14 0 0 1 1.9 4h-3.8A14 14 0 0 1 12 4zM4.3 14a8 8 0 0 1 0-4h3.4a16.5 16.5 0 0 0 0 4zm.8 2h2.9a15.6 15.6 0 0 0 1.4 3.6A8 8 0 0 1 5.1 16zM8 8H5.1a8 8 0 0 1 4.3-3.6A15.6 15.6 0 0 0 8 8zm4 12a14 14 0 0 1-1.9-4h3.8A14 14 0 0 1 12 20zm2.3-6H9.7a14.7 14.7 0 0 1 0-4h4.6a14.7 14.7 0 0 1 0 4zm.3 5.6a15.6 15.6 0 0 0 1.4-3.6h2.9a8 8 0 0 1-4.3 3.6zm1.7-5.6a16.5 16.5 0 0 0 0-4h3.4a8 8 0 0 1 0 4z"/></svg>',
  mail: '<svg viewBox="0 0 24 24"><path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm8 7.2L4.4 6.5h15.2zM4 8.3V18h16V8.3l-8 5z"/></svg>',
  wa: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.8 14.1c-.25.7-1.4 1.3-2 1.4-.5.07-1.2.1-1.9-.12-.44-.14-1-.33-1.7-.64A13.5 13.5 0 0 1 7 12.4a5.8 5.8 0 0 1-1.2-3.1 3.3 3.3 0 0 1 1-2.5 1.1 1.1 0 0 1 .8-.37h.57c.18 0 .43-.07.67.5l.9 2.2c.08.15.13.33.03.53l-.3.5-.45.5c-.15.15-.3.31-.13.6a9 9 0 0 0 1.65 2.05 8.2 8.2 0 0 0 2.4 1.48c.3.15.47.13.65-.08s.75-.87.95-1.17.4-.25.67-.15 1.75.83 2.05.98.5.22.57.35a2.5 2.5 0 0 1-.18 1.43z"/></svg>',
};
const star = (() => {
  const c = 10, r1 = 9.2, r2 = 6.6, pts = [];
  for (let i = 0; i < 16; i++) { const a = Math.PI / 8 * i - Math.PI / 2, r = i % 2 ? r2 : r1; pts.push((c + r * Math.cos(a)).toFixed(2) + ',' + (c + r * Math.sin(a)).toFixed(2)); }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 20 20'><g fill='none' stroke='#f2c86a' stroke-width='.35'><polygon points='${pts.join(' ')}'/><rect x='5.4' y='5.4' width='9.2' height='9.2' transform='rotate(45 10 10)'/><path d='M0 0L3 3M20 0L17 3M0 20L3 17M20 20L17 17'/></g></svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
})();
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
/* الوجه: أخضر عميق، كلمة «وزن» كبيرة شفافة ورا، واللوغو بالنص بخط ذهبي */
.front{background:radial-gradient(120% 140% at 85% 10%,#16705d 0%,#0d5446 45%,#093b31 100%)}
.front .pat{position:absolute;inset:0;background:url("${star}") center/9mm 9mm;opacity:.16;-webkit-mask-image:radial-gradient(70% 90% at 50% 45%,transparent 30%,#000 80%)}
.frame{position:absolute;inset:${b + 2.6}mm;border:.25mm solid rgba(242,200,106,.55);border-radius:1.4mm}
.front .gold{position:absolute;left:30mm;right:30mm;bottom:${b + 7.6}mm;height:.35mm;background:linear-gradient(90deg,transparent,#e9b44c 25%,#f6d488 50%,#e9b44c 75%,transparent)}
.front .center{position:absolute;inset:0 0 5mm 0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.3mm;color:#fff}
.front img{width:15mm;height:15mm;border-radius:3.6mm;box-shadow:0 0 0 .45mm rgba(246,212,136,.75),0 1.5mm 4mm rgba(0,0,0,.35)}
.front .name{font-weight:800;font-size:7mm;line-height:1.15;margin-top:.8mm;background:linear-gradient(180deg,#fff3cf,#f2c86a 55%,#c9932f);-webkit-background-clip:text;color:transparent}
.front .tag{font-weight:400;font-size:2.4mm;opacity:.88;letter-spacing:.05mm}
.front .web{position:absolute;left:0;right:0;bottom:${b + 3.4}mm;text-align:center;font-family:L;font-weight:700;font-size:2.3mm;color:#f2c86a;letter-spacing:.5mm}
/* الضهر: فاتح، لوحة خضرا عاليمين فيها الاسم، والمعلومات بالنص، والباركود عاليسار */
.back{background:#fbfaf6;color:#0d3f35}
.back .panel{overflow:hidden;position:absolute;right:0;top:0;bottom:0;width:${b + 25}mm;background:linear-gradient(160deg,#16705d,#093b31);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.4mm;padding-left:${0}mm;padding-right:${b}mm;color:#fff}
.back .panel img{width:12mm;height:12mm;border-radius:2.8mm;box-shadow:0 0 0 .4mm rgba(246,212,136,.75)}
.back .panel b{font-weight:800;font-size:5mm;line-height:1}
.back .panel span{font-size:1.85mm;font-weight:700;color:#f2c86a;text-align:center;line-height:1.45}
.back .panel:before{content:'';position:absolute;inset:0;background:url("${star}") center/9mm 9mm;opacity:.13}
.back .panel>*{position:relative}
.back .edge{position:absolute;right:${b + 25}mm;top:0;bottom:0;width:.5mm;background:linear-gradient(180deg,#e9b44c,#f6d488,#e9b44c)}
.back .safe{display:flex;gap:4mm;align-items:center;right:${b + 29}mm}
.back .info{flex:1;display:flex;flex-direction:column;gap:2.3mm}
.row{display:flex;align-items:center;gap:1.8mm;font-size:2.75mm;font-weight:700}
.row i{flex:none;width:4.4mm;height:4.4mm;border-radius:50%;background:#0d5446;display:grid;place-items:center}
.row i svg{width:2.5mm;height:2.5mm;fill:#f6d488}
.row .n{font-family:L,A;direction:ltr;letter-spacing:.12mm;unicode-bidi:isolate}
.qrbox{flex:none;position:relative;padding:1.2mm;border-radius:2.2mm;background:#fff;box-shadow:0 0 0 .3mm #e3dfd2}
.qrbox .ql{position:absolute;left:50%;top:50%;width:5.6mm;height:5.6mm;transform:translate(-50%,-50%);border-radius:1.3mm;box-shadow:0 0 0 .7mm #fff}
.qr{width:20mm;height:20mm;display:block}
.qr path{fill:#0d3f35}
</style></head><body>
<div class="page front"><div class="pat"></div><div class="frame"></div><div class="gold"></div>
 <div class="center"><img src="${logo}"><div class="name">وزن</div><div class="tag">محاسبة · مخزون · نقطة بيع</div></div><div class="web">WAZNSY.COM</div></div>
<div class="page back"><div class="panel"><img src="${logo}"><b>وزن</b><span>برنامج المحلات<br>بدون إنترنت</span></div><div class="edge"></div>
 <div class="safe"><div class="info">
  <div class="row"><i>${ico.wa}</i><span class="n">+963 968 037 609</span></div>
  <div class="row"><i>${ico.wa}</i><span class="n">+963 980 072 891</span></div>
  <div class="row"><i>${ico.web}</i><span class="n">waznsy.com</span></div>
  <div class="row"><i>${ico.mail}</i><span class="n">info@waznsy.com</span></div>
 </div><div class="qrbox">${qr}<img class="ql" src="${logo}"></div></div></div>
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
