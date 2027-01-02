// الكرت الشخصي للمدير (90×50 مم): NAME='الاسم' NAME_EN='Name' node marketing/business-card/manager.mjs ← out/Manager-card*.pdf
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
const mark = 'data:image/png;base64,' + fs.readFileSync(path.join(here, 'logo-mark.png')).toString('base64');
const logo = 'data:image/png;base64,' + fs.readFileSync(path.join(here, '../../build/icon.png')).toString('base64');
const NAME = process.env.NAME || 'أغيد عبد الرحيم بهلول';
const NAME_EN = process.env.NAME_EN || 'Akyed Abdulrahim Bahlool';
const q = qrgen(0, 'H'); q.addData('https://wa.me/963968037609'); q.make();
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
// ياسمينة شامية (خمس ورقات)
const jasmine = (sz) => `<svg viewBox="-10 -10 20 20" width="${sz}mm" height="${sz}mm">${[0,72,144,216,288].map(a=>`<ellipse cx="0" cy="-5" rx="3" ry="5" transform="rotate(${a})" fill="#fffaf0" stroke="#e9c36f" stroke-width=".5"/>`).join('')}<circle r="1.8" fill="#f2c86a"/></svg>`;
// أبلق: مداميك حجر أسود وأبيض
const ablaq = (dir) => `repeating-linear-gradient(${dir},#f3ead6 0 2.2mm,#c9a24a 2.2mm 2.45mm,#1c2b27 2.45mm 4.65mm,#c9a24a 4.65mm 4.9mm)`;
const starThin = (() => {
  const c = 10, r1 = 9.6, r2 = 7.2, pts = [];
  for (let i = 0; i < 16; i++) { const a = Math.PI / 8 * i - Math.PI / 2, r = i % 2 ? r2 : r1; pts.push((c + r * Math.cos(a)).toFixed(3) + ',' + (c + r * Math.sin(a)).toFixed(3)); }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'><g fill='none' stroke='#d6ae5c' stroke-width='.05'><polygon points='${pts.join(' ')}'/><rect x='4.6' y='4.6' width='10.8' height='10.8' transform='rotate(45 10 10)'/><rect x='4.6' y='4.6' width='10.8' height='10.8'/><circle cx='10' cy='10' r='4.2'/></g></svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
})();
const starDark = 'data:image/svg+xml;base64,' + Buffer.from(Buffer.from(star.split(',')[1], 'base64').toString().replace('#f2c86a', '#0c5144')).toString('base64');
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
/* الوجه: نفس حجر الضهر، أبلق عاليسار، نجمة شامية فيها الشعار، والاسم بالأخضر */
.front{background:radial-gradient(120% 140% at 70% 30%,#15705c 0%,#0c5144 50%,#083a30 100%);color:#fff}
.front .pat{position:absolute;inset:0;background:url("${star}") center/7mm 7mm;opacity:.2;-webkit-mask-image:radial-gradient(60% 75% at 50% 50%,rgba(0,0,0,.25) 35%,#000 85%)}
.front .ablaq{position:absolute;left:0;top:0;bottom:0;width:${b + 9.8}mm;background:${ablaq('180deg')};box-shadow:.35mm 0 0 #c9a24a}
.front .wrap{position:absolute;inset:${b}mm;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.6mm}
.front .mark{height:15mm;margin-bottom:1.2mm}
.front .med{position:relative;flex:none;width:27mm;height:27mm}
.front .med svg{position:absolute;inset:0;width:100%;height:100%}
.front .med img{position:absolute;left:50%;top:50%;width:11mm;height:11mm;transform:translate(-50%,-50%);border-radius:2.6mm;box-shadow:0 0 0 .35mm #c9a24a}
.front .txt{display:flex;flex-direction:column;gap:1.2mm}
.front .name{font-weight:800;font-size:11mm;line-height:1.2;margin-bottom:1mm;color:#fbf3dc}
.front .rule{display:flex;align-items:center;gap:1.2mm;width:38mm}
.front .rule:before,.front .rule:after{content:'';flex:1;height:.3mm;background:#c9a24a}
.front .rule i{width:1.6mm;height:1.6mm;background:#c9a24a;transform:rotate(45deg)}
.front .tag{font-weight:700;font-size:2.5mm;color:#f2c86a}
.front .web{font-family:L;font-weight:700;font-size:2.3mm;color:#fbf3dc;letter-spacing:.35mm;margin-top:.6mm}
.front .jb{position:absolute;bottom:${b + 2.2}mm;right:${b + 3}mm;opacity:.85}
/* وجه فخم: زمردي غامق شبه أسود، ذهب معدني، إطار رفيع ونجمة شامية وحدة خفيفة */
.lux{background:radial-gradient(90% 120% at 50% 40%,#0b3b31 0%,#062821 55%,#03140f 100%)}
.lux .glow{position:absolute;inset:0;background:radial-gradient(40% 55% at 50% 42%,rgba(242,200,106,.16),transparent 70%)}
.lux .bigstar{position:absolute;left:50%;top:50%;width:41mm;height:41mm;transform:translate(-50%,-50%);background:url("${starThin}") center/contain no-repeat;opacity:.28}
.lux .corner{position:absolute;width:3.2mm;height:3.2mm;background:#e3bf72;transform:rotate(45deg)}
.lux .frame{position:absolute;inset:${b + 2.6}mm;border:.25mm solid rgba(214,174,92,.85);border-radius:1.2mm}
.lux .f2{inset:${b + 3.5}mm;border-width:.12mm;opacity:.6}
.lux .wrap{position:absolute;inset:${b}mm;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2.4mm}
.lux .foil{width:30mm;height:16mm;-webkit-mask:url("${mark}") center/contain no-repeat;mask:url("${mark}") center/contain no-repeat;background:linear-gradient(115deg,#9c7228 0%,#e9c878 22%,#fff1c4 34%,#c9973f 48%,#f6dc94 62%,#a9792d 80%,#e7c16e 100%)}
.lux .mk{height:16mm;display:block;filter:drop-shadow(0 .6mm 1.2mm rgba(0,0,0,.35))}
.lux .rule{display:flex;align-items:center;gap:1.2mm;width:30mm}
.lux .rule:before,.lux .rule:after{content:'';flex:1;height:.22mm;background:linear-gradient(90deg,transparent,#d6ae5c,transparent)}
.lux .rule i{width:1.3mm;height:1.3mm;background:#e3bf72;transform:rotate(45deg)}
.lux .web{font-family:L;font-weight:400;font-size:2mm;letter-spacing:.9mm;color:#e3c27c;padding-right:-.9mm}
.gframe{position:absolute;inset:${b + 2.8}mm;border:.25mm solid rgba(201,162,74,.75);border-radius:1.2mm}
/* إطار ذهبي رفيع عالضهر كمان */
.bframe{position:absolute;inset:${b + 2.6}mm;border:.22mm solid #c9a24a;border-radius:1.2mm}
/* القفا الجديد: كريمي سادة، شريط أخضر عاليسار فيه الباركود، الاسم والتوقيع فوق والتواصل تحت */
.v2{background:#f8f3e7}
.v2 .band{position:absolute;left:0;top:0;bottom:0;width:${b + 30}mm;background:radial-gradient(120% 90% at 30% 40%,#0b3b31,#05231c);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.6mm;padding-left:${b}mm;box-shadow:.4mm 0 0 #c9a24a}
.v2 .band .qrbox{box-shadow:none}
.v2 .scan{font-size:2mm;font-weight:700;color:#e3c27c;letter-spacing:.3mm}
.v2 .main{position:absolute;top:${b + 4.5}mm;bottom:${b + 4.5}mm;right:${b + 5}mm;left:${b + 35}mm;display:flex;flex-direction:column;justify-content:center;gap:3.2mm}
.v2 .top{position:relative}
.v2 .who{border:0;padding:0;margin:0}
.v2 .who b{font-size:4.6mm}
.v2 .sig{position:absolute;left:1mm;bottom:.5mm;height:16mm;opacity:.92}
.v2 .contacts{display:flex;flex-direction:column;gap:1.4mm;border-top:.25mm solid #c9a24a;padding-top:2.2mm}
.v2 .row{font-size:2.55mm}
.v2 .row i{width:4mm;height:4mm}
/* الضهر: حجر فاتح بنقشة خفيفة، أبلق عاليمين */
.back{background:#f7f1e3;color:#0c3f35}
.back .pat{position:absolute;inset:0;background:url("${starDark}") center/7mm 7mm;opacity:.09}
.back .ablaq{position:absolute;right:0;top:0;bottom:0;width:${b + 9.8}mm;background:${ablaq('180deg')};box-shadow:-.35mm 0 0 #c9a24a}
.back .safe{display:flex;gap:6mm;align-items:center;right:${b + 6}mm;left:${b + 6}mm}
.back .info{flex:1;display:flex;flex-direction:column;gap:2mm}
.back .head{display:flex;align-items:center;gap:2mm;margin-bottom:.4mm}
.back .head img{width:8.5mm;height:8.5mm;border-radius:2mm;box-shadow:0 0 0 .35mm #c9a24a}
.back .head b{display:block;font-weight:800;font-size:4.6mm;line-height:1;color:#0c5144}
.back .head span{display:block;font-size:1.95mm;font-weight:700;color:#8a6420;margin-top:.7mm}
.who{margin-bottom:.8mm;padding-bottom:1.6mm;border-bottom:.3mm solid #c9a24a}
.who b{display:block;font-weight:800;font-size:5mm;line-height:1.15;color:#0c5144}
.who em{display:block;font-family:L;font-style:normal;font-weight:700;font-size:2.2mm;color:#0c5144;opacity:.75;letter-spacing:.2mm;margin-top:.4mm}
.who span{display:block;font-size:2.3mm;font-weight:700;color:#8a6420;margin-top:.8mm}
.row{display:flex;align-items:center;gap:1.8mm;font-size:2.7mm;font-weight:700}
.row i{flex:none;width:4.3mm;height:4.3mm;border-radius:50%;background:#0c5144;display:grid;place-items:center;box-shadow:0 0 0 .3mm #c9a24a}
.row i svg{width:2.4mm;height:2.4mm;fill:#f6d488}
.row .n{font-family:L,A;direction:ltr;letter-spacing:.12mm;unicode-bidi:isolate}
.qrbox{flex:none;position:relative;padding:1.3mm;border-radius:2.2mm;background:#fff;box-shadow:0 0 0 .35mm #c9a24a}
.qrbox .ql{position:absolute;left:50%;top:50%;width:5.4mm;height:5.4mm;transform:translate(-50%,-50%);border-radius:1.3mm;box-shadow:0 0 0 .7mm #fff}
.qr{width:19mm;height:19mm;display:block}
.qr path{fill:#0c3f35}
.back .jb{position:absolute;bottom:${b + 2.2}mm;left:${b + 3}mm;opacity:.85}
</style></head><body>
<div class="page front"><div class="pat"></div><div class="gframe"></div>
 <div class="wrap"><img class="mark" src="${mark}"><div class="rule"><i></i></div><div class="tag">محاسبة · مخزون · نقطة بيع</div><div class="web">WAZNSY.COM</div></div></div>
<div class="page back v2"><div class="band"><div class="qrbox">${qr}<img class="ql" src="${logo}"></div><div class="scan">واتساب</div></div>
 <div class="main">
  <div class="top"><div class="who"><b>${NAME}</b>${NAME_EN ? `<em>${NAME_EN}</em>` : ''}<span>المؤسس والمدير العام</span></div></div>
  <div class="contacts">
   <div class="row"><i>${ico.wa}</i><span class="n">+963 968 037 609</span></div>
   <div class="row"><i>${ico.web}</i><span class="n">waznsy.com</span></div>
   <div class="row"><i>${ico.mail}</i><span class="n">info@waznsy.com</span></div>
  </div>
 </div></div>
</body></html>`;
}
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const p = await (await b.newContext({ deviceScaleFactor: 4 })).newPage();
for (const [bleed, name] of [[false, 'Manager-card.pdf'], [true, 'Manager-card-print.pdf']]) {
  await p.setContent(html(bleed)); await p.evaluate(() => document.fonts.ready);
  await p.pdf({ path: path.join(out, name), preferCSSPageSize: true, printBackground: true });
}
// معاينة PNG للوجهين
await p.setViewportSize({ width: 1100, height: 700 });
await p.setContent(html(false).replace('</style>', '.page{margin:6mm auto;box-shadow:0 2mm 6mm rgba(0,0,0,.25);border-radius:3mm}body{background:#d9dfdc;padding:4mm}</style>'));
await p.evaluate(() => document.fonts.ready);
const pages = p.locator('.page');
for (let i = 0; i < 2; i++) await pages.nth(i).screenshot({ path: path.join(out, `manager-preview-${i ? 'back' : 'front'}.png`), scale: 'device' });
await b.close();
console.log('ok', fs.readdirSync(out));
