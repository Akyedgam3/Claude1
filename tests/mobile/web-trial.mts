// الآيفون (ويب): «استعمل وزن على هالجوال» ← «جرّب 7 أيام» (الرقم إجباري) ← الشركة. اللوحة وهمية (route).
// التشغيل: MIZAN_TEST_BUILD=1 WAZN_WEB=1 npx vite build -c vite.mobile.config.ts && سيرفر لـ web-dist على 8791
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { issueLicense } from '../../src/license/license';
const devKey = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const S = process.argv[2] ?? '/tmp';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
const errs: string[] = [];
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
type Sent = { machineIds: string[]; name?: string; phone?: string; platform?: string };
let sent = null as Sent | null;
await p.route('**/api/trial', async (r) => {
  if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' } });
  sent = JSON.parse(r.request().postData() ?? '{}');
  const key = issueLicense({ customer: 'نسخة تجريبية', machineId: sent!.machineIds[0]!, plan: 'monthly', expiresAt: new Date(Date.now() + 7 * 864e5) }, devKey);
  return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ key }) });
});
await p.route('**/api/contacts', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"team":[],"agents":[]}' }));
await p.addInitScript(() => (localStorage.setItem('mizan.tour.off', '1'), localStorage.setItem('wazn.testRedeem', 'https://wazn-panel.wazn.workers.dev/api/redeem')));
await p.goto('http://127.0.0.1:8791/index.html');
await p.getByText('جرّبو 7 أيام ببلاش').waitFor({ timeout: 20000 });
await p.getByRole('button', { name: 'استعمل وزن على هالجوال' }).click();
const card = p.locator('.trial-card');
await card.waitFor({ timeout: 20000 });
await p.screenshot({ path: `${S}/web-trial-1.png` });
await card.locator('input[aria-label="اسم المحل"]').fill('محل التجربة');
if (await card.getByRole('button', { name: 'ابدأ التجربة المجانية' }).isEnabled()) throw new Error('الزر لازم يكون موقّف بلا رقم');
await card.locator('input[aria-label="رقم الموبايل"]').fill('0933123456');
await card.getByRole('button', { name: 'ابدأ التجربة المجانية' }).click();
await p.getByText('شركة جديدة').first().waitFor({ timeout: 20000 }).catch(async (e) => { await p.screenshot({ path: `${S}/web-trial-fail.png` }); console.log(errs, sent); throw e; });
await p.screenshot({ path: `${S}/web-trial-2.png` });
const got = sent as Sent | null;
if (!got || got.phone !== '0933123456' || got.name !== 'محل التجربة') throw new Error('الطلب ما وصل صح: ' + JSON.stringify(sent));
console.log(JSON.stringify({ sent, errs }));
await b.close();
