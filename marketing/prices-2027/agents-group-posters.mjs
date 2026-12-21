// بوسترات قروب «وزن — الوكلاء ونقاط البيع»: ترحيب، فكرة «جيب زبون وخود ربحك»، وقائمة الوكلاء.
// الوكلاء من /api/contacts باللوحة (أو agents-list.json إذا ما في نت). node marketing/prices-2027/agents-group-posters.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'out');
fs.mkdirSync(out, { recursive: true });

const fixCity = (c) => c.replace(/^غزاز$/, 'عزاز').replace(/^ادلب/, 'إدلب').replace('منطقه', 'منطقة').replace(/ب(\d)/, 'بـ $1');
const fmtPhone = (p) => { const d = p.replace(/\D/g, ''); return p.startsWith('+') ? p : d.length === 10 ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : p; };
let agents;
try {
  const r = await fetch('https://wazn-panel.wazn.workers.dev/api/contacts');
  agents = (await r.json()).agents.map((a) => ({ name: a.name.replace(/\s*\.$/, '').replace('التجاريه', 'التجارية'), city: fixCity(a.city), phone: fmtPhone(a.phone) }));
} catch {
  agents = JSON.parse(fs.readFileSync(path.join(here, 'agents-list.json'), 'utf8'));
}

const head = (badge) => `<div class="top"><div class="brand"><img src="logo.png" alt=""><div><b>وزن</b><small>برنامج المحاسبة وإدارة المحلات</small></div></div><div class="badge">${badge}</div></div>`;
const foot = `<div class="foot"><div class="site">waznsy.com</div><div class="wa">فريق وزن (واتساب)<b>+963 968 037 609</b><b>+963 980 072 891</b></div></div>`;
const CSS = `
html, body { width: 1080px; height: 1350px; overflow: hidden; }
body { background: radial-gradient(900px 700px at 100% -5%, rgba(95,224,191,.35), transparent 60%), radial-gradient(800px 600px at -10% 105%, rgba(233,168,76,.22), transparent 60%), linear-gradient(165deg, #fbfdfc, #eef5f1 60%, #e4f0ea); }
.wrap { padding: 40px 64px 0; height: 100%; display: flex; flex-direction: column; }
.wrap > * { flex-shrink: 0; }
.top { display: flex; justify-content: space-between; align-items: center; }
.brand img { width: 84px; height: 84px; } .brand b { font-size: 46px; } .brand small { font-size: 21px; }
.badge { font-size: 24px; font-weight: 800; color: var(--g); background: #fff; border: 2px solid #bfe3d8; border-radius: 999px; padding: 8px 24px; }
h1 { font-size: 64px; font-weight: 900; line-height: 1.2; margin-top: 30px; }
h1 em { font-style: normal; color: var(--g2); }
.lead { font-size: 29px; font-weight: 700; color: var(--muted); margin-top: 10px; line-height: 1.5; }
.card { background: #fff; border-radius: 30px; box-shadow: 0 30px 60px -34px rgba(6,50,40,.45); }
.foot { margin-top: auto; padding: 14px 0 22px; display: flex; justify-content: space-between; align-items: center; border-top: 2px dashed #c9ddd6; }
.foot .site { font-size: 32px; font-weight: 900; color: var(--g); direction: ltr; }
.foot .wa { text-align: left; font-size: 22px; font-weight: 700; color: var(--muted); }
.foot .wa b { display: block; font-size: 27px; color: var(--ink); direction: ltr; }
.steps { margin-top: 34px; display: grid; gap: 22px; }
.step { display: flex; gap: 22px; align-items: center; padding: 28px 28px; }
.step .n { width: 70px; height: 70px; border-radius: 22px; background: linear-gradient(150deg, #16a283, #0f6e5c); color: #fff; font-size: 38px; font-weight: 900; display: grid; place-items: center; flex: none; }
.step b { display: block; font-size: 31px; font-weight: 900; }
.step span { display: block; font-size: 23px; font-weight: 600; color: var(--muted); line-height: 1.45; }
.hl { margin-top: 30px; background: #fff8ea; border: 2px solid #f3d9a8; border-radius: 26px; padding: 18px 28px; font-size: 26px; font-weight: 800; color: #8a5208; line-height: 1.5; }
.grid { margin-top: 34px; display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.grid .card { padding: 30px 28px; }
.grid b { margin-top: 14px !important; }
.grid i { font-style: normal; width: 60px; height: 60px; border-radius: 18px; background: linear-gradient(150deg, #16a283, #0f6e5c); color: #fff; font-size: 32px; font-weight: 900; display: grid; place-items: center; }
.grid b { display: block; font-size: 29px; font-weight: 900; margin-top: 4px; }
.grid span { display: block; font-size: 22px; font-weight: 600; color: var(--muted); line-height: 1.45; }
.list { margin-top: 26px; display: grid; gap: 14px; }
.ag { display: grid; grid-template-columns: 64px 1fr auto; gap: 18px; align-items: center; padding: 14px 24px; }
.ag .n { width: 56px; height: 56px; border-radius: 18px; background: var(--soft); color: var(--g); font-size: 28px; font-weight: 900; display: grid; place-items: center; }
.ag b { display: block; font-size: 30px; font-weight: 900; line-height: 1.2; }
.ag span { display: block; font-size: 21px; font-weight: 700; color: var(--muted); }
.ag .ph { font-size: 29px; font-weight: 900; color: var(--g); direction: ltr; white-space: nowrap; }
.ag .pt { display: inline-block; font-size: 17px; font-weight: 800; color: #8a5208; background: #fff1d6; border-radius: 999px; padding: 1px 12px; margin-right: 8px; vertical-align: middle; }
`;

