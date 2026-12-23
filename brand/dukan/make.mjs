// بيرسم شعار دكان (تندة محل) وبيطلّع كل الصور منو: الواجهة، أيقونة ويندوز، الويب، وصور ملف التنصيب.
// الشعار مؤقت لحد ما يعتمد صاحب المشروع. الاستعمال: node brand/dukan/make.mjs  (DUKAN_HUE للون تاني، OUT لمجلد تاني)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.env.OUT ?? here);
const plugin = readFileSync(join(here, '../plugin.ts'), 'utf8');
const hue = Number(process.env.DUKAN_HUE) || Number(/DUKAN_HUE = (\d+)/.exec(plugin)[1]);
const c = (s, l) => // نفس الدرجة بإشباع أهدى (متل brand/text.ts)
  `hsl(${hue} ${s * 0.65}% ${l}%)`;
const SUN = '#ffd23f';

// التندة 5 شرايح (أصفر/أبيض) بأسفل مدوّر، وتحتها المحل: باب وواجهة
const awning = () => {
  const w = 12.8;
  return [0, 1, 2, 3, 4].map((i) => `<path d="M${18 + i * w} 27h${w}v19a${w / 2} ${w / 2} 0 0 1-${w} 0z" fill="${i % 2 ? '#fff' : SUN}"/>`).join('');
};
const mark = `
  <path d="M24 50h52v24a4 4 0 0 1-4 4H28a4 4 0 0 1-4-4z" fill="${c(60, 90)}"/>
  <rect x="30" y="58" width="22" height="13" rx="2" fill="${c(62, 40)}"/>
  <path d="M58 58h12v20H58z" fill="${c(62, 40)}"/><circle cx="61.4" cy="68.5" r="1.3" fill="${SUN}"/>
  ${awning()}
  <rect x="18" y="22" width="64" height="7" rx="3" fill="${SUN}"/>`;
const svg = (size, square) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100" style="display:block">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c(64, 44)}"/><stop offset="1" stop-color="${c(68, 30)}"/></linearGradient></defs>
  <rect width="100" height="100" rx="${square ? 0 : 23}" fill="url(#g)"/>${mark}</svg>`;

const font = (w, sub) => `@font-face{font-family:Cairo;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(resolve(here, `../../node_modules/@fontsource/cairo/files/cairo-${sub}-${w}-normal.woff2`)).toString('base64')})}`;
const sidebar = `<div style="width:164px;height:314px;background:linear-gradient(170deg,${c(60, 22)},${c(66, 11)});color:#fff;text-align:center;padding-top:44px;box-sizing:border-box">
  <div style="width:78px;margin:0 auto 6px">${svg(78)}</div><div style="font-size:34px;font-weight:700;line-height:46px">دكان</div>
  <div style="color:${SUN};font-size:12px;font-weight:700">محلك كلو بمكان واحد</div>
  <div style="font-size:11px;font-weight:600;line-height:25px;margin-top:16px;color:#e6ebf5">بيشتغل بدون إنترنت<br>بيع ومخزون وحسابات<br>بياناتك مشفّرة</div></div>`;
const header = `<div style="width:150px;height:57px;background:#fff;display:flex;align-items:center;justify-content:center;gap:9px"><div>${svg(38)}</div><b style="font-size:26px;color:${c(64, 34)}">دكان</b></div>`;

const tmp = mkdtempSync(join(tmpdir(), 'dukan-art-'));
for (const d of ['', 'build', 'build/web']) mkdirSync(join(out, d), { recursive: true });
const exe = '/opt/pw-browsers/chromium';
const b = await chromium.launch(existsSync(exe) ? { executablePath: exe } : {});
const page = await b.newPage();
const shot = async (html, w, h, path) => {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<html dir="rtl"><style>${font(700, 'arabic')}${font(600, 'arabic')}*{margin:0}body{font-family:Cairo;background:transparent}</style>${html}</html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path, omitBackground: true });
};
await shot(svg(256), 256, 256, join(out, 'logo.png'));
await shot(svg(64), 64, 64, join(out, 'logo-64.png'));
await shot(svg(1024), 1024, 1024, join(out, 'build/icon.png'));
await shot(svg(180, true), 180, 180, join(out, 'build/web/icon-180.png'));
for (const s of [192, 512]) await shot(svg(s), s, s, join(out, `build/web/icon-${s}.png`));
await shot(sidebar, 164, 314, join(tmp, 'installerSidebar.png'));
await shot(header, 150, 57, join(tmp, 'installerHeader.png'));
await b.close();
execFileSync('python3', ['-c', `
import sys
from PIL import Image
tmp, out = sys.argv[1:]
for n in ('installerSidebar', 'installerHeader'):
    Image.open(f'{tmp}/{n}.png').convert('RGB').save(f'{out}/{n}.bmp')
Image.open(f'{out}/icon.png').save(f'{out}/icon.ico', sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])
`, tmp, join(out, 'build')]);
