// لوحات الأسعار بالليرة السورية الجديدة (كمبيوتر، جوال، عن بعد، ربط الموقع).
// node marketing/prices-2027/lira-boards.mjs [سعر الدولار] [--agents (سعر الوكيل/الزبون/الربح)] [--combo (كمبيوتر+جوال، والخدمات الإضافية)]  ← out/Wazn-SYP-*.png و .pdf
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = Number(process.argv[2] || 157);
const AGENT = process.argv.includes('--agents');
const COMBO = process.argv.includes('--combo');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'out');
fs.mkdirSync(out, { recursive: true });

const sypN = (usd) => Math.round((usd * RATE) / 50) * 50;
const syp = (usd) => sypN(usd).toLocaleString('en-US');
const ICON = {
  pc: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  mobile: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
  cloud: '<path d="M17.5 19a4.5 4.5 0 1 0-1.4-8.78A6 6 0 0 0 4.5 12.5 3.5 3.5 0 0 0 6 19z"/>',
  api: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
};
const BOARDS = [
  {
    name: 'Wazn-SYP-PC', icon: 'pc', badge: 'نسخة الكمبيوتر', title: 'وزن عالكمبيوتر', sub: 'بالليرة السورية',
    lead: 'البرنامج كامل بكل الميزات، الرخصة على جهازين.',
    rows: [['شهري', 'للتجربة والبداية', 14.99], ['3 أشهر', '', 34.99], ['6 أشهر', '', 54.99], ['سنوي', 'الأوفر بالسنة', 75, 1], ['شراء دائم', 'ادفع مرة وحدة للأبد', 115]],
    incl: ['الرخصة على جهازين', 'بيشتغل بدون إنترنت', 'التحديثات مجانية', 'أكتر من 150 نوع نشاط', 'نسخ احتياطي تلقائي', 'دعم فني عالواتساب'],
  },
  {
    name: 'Wazn-SYP-Mobile', icon: 'mobile', badge: 'نسخة الجوال', title: 'وزن عالجوال', sub: 'بالليرة السورية',
    lead: 'نفس البرنامج كامل على جوالك، أندرويد أو آيفون.',
    rows: [['شهري', 'للتجربة والبداية', 8.99], ['3 أشهر', '', 22.99], ['6 أشهر', '', 39.99], ['سنوي', 'الأوفر بالسنة', 59.99, 1], ['شراء دائم', 'ادفع مرة وحدة للأبد', 89.99]],
    incl: ['أندرويد أو آيفون', 'بيشتغل بدون إنترنت', 'فواتير وطباعة ومشاركة', 'قارئ باركود بالكاميرا', 'التحديثات مجانية', 'دعم فني عالواتساب'],
  },
  {
    name: 'Wazn-SYP-Remote', icon: 'cloud', badge: 'خدمة إضافية', title: 'الاتصال عن بعد', sub: 'شغل محلك من البيت',
    lead: 'جوالك أو كمبيوتر تاني بيشتغل على بيانات المحل عبر الإنترنت.',
    rows: [['شهري', 'للتجربة والبداية', 4.99], ['3 أشهر', '', 12.99], ['6 أشهر', '', 22.99], ['سنوي', 'الأوفر بالسنة', 39.99, 1], ['دائم', 'ادفع مرة وحدة للأبد', 79]],
    incl: ['تابع البيع لحظة بلحظة', 'كل شي مشفّر', 'بيشتغل والجهاز الرئيسي مطفي', 'نفس الصلاحيات وكلمات السر', 'جوال أو كمبيوتر', 'بيضاف على رخصتك'],
  },
  {
    name: 'Wazn-SYP-SiteAPI', icon: 'api', badge: 'خدمة إضافية', title: 'ربط موقعك بوزن', sub: '(API)',
    lead: 'المواد والأسعار بتطلع عموقعك لحالها، والطلبات بتوصلك فواتير جاهزة.',
    rows: [['شهري', 'للتجربة والبداية', 9.99], ['3 أشهر', '', 24.99], ['6 أشهر', '', 44.99], ['سنوي', 'الأوفر بالسنة', 79, 1], ['ربط دائم', 'ادفع مرة وحدة للأبد', 149], ['مساعدة مبرمج موقعك', 'اختياري، لمرة وحدة', 25]],
    incl: ['المواد والأسعار لحالها', 'الكميات المتوفرة', 'طلبات الموقع = فواتير', 'شرح كامل للمبرمج', 'آمن بمفاتيح خاصة', 'بيضاف على رخصتك'],
  },
];

