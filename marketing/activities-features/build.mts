// ملف «ميزات وزن لكل اختصاص» (PDF) من بيانات الأنشطة نفسها بالبرنامج.
// npx tsx marketing/activities-features/build.mts
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ACTIVITIES, FEATURE_INFO, MORE_GROUPS, type Activity } from '../../src/core';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));

// نفس الأقسام يلي بنافذة اختيار النشاط (ActivityPicker.tsx)
const BASE: { id: string; title: string; ids: Activity[] }[] = [
  { id: 'retail', title: 'بيع بالتجزئة', ids: ['general', 'supermarket', 'clothing', 'perfumes', 'cosmetics', 'printshop', 'books', 'toys', 'baby', 'hardware', 'cleaning', 'gold', 'watches', 'optics', 'pets', 'flowers'] },
  { id: 'food', title: 'أغذية ومطاعم', ids: ['restaurant', 'cafe', 'catering', 'bakery', 'sweets', 'butcher', 'fish', 'dairy', 'grains', 'roastery', 'foodstuff', 'poultry', 'water'] },
  { id: 'tech', title: 'تقنية وكهرباء', ids: ['mobile', 'mobile-accessories', 'appliances', 'electrical', 'solar'] },
  { id: 'auto', title: 'سيارات ومحروقات', ids: ['auto', 'bikes', 'carwash', 'rental', 'fuel'] },
  { id: 'health', title: 'صحة وجمال', ids: ['pharmacy', 'pharmacydealers', 'clinic', 'gym'] },
  { id: 'build', title: 'بناء وصناعة', ids: ['building', 'paints', 'furniture', 'gypsum', 'stone', 'woodmill', 'contractor', 'agri'] },
  { id: 'services', title: 'خدمات ومكاتب', ids: ['tailor', 'weddinghall', 'hotel', 'exchange', 'travel', 'realestate', 'school'] },
  { id: 'trade', title: 'جملة ونقل', ids: ['wholesale', 'customs'] },
];
const groups = BASE.map((g) => ({ ...g, ids: [...g.ids, ...((MORE_GROUPS as Record<string, Activity[]>)[g.id] ?? [])].filter((id) => ACTIVITIES[id] && !ACTIVITIES[id].retired) }));
const total = new Set(groups.flatMap((g) => g.ids)).size;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const COMMON = [
  ['فواتير', 'بيع وشراء ومرتجعات وعروض أسعار، طباعة A4 وA5 وإيصال حراري، وإرسال عالواتساب'],
  ['المخزون', 'كميات لحظية، أكتر من مستودع وتحويل بيناتهن، جرد، تالف، وتنبيه بالنواقص'],
  ['الزباين والموردين', 'ديون وكشوف حساب، تاريخ استحقاق، أعمار الديون، وتذكير عالواتساب'],
  ['الصناديق والعملات', 'ليرة ودولار وأي عملة، سعر صرف يومي، سندات قبض ودفع، وصرف بين الصناديق'],
  ['الأرباح والتقارير', 'ربح كل فاتورة وكل يوم، قائمة دخل، ميزان مراجعة، لوحة إدارة بالرسوم'],
  ['المستخدمين', 'صلاحيات لكل موظف (حتى إخفاء سعر الشراء والأرباح)، وسجل لكل عملية'],
  ['أكتر من جهاز', 'كمبيوتر وجوال أندرويد وآيفون، شبكة بالمحل، واتصال عن بعد من البيت'],
  ['بيانات محمية', 'شغّال بدون إنترنت، بيانات مشفّرة، نسخ احتياطي تلقائي وعلى Google Drive'],
  ['استيراد سهل', 'المواد من Excel أو نشرة أسعار PDF أو من برنامج تاني'],
  ['المساعد الذكي', 'بتسألو بالشامي «كيف الشغل اليوم؟» «مين أكتر واحد عليه دين؟» وبيجاوبك'],
];

