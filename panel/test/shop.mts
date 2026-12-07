// متجر الموقع مع PayPal وهمي: cd panel && npx wrangler dev --port 8789 --var PAYPAL_API:http://127.0.0.1:8799 --persist-to /tmp/x
// بعدين: npx tsx panel/test/shop.mts <مجلد الصور>   (السكربت بيشغّل PayPal الوهمي على 8799)
import fs from 'node:fs';
import http from 'node:http';
import { createPublicKey } from 'node:crypto';
import { chromium, type Page } from 'playwright';
import { parseLicense } from '../../src/license/license';

const BASE = process.env['PANEL_URL'] ?? 'http://127.0.0.1:8789';
const OUT = process.argv[2] ?? '/tmp';
const PEM = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const PUB = createPublicKey(PEM).export({ type: 'spki', format: 'pem' }).toString();
const fails: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) fails.push(what); console.log(ok ? '✓' : '✗', what); };

// PayPal وهمي: توكن، إنشاء طلب، قبض (والقبض التاني 422)
const orders = new Map<string, { amount: string; captured: boolean }>();
let n = 0;
const mock = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const send = (code: number, body: unknown) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.url === '/v1/oauth2/token') {
      const ok = req.headers.authorization === `Basic ${Buffer.from('CID:SEC').toString('base64')}`;
      return ok ? send(200, { access_token: 'T' }) : send(401, { error: 'invalid_client' });
    }
    if (req.url === '/v2/checkout/orders' && req.method === 'POST') {
      const body = JSON.parse(raw);
      const id = `ORDER${++n}`;
      orders.set(id, { amount: body.purchase_units[0].amount.value, captured: false });
      return send(201, { id, status: 'CREATED' });
    }
    const m = /^\/v2\/checkout\/orders\/([^/]+)(\/capture)?$/.exec(req.url ?? '');
    if (m) {
      const o = orders.get(m[1]!);
      if (!o) return send(404, {});
      if (m[2] && o.captured) return send(422, { name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'ORDER_ALREADY_CAPTURED' }] });
      if (m[2]) o.captured = true;
      return send(m[2] ? 201 : 200, { id: m[1], status: 'COMPLETED', payer: { email_address: 'buyer@example.com' }, purchase_units: [{ payments: { captures: [{ id: 'CAP1', status: 'COMPLETED', amount: { currency_code: 'USD', value: o.amount } }] } }] });
    }
    send(404, {});
  });
});
await new Promise<void>((r) => mock.listen(8799, '127.0.0.1', r));

const b = await chromium.launch({ executablePath: process.env['PW_EXE'] ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
p.on('dialog', (d) => d.accept());
const sawToast = async (pg: Page, text: string) => pg.locator('.toast', { hasText: text }).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
const shop = async (path: string, body?: unknown) => {
  const r = await fetch(`${BASE}/api/shop/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};

try {
  let cfg = await shop('config');
  check(cfg.data.ready === false && cfg.data.catalog.products.length === 3, 'shop not ready before PayPal');
  check((await shop('order', { items: [{ product: 'pc', plan: 'annual', qty: 1 }], buyer: { name: 'x', phone: '0999999999' } })).data.error?.includes('مش جاهز'), 'order refused while not ready');

  await p.goto(BASE);
  await p.locator('input[name=code]').fill('SETUP-1234');
  await p.locator('input[name=username]').fill('owner');
  await p.locator('input[name=password]').fill('StrongPass123');
  await p.getByRole('button', { name: 'إنشاء الحساب' }).click();
  await p.getByText('لوحة المدير').waitFor();
  await p.getByRole('button', { name: 'الإعدادات' }).click();
  await p.locator('#pem').setInputFiles({ name: 'license-private.pem', mimeType: 'text/plain', buffer: Buffer.from(PEM) });
  check(await sawToast(p, 'انحفظ مفتاح التوقيع'), 'signing key uploaded');
  await p.getByRole('button', { name: 'المتجر' }).click();
  await p.locator('#ppf input[name=clientId]').fill('CID');
  await p.locator('#ppf input[name=secret]').fill('WRONG');
  await p.getByRole('button', { name: 'حفظ وتجربة الاتصال' }).click();
  check(await sawToast(p, 'ما قبل'), 'wrong PayPal secret refused');
  await p.locator('#ppf input[name=secret]').fill('SEC');
  await p.getByRole('button', { name: 'حفظ وتجربة الاتصال' }).click();
  check(await sawToast(p, 'انربط PayPal'), 'PayPal connected');

  cfg = await shop('config');
  check(cfg.data.ready === true && cfg.data.clientId === 'CID' && cfg.data.mode === 'sandbox', 'config ready with client id');
  check((await shop('order', { items: [{ product: 'cloud', plan: 'annual', qty: 1 }], buyer: { name: 'محل', phone: '0999999999' } })).data.error?.includes('رخصة كمبيوتر'), 'cloud alone refused');
  const o = await shop('order', { items: [{ product: 'pc', plan: 'annual', qty: 1 }, { product: 'cloud', plan: 'monthly', qty: 1 }, { product: 'mobile', plan: 'monthly', qty: 2 }], buyer: { name: 'محل التجربة', phone: '+963 999 000 111', email: 'a@b.c' } });
  check(o.status === 200 && o.data.id, 'order created at PayPal');
  check(orders.get(o.data.id)?.amount === '97.97', 'PayPal amount computed by the panel');
  const c1 = await shop('capture', { id: o.data.id });
  check(c1.status === 200 && c1.data.status === 'paid' && c1.data.result.codes.length === 3, 'captured: 3 codes');
  const c2 = await shop('capture', { id: o.data.id });
  check(JSON.stringify(c2.data.result) === JSON.stringify(c1.data.result), 'capture again returns the same codes');
  const look = await shop('lookup', { id: o.data.id, token: o.data.token });
  check(look.data.result?.codes?.length === 3, 'lookup by token');
  check((await shop('lookup', { id: o.data.id, token: 'bad' })).status === 400, 'lookup with a bad token refused');
  const pc = c1.data.result.codes.find((c: any) => c.product === 'pc');
  const r = await fetch(`${BASE}/api/redeem`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: pc.code, machineIds: ['1A2B-3C4D-5E6F-7A8B'] }) });
  const lic = (await r.json()) as any;
  check(parseLicense(lic.key, PUB)?.customer === 'محل التجربة', 'PC code redeems in the app');
  const mob = c1.data.result.codes.find((c: any) => c.product === 'mobile');
  const r2 = await (await fetch(`${BASE}/api/redeem`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: mob.code, machineIds: ['1A2B-3C4D-5E6F-7A8C'] }) })).json() as any;
  check(String(r2.error).includes('الجوال بس'), 'mobile code refused on a computer');

  await p.reload();
  await p.getByRole('button', { name: 'المتجر' }).click();
  await p.getByText('محل التجربة').first().waitFor();
  check(await p.getByText(pc.code).count(), 'order with codes in the owner panel');
  await p.screenshot({ path: `${OUT}/panel-shop.png`, fullPage: true });
} finally {
  await b.close();
  mock.close();
}
console.log(fails.length ? `\n${fails.length} فشل` : '\nكلو تمام');
process.exit(fails.length ? 1 : 0);
