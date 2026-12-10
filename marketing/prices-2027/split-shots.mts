// لقطات وزن السحابي للبوسترات. المتطلبات: web-dist على 8791 + cloud-svc محلي 8799 (CREATE_KEY=dev). npx tsx marketing/prices-2027/svc-shots.mts
import { chromium } from '@playwright/test';
const WEB = 'http://127.0.0.1:8791', SRV = 'http://127.0.0.1:8799', REAL = 'https://wazn-cloud.wazn.workers.dev';
const OUT = 'marketing/prices-2027/cloud-shots/';
const co = 'salam-shop3';
const post = async (op: string, body: object, h: Record<string, string> = {}) => (await (await fetch(`${SRV}/api/c/${co}/${op}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(body) })).json()) as any;
await post('create', { name: 'محل السلام', activity: 'supermarket', baseCurrency: 'USD', owner: { username: 'owner', displayName: 'المالك', password: 'secret1' } }, { 'X-Create-Key': 'dev' });
const tok = (await post('login', { username: 'owner', password: 'secret1' })).token;
const call = (m: string, a: unknown[]) => post('call', { token: tok, method: m, args: a });
const items = [['شوكولا حليب', 3], ['علكة فواكه', 1], ['حلوى جيلي', 2], ['بسكويت', 1.5], ['عصير', 2.5], ['مياه', 0.5]];
for (const [i, [n, pr]] of items.entries()) {
  await call('saveItem', [{ id: 'i' + i, code: 'C' + (i + 1), name: n, kind: 'stock', unit: 'قطعة', price: Number(pr) * 100, priceCurrency: 'USD' }]);
  await call('adjustStock', [{ kind: 'opening', date: '2026-12-01', lines: [{ itemId: 'i' + i, qty: 200, unitCost: Number(pr) * 60 }] }]);
}

await call('saveAccount', [{ id: '1111', name: 'شام كاش', type: 'asset', parentId: '11', isGroup: false, currency: 'USD' }]);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.route(`${REAL}/**`, async (route) => { const u = route.request().url().replace(REAL, SRV); const r = await route.fetch({ url: u }); await route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } }); });
const p = await ctx.newPage();
await p.addInitScript(() => localStorage.setItem('mizan.tour.off', '1'));
await p.goto(WEB + '/index.html');
await p.getByRole('heading', { name: 'دخول وزن السحابي' }).waitFor({ timeout: 20000 });
await p.locator('input[name=company]').fill(co);
await p.locator('input[name=username]').fill('owner');
await p.locator('input[name=password]').fill('secret1');
await p.locator('.server-login button[type=submit]').click();
await p.locator('.bottom-nav').waitFor({ timeout: 20000 });
await p.waitForTimeout(1500);
await p.locator('.bottom-nav button', { hasText: 'البيع' }).click();
await p.waitForTimeout(800);
for (let i = 0; i < 4; i++) await p.locator('.pos-item').nth(i).click();
if (await p.locator('.m-cart-bar').isVisible()) await p.locator('.m-cart-bar').click();
await p.waitForTimeout(600);
await p.locator('select[aria-label="جزء من صندوق تاني"]').selectOption({ label: 'جزء من شام كاش' });
await p.locator('input[aria-label="مبلغ الصندوق التاني"]').fill('2');
await p.waitForTimeout(500);
await p.evaluate(() => { document.querySelectorAll('*').forEach((e) => { const h = e as HTMLElement; if (h.scrollHeight > h.clientHeight + 40 && getComputedStyle(h).overflowY !== 'visible') h.scrollTop = h.scrollHeight; }); });
await p.waitForTimeout(400);
await p.screenshot({ path: OUT + 'split-pos.png' });
await b.close();
