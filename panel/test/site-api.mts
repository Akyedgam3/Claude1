// «ربط الموقع (API)» على اللوحة: cd panel && npx wrangler dev --port 8789 --persist-to /tmp/sa ؛ بعدين npx tsx panel/test/site-api.mts
// المدير بيفتح الخدمة ← البرنامج بيسجّل بالمفتاح الطويل ← بيرفع المواد ← الموقع بيقرا وبيبعت طلب ← البرنامج بيسحبه ← الموقع بيشوف «received».
import fs from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env['PANEL_URL'] ?? 'http://127.0.0.1:8789';
const PEM = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const fails: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) fails.push(what); console.log(ok ? '✓' : '✗', what); };
const b = await chromium.launch({ executablePath: process.env['PW_EXE'] ?? '/opt/pw-browsers/chromium' });
const p = await (await b.newContext()).newPage();
p.on('dialog', (d) => d.accept());
const req = (method: string, path: string, token?: string, body?: unknown) =>
  fetch(`${BASE}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }).then(async (r) => ({ status: r.status, cors: r.headers.get('Access-Control-Allow-Origin'), j: (await r.json().catch(() => ({}))) as Record<string, any> }));
const admin = (path: string, body?: unknown) => p.evaluate(async ([u, bd]) => { const r = await fetch(u as string, bd ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Wazn': '1' }, body: JSON.stringify(bd) } : {}); return r.json(); }, [path, body] as const) as Promise<any>;
try {
  await p.goto(BASE);
  await p.locator('input[name=code]').fill('SETUP-1234');
  await p.locator('input[name=username]').fill('owner');
  await p.locator('input[name=password]').fill('StrongPass123');
  await p.getByRole('button', { name: 'إنشاء الحساب' }).click();
  await p.getByText('لوحة المدير').waitFor();
  await p.getByRole('button', { name: 'الإعدادات' }).click();
  await p.locator('#pem').setInputFiles({ name: 'k.pem', mimeType: 'text/plain', buffer: Buffer.from(PEM) });
  await p.locator('.toast', { hasText: 'انحفظ مفتاح التوقيع' }).first().waitFor();
  const made = await admin('/api/customers', { name: 'متجر العبار', machineId: '1A2B-3C4D-5E6F-7A8B', plan: 'annual' });
  const c = made.customer ?? made;
  check(c.id && c.key, 'customer created');

  let r = await req('POST', '/api/link/register', undefined, { key: c.key });
  check(r.status === 403 && /غير مفعّلة/.test(r.j.error), 'register refused before the add-on is on');
  r = await req('POST', '/api/link/register', undefined, { key: 'garbage' });
  check(r.status === 403, 'unknown license refused');

  // المدير بيفتح الخدمة من زر «ربط الموقع»
  await p.reload();
  await p.getByRole('button', { name: 'الزباين' }).click();
  await p.locator('.item', { hasText: 'متجر العبار' }).getByRole('button', { name: 'ربط الموقع' }).click();
  await p.locator('.modal select[name=plan]').selectOption('monthly');
  await p.locator('.modal').getByRole('button', { name: 'تفعيل', exact: true }).click();
  await p.locator('.toast', { hasText: 'بيوصل للزبون' }).first().waitFor();
  check(await p.locator('.item', { hasText: 'متجر العبار' }).getByText(/API حتى/).count(), 'panel shows the API tag');

  r = await req('POST', '/api/link/register', undefined, { key: c.key });
  check(r.status === 200 && /^wzk_/.test(r.j.sync) && /^wzs_/.test(r.j.site) && r.j.base.endsWith('/api/v1'), 'register gives sync + site keys');
  const { sync, site } = r.j as { sync: string; site: string };

  // البرنامج بيرفع المواد
  const items = [
    { id: 'i1', code: '101', name: 'رز مصري 1 كغ', category: 'مواد غذائية', unit: 'قطعة', barcode: '6291001', price: 18000, currency: 'SYP', units: [{ name: 'كرتونة', factor: 10, price: 170000 }], qty: 40, inStock: true },
    { id: 'i2', code: '102', name: 'زيت دوار الشمس', category: 'مواد غذائية', unit: 'قطعة', price: 3.5, currency: 'USD', inStock: true },
    { id: 'i3', code: '201', name: 'منظف', category: 'منظفات', unit: 'قطعة', price: 9000, currency: 'SYP', inStock: false },
  ];
  r = await req('PUT', '/api/link/catalog', sync, { shop: { name: 'متجر العبار', currency: 'SYP' }, items });
  check(r.status === 200 && r.j.items === 3, 'app pushed 3 items');
  r = await req('PUT', '/api/link/catalog', site, { items: [] });
  check(r.status === 404, 'site key cannot push the catalog');

  // الموقع بيقرا
  r = await req('GET', '/api/v1/shop', site);
  check(r.status === 200 && r.j.name === 'متجر العبار' && r.j.products === 3 && r.cors === '*', 'site reads the shop (CORS open)');
  r = await req('GET', '/api/v1/products?limit=2', site);
  check(r.j.total === 3 && r.j.products.length === 2, 'products paged');
  r = await req('GET', `/api/v1/products?q=${encodeURIComponent('رز')}`, site);
  check(r.j.total === 1 && r.j.products[0].id === 'i1', 'search by name');
  r = await req('GET', '/api/v1/products?in_stock=1', site);
  check(r.j.total === 2, 'in_stock filter');
  r = await req('GET', '/api/v1/products/6291001', site);
  check(r.status === 200 && r.j.code === '101', 'product by barcode');
  r = await req('GET', '/api/v1/categories', site);
  check(r.j.categories.length === 2, 'categories');
  r = await req('GET', '/api/v1/products', sync);
  check(r.status === 404, 'sync key cannot read the site API');
  r = await req('GET', '/api/v1/products', 'wzs_' + site.split('_')[1] + '_' + 'x'.repeat(48));
  check(r.status === 401, 'wrong secret refused');
  r = await fetch(`${BASE}/api/v1/products`, { method: 'OPTIONS' }).then((x) => ({ status: x.status, cors: x.headers.get('Access-Control-Allow-Origin') }) as any);
  check(r.status === 204 && r.cors === '*', 'CORS preflight');

  // الموقع بيبعت طلب
  r = await req('POST', '/api/v1/orders', site, { customer: { name: 'سامر' }, items: [{ id: 'i1', qty: 1 }] });
  check(r.status === 400 && /phone/.test(r.j.message), 'order needs a phone');
  r = await req('POST', '/api/v1/orders', site, { customer: { name: 'سامر', phone: '0944 111 222' }, items: [{ id: 'zzz', qty: 1 }] });
  check(r.status === 422 && r.j.error === 'unknown_product', 'unknown product refused');
  r = await req('POST', '/api/v1/orders', site, { customer: { name: 'سامر', phone: '0944 111 222', address: 'حلب' }, notes: 'بعد العصر', ref: 'WEB-77', items: [{ code: '101', qty: 2 }, { id: 'i1', qty: 1, unit: 'كرتونة' }, { id: 'i2', qty: 3 }] });
  check(r.status === 201 && /^[A-Z0-9]{8}$/.test(r.j.id) && r.j.status === 'new', 'order accepted');
  check(r.j.totals.SYP === 2 * 18000 + 170000 && r.j.totals.USD === 10.5, `totals per currency (${JSON.stringify(r.j.totals)})`);
  const orderId = r.j.id as string;

  // البرنامج بيسحب الطلبات وبيأكّد
  r = await req('GET', '/api/link/orders', sync);
  check(r.j.orders.length === 1 && r.j.orders[0].customer.address === 'حلب' && r.j.orders[0].ref === 'WEB-77', 'app pulls the order with the customer');
  r = await req('POST', '/api/link/ack', sync, { ids: [orderId], drafts: { [orderId]: 7 } });
  check(r.j.acked === 1, 'app acks');
  r = await req('GET', '/api/link/orders', sync);
  check(r.j.orders.length === 0, 'no pending orders after ack');
  r = await req('GET', `/api/v1/orders/${orderId}`, site);
  check(r.j.status === 'received' && r.j.receivedAt, 'site sees «received»');

  // مفتاح جديد: القديم بيوقف
  r = await req('POST', '/api/link/register', undefined, { key: c.key });
  const site2 = r.j.site as string;
  check((await req('GET', '/api/v1/shop', site)).status === 401, 'old site key stops after rotation');
  check((await req('GET', '/api/v1/shop', site2)).status === 200, 'new site key works (catalog kept)');

  // المدير بيوقف الخدمة: الموقع بيوقف
  await admin(`/api/customers/${c.id}/api`, { plan: 'off' });
  r = await req('GET', '/api/v1/shop', site2);
  check(r.status === 403 && r.j.error === 'inactive', 'stopping the add-on blocks the site');
  await admin(`/api/customers/${c.id}/api`, { plan: 'annual' });
  check((await req('GET', '/api/v1/shop', site2)).status === 200, 'turning it on again restores the same keys');
  // إيقاف الرخصة نفسها
  await admin(`/api/customers/${c.id}/status`, { status: 'suspended' });
  check((await req('GET', '/api/v1/shop', site2)).status === 403, 'suspended license blocks the site');
} catch (e) {
  fails.push(String(e));
  console.log(e);
} finally {
  await b.close();
}
console.log(fails.length ? `FAILED ${fails.length}` : 'ALL OK');
process.exit(fails.length ? 1 : 0);
