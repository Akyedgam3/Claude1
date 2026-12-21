// لوحات باقات الوكلاء بالليرة السورية (كمبيوتر، جوال، عن بعد): انطلاقة 10، فضي 25+2، ذهبي 50+5، ماسي 100+12.
// سعر الرخصة بالباقة = نص السعر الرسمي (مقرّب لأقرب 50). node marketing/prices-2027/agent-packages-lira.mjs [سعر الدولار]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = Number(process.argv[2] || 157);
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'out');
fs.mkdirSync(out, { recursive: true });

const unit = (usd) => Math.round((usd / 2) * RATE / 50) * 50;
const n = (x) => x.toLocaleString('en-US');
const SIZES = [['انطلاقة', 10, 0], ['فضي', 25, 2], ['ذهبي', 50, 5, 1], ['ماسي', 100, 12]];
const ICON = {
  pc: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  mobile: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
  cloud: '<path d="M17.5 19a4.5 4.5 0 1 0-1.4-8.78A6 6 0 0 0 4.5 12.5 3.5 3.5 0 0 0 6 19z"/>',
};
const BOARDS = [
  { name: 'Wazn-SYP-Agent-Packages-PC', icon: 'pc', title: 'باقات الكمبيوتر', annual: 75, life: 115, what: 'رخصة كمبيوتر' },
  { name: 'Wazn-SYP-Agent-Packages-Mobile', icon: 'mobile', title: 'باقات الجوال', annual: 59.99, life: 89.99, what: 'رخصة جوال' },
  { name: 'Wazn-SYP-Agent-Packages-Remote', icon: 'cloud', title: 'باقات الاتصال عن بعد', annual: 39.99, life: 79, what: 'تفعيل عن بعد' },
];

const cell = (usd, count, bonus) => {
  const u = unit(usd);
  const price = u * count;
  const sale = Math.round(usd * RATE / 50) * 50 * (count + bonus);
  return `<div class="c"><div class="p">${n(price)}<em>ل.س</em></div><small>ربحك ${n(sale - price)}</small></div>`;
};

