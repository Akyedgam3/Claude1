// دخول بحساب من نسخة الويب (آيفون): panel على 8789 (wrangler dev) + web-dist على 8791
// التشغيل: MIZAN_TEST_BUILD=1 WAZN_WEB=1 npx vite build -c vite.mobile.config.ts && سيرفر web-dist على 8791 && panel/test/account.mts-like setup
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const PANEL = 'http://127.0.0.1:8789';
const PEM = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const S = process.argv[2] ?? '/tmp';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
// 1) المدير بيجهّز زبون + حساب
const adm = await (await b.newContext()).newPage();
await adm.goto(PANEL);
await adm.locator('input[name=code]').fill('SETUP-1234');
await adm.locator('input[name=username]').fill('owner');
await adm.locator('input[name=password]').fill('StrongPass123');
await adm.getByRole('button', { name: 'إنشاء الحساب' }).click();
await adm.getByText('لوحة المدير').waitFor();
await adm.getByRole('button', { name: 'الإعدادات' }).click();
await adm.locator('#pem').setInputFiles({ name: 'k.pem', mimeType: 'text/plain', buffer: Buffer.from(PEM) });
await adm.locator('.toast', { hasText: 'انحفظ مفتاح التوقيع' }).first().waitFor();
const post = (path: string, body: unknown) => adm.evaluate(async ([p, bd]) => (await (await fetch(p as string, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Wazn': '1' }, body: JSON.stringify(bd) })).json()), [path, body]);
const cust = (await post('/api/customers', { name: 'محل الويب', machineId: '1A2B-3C4D-5E6F-7A8B', plan: 'annual' })) as { id: string };
const acc = (await post(`/api/customers/${cust.id}/account`, { username: 'web.shop', password: 'Secret123' })) as { username: string };
if (acc.username !== 'web.shop') throw new Error('account not created');
// 2) الجوال (ويب) بيدخل بالحساب
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
const errs: string[] = [];
p.on('console', (m) => console.log('console:', m.text().slice(0, 200)));
p.on('requestfailed', (r) => console.log('reqfail:', r.url(), r.failure()?.errorText));
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await p.addInitScript(() => { localStorage.setItem('mizan.tour.off', '1'); localStorage.setItem('wazn.testRedeem', 'https://wazn-panel.wazn.workers.dev/api/redeem'); });
// الـCSP بيسمح بس بنطاق اللوحة الحقيقي: منحوّل الطلب للوحة المحلية
await p.route('https://wazn-panel.wazn.workers.dev/**', async (route) => {
  const req = route.request();
  const r = await fetch(PANEL + new URL(req.url()).pathname, { method: req.method(), headers: { 'Content-Type': 'application/json' }, ...(req.method() === 'POST' ? { body: req.postData() ?? '' } : {}) });
  await route.fulfill({ status: r.status, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }, body: await r.text() });
});
await p.goto('http://127.0.0.1:8791/index.html');
await p.getByRole('button', { name: 'استعمل وزن على هالجوال' }).click();
await p.getByRole('button', { name: 'دخول بحساب' }).click();
await p.screenshot({ path: `${S}/acct-login.png` });
await p.getByLabel('اسم مستخدم الحساب').fill('web.shop');
await p.getByLabel('كلمة سر الحساب').fill('wrongpass');
await p.getByRole('button', { name: 'دخول', exact: true }).click();
await p.getByText('اسم المستخدم أو كلمة السر غلط').waitFor({ timeout: 15000 });
await p.getByLabel('كلمة سر الحساب').fill('Secret123');
await p.getByRole('button', { name: 'دخول', exact: true }).click();
await p.getByText('شركة جديدة').first().waitFor({ timeout: 20000 });
await p.screenshot({ path: `${S}/acct-after.png` });
await b.close();
if (errs.length) { console.error(errs); process.exit(1); }
console.log('كلو تمام');