const POSTERS = [
  {
    name: 'Wazn-Group-Welcome',
    body: `${head('قروب الوكلاء ونقاط البيع')}
<h1>أهلاً فيكن<br>بعيلة <em>وزن</em></h1>
<p class="lead">كل وكلاء ونقاط بيع وزن بمكان واحد. منشتغل سوا، ومنكبر سوا.</p>
<div class="grid">
<div class="card"><i>1</i><b>إعلانات جاهزة</b><span>بوسترات وفيديوهات تنشرها عصفحتك وحالاتك</span></div>
<div class="card"><i>2</i><b>تحديثات أول بأول</b><span>كل ميزة جديدة بتعرفها قبل زباينك</span></div>
<div class="card"><i>3</i><b>دعم سريع</b><span>أي سؤال أو مشكلة عند زبونك منحلها سوا</span></div>
<div class="card"><i>4</i><b>صوتكم مسموع</b><span>أي ميزة بيطلبها زبون منضيفها بالتحديثات</span></div>
</div>
<div class="hl">البيع للزبون بالسعر الرسمي بالضبط، لا أغلى ولا أرخص. هاد الشي بيحميكم كلكم.</div>
${foot}`,
  },
  {
    name: 'Wazn-Group-Refer',
    body: `${head('فكرة التسويق الجديدة')}
<h1>جيب زبون<br><em>وخود ربحك</em></h1>
<p class="lead">الزبون بيصدّق اللي بيعرفو أكتر من أي إعلان.</p>
<div class="steps">
<div class="card step"><div class="n">1</div><div><b>اعمل حولك مسوّقين</b><span>صحابك، موظفين المحلات، فنيين الصيانة، أي حدا بيدخل عالمحلات.</span></div></div>
<div class="card step"><div class="n">2</div><div><b>المسوّق بيجيب الزبون</b><span>وما بياخد شي إلا إذا الزبون اشترى. مثلاً 10$ عن كل رخصة سنوية من ربحك.</span></div></div>
<div class="card step"><div class="n">3</div><div><b>أنت بتفعّل من لوحتك</b><span>النص بالنص متل ما هو. ربحك بالرخصة بيقل شوي، والمبيعات بتزيد كتير.</span></div></div>
<div class="card step"><div class="n">4</div><div><b>ونحنا منعمل إعلانات ممولة</b><span>بكل محافظة، وكل زبون بيتواصل معنا منحوّلو عأقرب وكيل.</span></div></div>
</div>
${foot}`,
  },
  {
    name: 'Wazn-Group-Agents',
    body: `${head('وكلاء ونقاط بيع وزن')}
<h1 style="font-size:56px;margin-top:22px">وكلاؤنا <em>بالمحافظات</em></h1>
<p class="lead" style="font-size:25px">اشتري وزن وفعّلو من أقرب وكيل إلك.</p>
<div class="list">${agents.map((a, i) => `<div class="card ag"><div class="n">${i + 1}</div><div><b>${a.name}${/digital world/i.test(a.name) || a.kind === 'point' ? '<span class="pt">نقطة بيع</span>' : ''}</b><span>${a.city.replace(/\s*·\s*نقطة بيع/, '')}</span></div><div class="ph">${a.phone}</div></div>`).join('')}</div>
${foot}`,
  },
];

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--allow-file-access-from-files'] });
for (const ps of POSTERS) {
  const file = path.join(here, `_${ps.name}.html`);
  fs.writeFileSync(file, `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><link rel="stylesheet" href="common.css"><style>${CSS}</style></head><body><div class="wrap">${ps.body}</div></body></html>`);
  const p = await b.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 2 });
  await p.goto(`file://${file}`);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  const over = await p.evaluate(() => { const f = document.querySelector('.foot'); const prev = f.previousElementSibling; return f.getBoundingClientRect().bottom > 1350 || prev.getBoundingClientRect().bottom > f.getBoundingClientRect().top - 8; });
  if (over) console.log('WARNING: overflows', ps.name);
  await p.screenshot({ path: path.join(out, `${ps.name}.png`), clip: { x: 0, y: 0, width: 1080, height: 1350 } });
  await p.close();
  fs.unlinkSync(file);
  console.log(ps.name);
}
await b.close();