const html = (bd) => `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><link rel="stylesheet" href="common.css"><style>
html, body { width: 1080px; height: 1350px; overflow: hidden; }
body { background: radial-gradient(900px 700px at 100% -5%, rgba(95,224,191,.35), transparent 60%), radial-gradient(800px 600px at -10% 105%, rgba(233,168,76,.22), transparent 60%), linear-gradient(165deg, #fbfdfc, #eef5f1 60%, #e4f0ea); }
.wrap { padding: 40px 64px 0; height: 100%; display: flex; flex-direction: column; }
.wrap > * { flex-shrink: 0; }
.top { display: flex; justify-content: space-between; align-items: center; }
.brand img { width: 84px; height: 84px; } .brand b { font-size: 46px; } .brand small { font-size: 21px; }
.badge { font-size: 24px; font-weight: 800; color: var(--g); background: #fff; border: 2px solid #bfe3d8; border-radius: 999px; padding: 8px 24px; }
h1 { font-size: 50px; font-weight: 900; line-height: 1.15; margin-top: 16px; display: flex; align-items: center; gap: 16px; }
h1 svg { width: 58px; height: 58px; color: var(--g2); flex: none; }
h1 span { color: var(--g2); font-size: 36px; }
.lead { font-size: 25px; font-weight: 600; color: var(--muted); margin-top: 8px; }
.tbl { margin-top: 18px; background: #fff; border-radius: 34px; box-shadow: 0 30px 60px -34px rgba(6,50,40,.45); overflow: hidden; }
.hd, .r { display: grid; grid-template-columns: 1.15fr 1fr 1fr; align-items: center; }
.hd { background: linear-gradient(150deg, #16a283, #0f6e5c 70%); color: #fff; padding: 16px 34px; font-size: 28px; font-weight: 900; }
.hd div:not(:first-child) { text-align: center; }
.hd small { display: block; font-size: 18px; font-weight: 700; opacity: .85; }
.r { padding: 11px 34px; border-bottom: 2px solid var(--line); }
.r:last-child { border-bottom: 0; }
.r b { font-size: 34px; font-weight: 900; } .r .cnt { display: block; font-size: 22px; font-weight: 800; color: var(--g); }
.r .cnt i { font-style: normal; color: #b26a12; }
.c { text-align: center; }
.c .p { font-size: 38px; font-weight: 900; color: var(--g); direction: ltr; }
.c .p em { font-style: normal; font-size: 20px; font-weight: 800; color: var(--muted); margin-left: 6px; }
.c small { display: block; font-size: 19px; font-weight: 700; color: #b26a12; }
.r.best { background: #fff8ea; }
.incl { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 24px; margin-top: 16px; }
.incl div { font-size: 23px; font-weight: 700; display: flex; align-items: center; gap: 10px; }
.incl i { width: 32px; height: 32px; border-radius: 50%; background: var(--soft); display: grid; place-items: center; flex: none; font-style: normal; color: var(--g); font-weight: 900; font-size: 19px; }
.note { margin-top: 10px; font-size: 20px; color: var(--muted); font-weight: 600; line-height: 1.5; }
.foot { margin-top: auto; padding: 14px 0 22px; display: flex; justify-content: space-between; align-items: center; border-top: 2px dashed #c9ddd6; }
.foot .site { font-size: 32px; font-weight: 900; color: var(--g); direction: ltr; }
.foot .wa { text-align: left; font-size: 22px; font-weight: 700; color: var(--muted); }
.foot .wa b { display: block; font-size: 27px; color: var(--ink); direction: ltr; }
</style></head><body><div class="wrap">
<div class="top"><div class="brand"><img src="logo.png" alt=""><div><b>وزن</b><small>برنامج المحاسبة وإدارة المحلات</small></div></div><div class="badge">للوكلاء ونقاط البيع</div></div>
<h1><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[bd.icon]}</svg>${bd.title} <span>بالليرة السورية</span></h1>
<p class="lead">بتشتري الرصيد بنص السعر، وبتبيع كل ${bd.what} للزبون بالسعر الرسمي.</p>
<div class="tbl"><div class="hd"><div>الباقة</div><div>سنوي<small>بتبيع الوحدة بـ ${n(Math.round(bd.annual * RATE / 50) * 50)}</small></div><div>دائم<small>بتبيع الوحدة بـ ${n(Math.round(bd.life * RATE / 50) * 50)}</small></div></div>
${SIZES.map(([nm, c, bonus, best]) => `<div class="r${best ? ' best' : ''}"><div><b>${nm}</b><span class="cnt">${c}${bonus ? ` <i>+ ${bonus} ببلاش</i>` : ''}</span></div>${cell(bd.annual, c, bonus)}${cell(bd.life, c, bonus)}</div>`).join('\n')}
</div>
<div class="incl">${['لوحة خاصة فيك تفعّل منها زباينك', 'رصيدك ما بينتهي لحد ما تبيعو', 'إعلانات وفيديوهات جاهزة', 'دعم فني إلك ولزباينك', 'الرخصة على جهازين', 'الباقة الأكبر = هدايا أكتر'].map((x) => `<div><i>✓</i>${x}</div>`).join('')}</div>
<p class="note">الأسعار بالليرة السورية الجديدة. الربح محسوب إذا بعت كل الباقة مع الهدايا. البيع للزبون بالسعر الرسمي بالضبط، لا أغلى ولا أرخص.</p>
<div class="foot"><div class="site">waznsy.com</div><div class="wa">للاشتراك بالوكالة (واتساب)<b>+963 968 037 609</b><b>+963 980 072 891</b></div></div>
</div></body></html>`;

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--allow-file-access-from-files'] });
for (const bd of BOARDS) {
  const file = path.join(here, `_${bd.name}.html`);
  fs.writeFileSync(file, html(bd));
  const p = await b.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 2 });
  await p.goto(`file://${file}`);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  const over = await p.evaluate(() => document.querySelector('.foot').getBoundingClientRect().bottom > 1350 || [...document.querySelectorAll('.c, .hd > div')].some((e) => e.scrollWidth > e.clientWidth + 2));
  if (over) console.log('WARNING: overflows', bd.name);
  await p.screenshot({ path: path.join(out, `${bd.name}.png`), clip: { x: 0, y: 0, width: 1080, height: 1350 } });
  await p.pdf({ path: path.join(out, `${bd.name}.pdf`), width: '1080px', height: '1350px', printBackground: true, pageRanges: '1' });
  await p.close();
  fs.unlinkSync(file);
  console.log(bd.name, SIZES.map(([nm, c]) => `${nm}: ${n(unit(bd.annual) * c)} / ${n(unit(bd.life) * c)}`).join(' | '));
}
await b.close();