const card = (id: Activity) => {
  const a = ACTIVITIES[id];
  const feats = a.features.map((f) => FEATURE_INFO[f]?.name).filter(Boolean) as string[];
  return `<div class="act"><div class="hd"><i style="background:${a.color}"></i><b>${esc(a.name)}</b></div><p>${esc(a.description)}</p>${feats.length ? `<div class="tags">${feats.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}</div>`;
};

const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>
@font-face { font-family: A; src: url(alexandria-arabic-wght-normal.woff2); font-weight: 100 900; unicode-range: U+0600-06FF, U+0750-077F, U+FB50-FDFF, U+FE70-FEFF, U+200C-200F; }
@font-face { font-family: A; src: url(alexandria-latin-wght-normal.woff2); font-weight: 100 900; }
@page { size: A4; margin: 14mm 12mm 16mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: A, sans-serif; color: #0b2a24; font-size: 10.5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.cover { height: 265mm; display: flex; flex-direction: column; border-radius: 18px; padding: 16mm 14mm; background: linear-gradient(158deg, #f6fbf8 0%, #e2f0e9 100%); position: relative; overflow: hidden; break-after: page; }
.cover::before { content: ''; position: absolute; width: 140mm; height: 140mm; left: -50mm; bottom: -40mm; border-radius: 50%; background: radial-gradient(closest-side, rgba(255,216,134,.55), transparent); }
.brand { display: flex; align-items: center; gap: 12px; }
.brand img { width: 56px; height: 56px; border-radius: 15px; }
.brand b { font-size: 26pt; font-weight: 900; display: block; line-height: 1; }
.brand small { color: #14957c; font-weight: 600; font-size: 11pt; }
.cover h1 { margin-top: 18mm; font-size: 34pt; font-weight: 900; line-height: 1.2; }
.cover h1 em { font-style: normal; color: #fff; background: linear-gradient(135deg, #e7b75a, #c48a22); padding: 0 10px; border-radius: 12px; }
.cover .lead { margin-top: 6mm; font-size: 14pt; color: #3b5c54; line-height: 1.6; max-width: 150mm; }
.stats { display: flex; gap: 10px; margin-top: 10mm; }
.stats div { flex: 1; background: #fff; border-radius: 14px; padding: 12px; text-align: center; box-shadow: 0 10px 24px -16px rgba(6,50,40,.5); }
.stats b { display: block; font-size: 24pt; font-weight: 900; color: #0f7a65; }
.stats span { font-size: 10pt; font-weight: 700; color: #33554d; }
.common { margin-top: 10mm; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; position: relative; }
.common div { background: #fff; border-radius: 12px; padding: 9px 12px; box-shadow: 0 8px 20px -16px rgba(6,50,40,.5); }
.common b { color: #0f7a65; font-size: 11pt; }
.common p { font-size: 9.5pt; color: #3b5c54; margin-top: 2px; line-height: 1.5; }
.cover h3 { margin-top: 10mm; font-size: 14pt; font-weight: 800; position: relative; }
.foot { margin-top: auto; display: flex; justify-content: space-between; align-items: center; background: linear-gradient(135deg, #16a283, #0b5b4b); color: #fff; border-radius: 14px; padding: 12px 18px; position: relative; }
.foot b { font-size: 15pt; } .foot span { direction: ltr; font-weight: 800; font-size: 12pt; }
h2 { font-size: 17pt; font-weight: 900; margin: 2mm 0 4mm; padding: 6px 14px; border-radius: 10px; background: linear-gradient(135deg, #17a587, #0f7a65); color: #fff; break-after: avoid; }
h2 small { font-size: 10pt; font-weight: 600; color: #c9f5e8; margin-right: 8px; }
.sec { break-before: page; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.act { border: 1px solid #dbe9e3; border-radius: 11px; padding: 8px 10px; break-inside: avoid; background: #fbfdfc; }
.act .hd { display: flex; align-items: center; gap: 7px; }
.act i { width: 10px; height: 10px; border-radius: 50%; flex: none; }
.act b { font-size: 11.5pt; font-weight: 800; }
.act p { margin-top: 3px; font-size: 9pt; color: #3b5c54; line-height: 1.55; }
.tags { margin-top: 5px; display: flex; flex-wrap: wrap; gap: 4px; }
.tags span { font-size: 8pt; font-weight: 700; background: #fbecc8; color: #7a5310; border-radius: 6px; padding: 2px 7px; }
.end { break-before: page; }
</style></head><body>
<section class="cover">
  <div class="brand"><img src="icon.png"><div><b>وزن</b><small>برنامج المحاسبة وإدارة المحلات</small></div></div>
  <h1>ميزات وزن<br>لكل <em>اختصاص</em></h1>
  <p class="lead">برنامج واحد بيتجهّز لحالو حسب نوع الشغل: بتختار النشاط، وبيرتّبلك الوحدات والتصنيفات والحسابات والشاشات يلي بتلزمك.</p>
  <div class="stats"><div><b>+${total}</b><span>نوع نشاط</span></div><div><b>+500</b><span>مستخدم</span></div><div><b>بدون نت</b><span>كمبيوتر وجوال</span></div></div>
  <h3>بكل الاختصاصات:</h3>
  <div class="common">${COMMON.map(([t, d]) => `<div><b>${t}</b><p>${d}</p></div>`).join('')}</div>
  <div class="foot"><b>وبالصفحات الجاية: ميزات كل اختصاص لحالو</b><span>waznsy.com</span></div>
</section>
${groups.map((g) => `<section class="sec"><h2>${g.title}<small>${g.ids.length} نشاط</small></h2><div class="grid">${g.ids.map(card).join('')}</div></section>`).join('\n')}
<section class="end"><h2>جرّب وزن ببلاش</h2><div class="common" style="margin-top:4mm"><div><b>7 أيام تجربة</b><p>بكل الميزات، بدون أي دفعة: نزّل البرنامج من waznsy.com واختار نوع نشاطك.</p></div><div><b>تواصل معنا</b><p>واتساب واتصال: <span dir="ltr">0968 037 609</span> · <span dir="ltr">0980 072 891</span></p></div></div></section>
</body></html>`;
fs.writeFileSync(path.join(here, 'src.html'), html);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const p = await b.newPage();
await p.goto(`file://${path.join(here, 'src.html')}`);
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(400);
const out = path.join(here, 'Wazn-Features-By-Activity.pdf');
await p.pdf({ path: out, format: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="width:100%;font-size:8px;color:#7a8f89;text-align:center;font-family:sans-serif">waznsy.com · <span class="pageNumber"></span>/<span class="totalPages"></span></div>' });
await b.close();
console.log('total activities', total, out);
