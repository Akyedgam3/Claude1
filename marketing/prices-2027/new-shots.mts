// لقطات ميزات 2.0.57 للبوسترات (الخصم بالنسبة، بحث القيود، يومية الصندوق). web-dist على 8791 + cloud-svc 8799.
import { chromium } from '@playwright/test';
const WEB = 'http://127.0.0.1:8791', SRV = 'http://127.0.0.1:8799', REAL = 'https://wazn-cloud.wazn.workers.dev';
const OUT = 'marketing/prices-2027/cloud-shots/';
const co = 'nour-shop' + Date.now().toString(36).slice(-4);
const post = async (op: string, body: object, h: Record<string, string> = {}) => (await (await fetch(`${SRV}/api/c/${co}/${op}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(body) })).json()) as any;
await post('create', { name: 'محل النور', activity: 'supermarket', baseCurrency: 'USD', owner: { username: 'owner', displayName: 'المالك', password: 'secret1' } }, { 'X-Create-Key': 'dev' });
const tok = (await post('login', { username: 'owner', password: 'secret1' })).token;
const call = async (m: string, a: unknown[]) => { const r = await post('call', { token: tok, method: m, args: a }); if (r?.error) console.log(m, r.error); return r; };
const items = [['زيت دوار الشمس', 12], ['رز بسمتي', 8], ['سكر', 5], ['شاي', 6.5]];
for (const [i, [n, pr]] of items.entries()) {
  await call('saveItem', [{ id: 'i' + i, code: 'C' + (i + 1), name: n, kind: 'stock', unit: 'قطعة', price: Number(pr) * 100, priceCurrency: 'USD' }]);
  await call('adjustStock', [{ kind: 'opening', date: '2026-12-01', lines: [{ itemId: 'i' + i, qty: 200, unitCost: Number(pr) * 70 }] }]);
}
const people = [['c1', 'customer', 'أبو أحمد'], ['c2', 'customer', 'محل الأمانة'], ['s1', 'supplier', 'شركة الريان'], ['c3', 'customer', 'سامر الحلبي']];
for (const [id, kind, name] of people) await call('saveParty', [{ id, kind, name }]);
const d = new Date().toISOString().slice(0, 10);
await call('postVoucher', [{ kind: 'receipt', date: d, amount: 15000, currency: 'USD', partyId: 'c1', memo: 'دفعة من الحساب' }]);
await call('postVoucher', [{ kind: 'receipt', date: d, amount: 8000, currency: 'USD', partyId: 'c2', memo: 'تسديد فاتورة' }]);
await call('postVoucher', [{ kind: 'payment', date: d, amount: 22000, currency: 'USD', partyId: 's1', memo: 'دفعة للمورد' }]);
await call('postVoucher', [{ kind: 'receipt', date: d, amount: 4500, currency: 'USD', partyId: 'c3', memo: 'دفعة' }]);
await call('postVoucher', [{ kind: 'receipt', date: d, amount: 3000, currency: 'USD', partyId: 'c1', memo: 'باقي الحساب' }]);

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
const bottom = async () => { await p.evaluate(() => { document.querySelectorAll('*').forEach((e) => { const h = e as HTMLElement; if (h.scrollHeight > h.clientHeight + 40 && getComputedStyle(h).overflowY !== 'visible') h.scrollTop = h.scrollHeight; }); }); await p.waitForTimeout(400); };
const go = async (label: string) => {
  await p.locator('.bottom-nav button', { hasText: 'المزيد' }).click();
  await p.waitForTimeout(500);
  await p.locator('nav button, aside button, .sidebar button').filter({ hasText: new RegExp('^\\s*' + label + '\\s*$') }).first().click();
  await p.waitForTimeout(900);
};
// 1) الخصم
await p.locator('.bottom-nav button', { hasText: 'البيع' }).click();
await p.waitForTimeout(800);
for (let i = 0; i < 3; i++) await p.locator('.pos-item').nth(i).click();
if (await p.locator('.m-cart-bar').isVisible()) await p.locator('.m-cart-bar').click();
await p.waitForTimeout(600);
await p.locator('.disc-pair input').nth(1).fill('10');
await p.locator('.disc-pair input').nth(1).blur();
await bottom();
await p.screenshot({ path: OUT + 'new-discount.png' });
// 2) بحث القيود
await go('القيود اليومية');
const s = p.locator('input[placeholder^="بحث"]').first();
await s.fill('أبو أحمد');
await p.waitForTimeout(800);
await s.evaluate((e) => e.scrollIntoView({ block: 'start' }));
await p.evaluate(() => window.scrollBy(0, -70));
await p.waitForTimeout(400);
await p.screenshot({ path: OUT + 'new-journal.png' });
// 3) يومية الصندوق
await go('يومية الصندوق');
const sel = p.locator('select').first();
const opt = await sel.locator('option').evaluateAll((os) => os.map((o) => [(o as HTMLOptionElement).value, o.textContent]));
const usd = opt.find((o) => /دولار|USD|\$/.test(String(o[1])));
if (usd) await sel.selectOption(String(usd[0]));
await p.waitForTimeout(800);
await p.getByText(/الحركات المسجّلة/).first().evaluate((e) => e.scrollIntoView({ block: 'start' }));
await p.evaluate(() => window.scrollBy(0, -80));
await p.waitForTimeout(400);
await p.screenshot({ path: OUT + 'new-cashjournal.png' });
await b.close();