const D = ['شهري', '3 أشهر', '6 أشهر', 'سنوي', 'دائم'];
const SUBS = ['للتجربة والبداية', '', '', 'الأوفر بالسنة', 'ادفع مرة وحدة للأبد'];
const col = (i) => BOARDS[i].rows.slice(0, 5).map((r) => r[2]);
const COMBO_BOARDS = [
  {
    name: 'Wazn-SYP-PC-Mobile', icon: 'pc', badge: 'أسعار وزن', title: 'كمبيوتر وجوال', sub: 'بالليرة السورية',
    lead: 'البرنامج كامل بكل الميزات. رخصة الكمبيوتر على جهازين.', cols: ['المدة', 'كمبيوتر', 'جوال'],
    rows: D.map((d, i) => [d, SUBS[i], [col(0)[i], col(1)[i]], i === 3]),
    incl: ['بيشتغل بدون إنترنت', 'أندرويد أو آيفون', 'التحديثات مجانية', 'أكتر من 150 نوع نشاط', 'نسخ احتياطي تلقائي', 'دعم فني عالواتساب'],
  },
  {
    name: 'Wazn-SYP-Services', icon: 'cloud', badge: 'خدمات إضافية', title: 'الخدمات الإضافية', sub: 'اختيارية',
    lead: 'بتنضاف على رخصة وزن بأي وقت.', cols: ['المدة', 'الاتصال عن بعد', 'ربط الموقع (API)'],
    rows: [...D.map((d, i) => [d, SUBS[i], [col(2)[i], col(3)[i]], i === 3]), ['مساعدة المبرمج', 'لمرة وحدة، اختياري', [null, 25]]],
    incl: ['عن بعد: شغل محلك من البيت', 'عن بعد: لحظة بلحظة ومشفّر', 'الموقع: المواد والأسعار لحالها', 'الموقع: الطلبات بتصير فواتير'],
  },
];

