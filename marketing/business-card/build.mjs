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
/* وجه أبيض: شريطين مايلين أخضر وعنبر على اليمين، واللوغو بالنص */
.front{background:#fff}
.front .s1{position:absolute;right:-${6 - b}mm;top:-${10 - b}mm;width:30mm;height:${H + 20}mm;background:#0e5a4b;transform:skewX(-18deg)}
.front .s2{position:absolute;right:${b + 22}mm;top:-${10 - b}mm;width:4mm;height:${H + 20}mm;background:#f2b13c;transform:skewX(-18deg)}
.front .s3{position:absolute;left:-${8 - b}mm;bottom:-${8 - b}mm;width:20mm;height:20mm;border:.6mm solid #0e5a4b;transform:rotate(45deg);opacity:.25}
.front .center{position:absolute;left:${b}mm;top:${b}mm;width:58mm;height:50mm;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.4mm;color:#0e5a4b}
.front img{width:16mm;height:16mm;border-radius:3.6mm}
.front .name{font-weight:800;font-size:7mm;line-height:1.05}
.front .tag{font-weight:700;font-size:2.35mm;color:#40564f;text-align:center;line-height:1.5}
.front .web{font-family:L;font-weight:700;font-size:2.4mm;color:#c8861a;letter-spacing:.2mm;direction:ltr}
/* ضهر أخضر غامق والمعلومات بالأبيض */
.back{background:#0e5a4b;color:#fff}
.back .s1{position:absolute;left:-${10 - b}mm;top:-${10 - b}mm;width:26mm;height:${H + 20}mm;background:#0b4a3e;transform:skewX(-18deg)}
.back .s2{position:absolute;left:${b + 15}mm;top:-${10 - b}mm;width:2.6mm;height:${H + 20}mm;background:#f2b13c;transform:skewX(-18deg)}
.back .safe{display:flex;gap:4mm;align-items:center}
.back .info{flex:1;display:flex;flex-direction:column;gap:2mm}
.back .head{display:flex;align-items:center;gap:2mm;margin-bottom:.8mm}
.back .head img{width:9mm;height:9mm;border-radius:2mm;box-shadow:0 0 0 .4mm rgba(255,255,255,.35)}
.back .head b{display:block;font-weight:800;font-size:4.8mm;line-height:1}
.back .head span{display:block;font-weight:700;font-size:2.1mm;color:#f2b13c;margin-top:.8mm}
.row{display:flex;align-items:center;gap:1.8mm;font-size:2.9mm;font-weight:700}
.row i{flex:none;width:4.4mm;height:4.4mm;border-radius:50%;background:#f2b13c;display:grid;place-items:center}
.row i svg{width:2.6mm;height:2.6mm;fill:#0e5a4b}
.row .n{font-family:L,A;direction:ltr;letter-spacing:.15mm;unicode-bidi:isolate}
.qrbox{flex:none;background:#fff;padding:1.8mm;border-radius:2.4mm;position:relative;z-index:1}
.qrbox .ql{position:absolute;left:50%;top:50%;width:7mm;height:7mm;transform:translate(-50%,-50%);border-radius:1.6mm;box-shadow:0 0 0 .8mm #fff}
.qr{width:22mm;height:22mm;display:block}
.qrbox small{font-size:1.9mm;font-weight:800;color:#0e5a4b}
</style></head><body>
<div class="page front"><div class="s3"></div><div class="s1"></div><div class="s2"></div>
 <div class="center"><img src="${logo}"><div class="name">وزن</div><div class="tag">برنامج محاسبة وإدارة محلات<br>بيشتغل بدون إنترنت</div><div class="web">waznsy.com</div></div></div>
<div class="page back"><div class="s1"></div><div class="s2"></div>
 <div class="safe"><div class="info">
  <div class="head"><img src="${logo}"><div><b>وزن</b><span>محاسبة ومخزون ونقطة بيع</span></div></div>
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
