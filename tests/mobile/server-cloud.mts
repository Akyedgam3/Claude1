// وزن سحابي: متصفحين بيدخلوا بنفس الشركة على السيرفر، واحد بيبيع والتاني بيشوف الفاتورة (نسخة الويب).
// المتطلبات: MIZAN_TEST_BUILD=1 npm run build:web ، سيرفر لـ web-dist على 8791 ، وcd cloud-svc && npx wrangler dev --port 8799 --var CREATE_KEY:dev
// npx tsx tests/mobile/server-cloud.mts
import { chromium } from '@playwright/test';
const WEB = 'http://127.0.0.1:8791', SRV = 'http://127.0.0.1:8799', REAL = 'https://wazn-cloud.wazn.workers.dev';
const co = 'shop' + Date.now().toString(36);
const mk = await fetch(`${SRV}/api/c/${co}/create`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Create-Key': 'dev' }, body: JSON.stringify({ name: 'محل سحابي تجربة', activity: 'supermarket', baseCurrency: 'USD', owner: { username: 'owner', displayName: 'المالك', password: 'secret1' } }) });
console.log('create', mk.status);
const call = async (op: string, body: object) => (await (await fetch(`${SRV}/api/c/${co}/${op}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()) as any;
const tok = (await call('login', { username: 'owner', password: 'secret1' })).token;
await call('call', { token: tok, method: 'saveItem', args: [{ id: 'x', code: 'X1', name: 'مادة تجربة', kind: 'stock', unit: 'قطعة', price: 5, priceCurrency: 'USD' }] });
await call('call', { token: tok, method: 'adjustStock', args: [{ kind: 'opening', date: '2026-12-01', lines: [{ itemId: 'x', qty: 50, unitCost: 3 }] }] });
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const errs: string[] = [];
const phone = async () => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.route(`${REAL}/**`, async (route) => { const u = route.request().url().replace(REAL, SRV); const r = await route.fetch({ url: u }); await route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } }); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  await p.addInitScript(() => localStorage.setItem('mizan.tour.off', '1'));
  await p.goto(WEB + '/index.html');
  return p;
};
const login = async (p: any) => {
  await p.getByRole('heading', { name: 'دخول وزن السحابي' }).waitFor({ timeout: 20000 });
  await p.locator('input[name=company]').fill(co);
  await p.locator('input[name=username]').fill('owner');
  await p.locator('input[name=password]').fill('secret1');
  await p.locator('.server-login button[type=submit]').click();
  await p.locator('.bottom-nav').waitFor({ timeout: 20000 });
};
const A = await phone(); await login(A);
await A.screenshot({ path: '/tmp/srv-A-home.png' });
const B = await phone(); await login(B);
// A بيبيع
await A.locator('.bottom-nav button', { hasText: 'البيع' }).click();
await A.locator('.pos-item').first().click();
if (await A.locator('.m-cart-bar').isVisible()) await A.locator('.m-cart-bar').click();
await A.getByRole('button', { name: 'دفع نقداً' }).click();
await A.waitForTimeout(1000);
const count = async (p: any) => { if (await p.locator('.mobile-bar .menu').isVisible()) await p.locator('.mobile-bar .menu').click(); await p.locator('.sidebar nav button', { hasText: 'سجل الفواتير' }).first().click(); await p.waitForTimeout(700); return p.locator('table.table tbody tr').count(); };
const na = await count(A);
await B.waitForTimeout(4500); // دورة التحديث
const nb = await count(B);
console.log('invoices A,B =', na, nb);
await B.screenshot({ path: '/tmp/srv-B-invoices.png' });
// دخول غلط
const C = await phone();
await C.getByRole('heading', { name: 'دخول وزن السحابي' }).waitFor();
await C.locator('input[name=company]').fill(co); await C.locator('input[name=username]').fill('owner'); await C.locator('input[name=password]').fill('bad');
await C.locator('.server-login button[type=submit]').click();
await C.waitForTimeout(1200);
console.log('wrong password stays on login:', await C.getByRole('heading', { name: 'دخول وزن السحابي' }).isVisible());
console.log(JSON.stringify(errs));
if (!(na >= 1 && nb === na)) process.exitCode = 1;
await b.close();