const AGENT_BOARDS = BOARDS.slice(0, 3).map((bd) => ({ ...bd, name: bd.name.replace('Wazn-SYP-', 'Wazn-SYP-Agents-'), badge: 'للوكلاء ونقاط البيع', sub: 'أسعار الوكيل',
  lead: 'بتاخد الرخصة بنص سعرها، وبتبيعها للزبون بالسعر الرسمي، والنص التاني ربحك.',
  incl: ['النص بالنص: نص السعر ربحك', 'لوحة خاصة فيك تفعّل منها زباينك', 'رصيدك بيضل لحد ما تبيعو', 'فيديوهات وتدريب ببلاش', 'دعم فني إلك ولزباينك', 'الرخصة على جهازين'] }));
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
h1 span { color: var(--g2); font-size: 40px; }
.lead { font-size: 26px; font-weight: 600; color: var(--muted); margin-top: 8px; }
.tbl { margin-top: 16px; background: #fff; border-radius: 34px; box-shadow: 0 30px 60px -34px rgba(6,50,40,.45); overflow: hidden; }
.hd, .r { display: grid; grid-template-columns: ${AGENT ? '1.15fr 1fr 1fr 1fr' : bd.cols ? '1fr 1.05fr 1.05fr' : '1.3fr 1fr'}; align-items: center; }
.hd div:not(:first-child) { text-align: center; }
.r .p.s { font-size: ${AGENT ? 32 : 46}px; }
.r .p.k { color: #b26a12; }
.r .p.m { font-size: 40px; } .r .p.m em { display: block; margin: -6px 0 0; font-size: 19px; }
.hd { background: linear-gradient(150deg, #16a283, #0f6e5c 70%); color: #fff; padding: 14px 38px; font-size: 30px; font-weight: 900; }
.hd div:last-child { text-align: center; }
.r { padding: ${bd.rows.length > 5 ? 4 : 8}px 38px; border-bottom: 2px solid var(--line); }
.r:last-child { border-bottom: 0; }
.r b { font-size: 33px; font-weight: 900; } .r small { display: block; font-size: 19px; line-height: 1.2; color: var(--muted); font-weight: 600; }
.r .p { text-align: center; font-size: 46px; font-weight: 900; color: var(--g); direction: ltr; }
.r .p em { font-style: normal; font-size: 24px; font-weight: 800; color: var(--muted); margin-left: 8px; }
.r.best { background: #fff8ea; } .r.best .p { color: #b26a12; }
.incl { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 24px; margin-top: 14px; }
.incl div { font-size: 23px; font-weight: 700; display: flex; align-items: center; gap: 10px; }
.incl i { width: 32px; height: 32px; border-radius: 50%; background: var(--soft); display: grid; place-items: center; flex: none; font-style: normal; color: var(--g); font-weight: 900; font-size: 19px; }
.note { margin-top: 8px; font-size: 20px; color: var(--muted); font-weight: 600; }
.foot { margin-top: auto; padding: 14px 0 22px; display: flex; justify-content: space-between; align-items: center; border-top: 2px dashed #c9ddd6; }
.foot .site { font-size: 32px; font-weight: 900; color: var(--g); direction: ltr; }
.foot .wa { text-align: left; font-size: 22px; font-weight: 700; color: var(--muted); }
.foot .wa b { display: block; font-size: 27px; color: var(--ink); direction: ltr; }
</style></head><body><div class="wrap">
<div class="top"><div class="brand"><img src="logo.png" alt=""><div><b>وزن</b><small>برنامج المحاسبة وإدارة المحلات</small></div></div><div class="badge">${bd.badge}</div></div>
<h1><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[bd.icon]}</svg>${bd.title} <span>${bd.sub}</span></h1>
<p class="lead">${bd.lead}</p>
<div class="tbl"><div class="hd"${AGENT ? ' style="font-size:25px;padding:14px 26px"' : ''}>${AGENT ? '<div>المدة</div><div>سعر الوكيل</div><div>للزبون</div><div>ربحك</div></div>' : bd.cols ? bd.cols.map((c) => `<div>${c}</div>`).join('') + '</div>' : '<div>المدة</div><div>السعر</div></div>'}
${bd.rows.map(([n, s, usd, best]) => `<div class="r${best ? ' best' : ''}"><div><b>${n}</b>${s ? `<small>${s}</small>` : ''}</div>${bd.cols ? usd.map((u) => `<div class="p m">${u == null ? '<span style="color:#b9c9c3">—</span>' : `${syp(u)}<em>ل.س</em>`}</div>`).join('') : AGENT ? `<div class="p s">${syp(usd / 2)}</div><div class="p s" style="color:var(--muted)">${syp(usd)}</div><div class="p s k">${(sypN(usd) - sypN(usd / 2)).toLocaleString('en-US')}</div>` : `<div class="p">${syp(usd)}<em>ل.س</em></div>`}</div>`).join('\n')}
</div>
<div class="incl">${bd.incl.map((x) => `<div><i>✓</i>${x}</div>`).join('')}</div>
<p class="note">${AGENT ? 'الأسعار بالليرة السورية الجديدة. البيع للزبون بالسعر الرسمي بالضبط، لا أغلى ولا أرخص.' : 'الأسعار بالليرة السورية الجديدة.'}</p>
<div class="foot"><div class="site">waznsy.com</div><div class="wa">للاشتراك والتفعيل (واتساب)<b>+963 968 037 609</b><b>+963 980 072 891</b></div></div>
</div></body></html>`;

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--allow-file-access-from-files'] });
for (const bd of AGENT ? AGENT_BOARDS : COMBO ? COMBO_BOARDS : BOARDS) {
  const file = path.join(here, `_${bd.name}.html`);
  fs.writeFileSync(file, html(bd));
  const p = await b.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 2 });
  await p.goto(`file://${file}`);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  const over = await p.evaluate(() => document.querySelector('.foot').getBoundingClientRect().bottom > 1350 || [...document.querySelectorAll('.r > div, .hd > div')].some((e) => e.scrollWidth > e.clientWidth + 1));
  if (over) console.log('WARNING: overflows', bd.name);
  await p.screenshot({ path: path.join(out, `${bd.name}.png`), clip: { x: 0, y: 0, width: 1080, height: 1350 } });
  await p.pdf({ path: path.join(out, `${bd.name}.pdf`), width: '1080px', height: '1350px', printBackground: true, pageRanges: '1' });
  await p.close();
  fs.unlinkSync(file);
  console.log(bd.name, bd.rows.map((r) => `${r[0]}=${AGENT ? syp(r[2] / 2) + '/' : ''}${[].concat(r[2]).map((u) => u == null ? '-' : syp(u)).join('/')}`).join(' | '));
}
await b.close();
