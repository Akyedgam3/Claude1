// الدفع ببطاقة محلية (Paymera) مع eGate وهمي: cd panel && npx wrangler dev --port 8789 --var PAYMERA_API:http://127.0.0.1:8798 --persist-to /tmp/pm
// بعدين: npx tsx panel/test/paymera.mts   (السكربت بيشغّل eGate الوهمي على 8798)
import fs from 'node:fs';
import http from 'node:http';
import { createPublicKey } from 'node:crypto';
import { chromium, type Page } from 'playwright';
import { parseLicense } from '../../src/license/license';

const BASE = process.env['PANEL_URL'] ?? 'http://127.0.0.1:8789';
const PEM = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const PUB = createPublicKey(PEM).export({ type: 'spki', format: 'pem' }).toString();
const fails: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) fails.push(what); console.log(ok ? '✓' : '✗', what); };

const KEY = 'KEY12345SECRET';
const pays = new Map<string, { amount: number; status: string; trigger: string; callback: string; terminal: string }>();
let n = 0;
const mock = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const send = (code: number, body: unknown) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.headers.authorization !== `Basic ${Buffer.from(`${KEY}:`).toString('base64')}`) return send(401, { ErrorMessage: 'Unauthorized', ErrorCode: 1 });
    if (req.url === '/api/create-payment' && req.method === 'POST') {
      const b = JSON.parse(raw);
      const id = `pay-${++n}`;
      pays.set(id, { amount: b.amount, status: 'P', trigger: b.triggerURL, callback: b.callbackURL, terminal: b.terminalId });
      return send(200, { ErrorMessage: 'Success', ErrorCode: 0, Data: { url: `http://egate-t.paymera.cc/start/${id}/ar`, paymentId: id } });
    }
    const m = /^\/api\/get-payment-status\/([^/]+)$/.exec(req.url ?? '');
    if (m) {
      const x = pays.get(m[1]!);
      if (!x) return send(200, { ErrorMessage: 'Not found', ErrorCode: 100 });
      return send(200, { ErrorMessage: 'Success', ErrorCode: 0, Data: { status: x.status, creationTimestamp: '2026-12-09 10:00:00.000', rrn: '000000012345', amount: x.amount, terminalId: x.terminal, notes: '' } });
    }
    send(404, {});
  });
});
await new Promise<void>((r) => mock.listen(8798, '127.0.0.1', r));

const b = await chromium.launch({ executablePath: process.env['PW_EXE'] ?? '/opt/pw-browsers/chromium' });
const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
p.on('dialog', (d) => d.accept());
const sawToast = async (pg: Page, text: string) => pg.locator('.toast', { hasText: text }).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
const shop = async (path: string, body?: unknown) => {
  const r = await fetch(`${BASE}/api/shop/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const cart = { items: [{ product: 'pc', plan: 'annual', qty: 1 }, { product: 'mobile', plan: 'monthly', qty: 1 }], buyer: { name: 'محل التجربة', phone: '+963 999 000 111' } };
const setMode = async (mode: 'test' | 'live') => {
  await p.getByRole('button', { name: 'المتجر' }).click();
  await p.locator('#pmf select[name=mode]').selectOption(mode);
  await p.locator('#pmf input[name=terminalId]').fill('99990001');
  await p.locator('#pmf input[name=apiKey]').fill(KEY);
  await p.locator('#pmf input[name=rate]').fill('130');
  await p.locator('#pmf').getByRole('button', { name: 'حفظ' }).click();
  return sawToast(p, 'انربط Paymera');
};

try {
  check((await shop('config')).data.paymera === null, 'paymera not ready before settings');
  check((await shop('paymera/order', cart)).data.error?.includes('مش جاهز'), 'order refused while not configured');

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
  await p.locator('#pmf select[name=mode]').selectOption('test');
  await p.locator('#pmf input[name=terminalId]').fill('123');
  await p.locator('#pmf input[name=apiKey]').fill(KEY);
  await p.locator('#pmf input[name=rate]').fill('130');
  await p.locator('#pmf').getByRole('button', { name: 'حفظ' }).click();
  check(await sawToast(p, '8 أرقام'), 'bad terminal id refused');
  check(await setMode('test'), 'paymera connected (test)');
  const cfg = await shop('config');
  check(cfg.data.paymera?.mode === 'test' && cfg.data.paymera?.rate === 130, 'config shows paymera test');

  // ── وضع التجربة ──
  const o1 = await shop('paymera/order', cart);
  check(o1.status === 200 && o1.data.url === 'https://egate-t.paymera.cc/start/pay-1/ar', 'order created, payment url returned (https)');
  // 75$ + 8.99$ = 83.99$ × 130 = 10918.7 → 10919
  check(o1.data.amountSyp === 10919 && pays.get('pay-1')?.amount === 10919, 'amount in SYP computed by the panel (rounded up)');
  check(pays.get('pay-1')?.terminal === '99990001', 'terminal id sent');
  const trig1 = pays.get('pay-1')!.trigger;
  const cb = new URL(pays.get('pay-1')!.callback);
  check(cb.searchParams.get('o') === o1.data.id && cb.searchParams.get('t') === o1.data.token, 'callbackURL carries order and token');
  let c = await shop('paymera/check', { id: o1.data.id, token: o1.data.token });
  check(c.data.pending === true && c.data.status === 'created', 'pending while status P');
  check((await shop('paymera/check', { id: o1.data.id, token: 'bad' })).status === 400, 'bad token refused');
  pays.get('pay-1')!.status = 'A';
  await fetch(trig1.replace(/^https?:\/\/[^/]+/, BASE), { method: 'POST' });
  c = await shop('paymera/check', { id: o1.data.id, token: o1.data.token });
  check(c.data.status === 'paid' && c.data.test === true && !c.data.result, 'test mode: paid, no real codes issued');

  // ── وضع حقيقي ──
  check(await setMode('live'), 'paymera connected (live)');
  const o2 = await shop('paymera/order', cart);
  pays.get('pay-2')!.status = 'A';
  const [t, k] = await Promise.all([fetch(pays.get('pay-2')!.trigger.replace(/^https?:\/\/[^/]+/, BASE)), shop('paymera/check', { id: o2.data.id, token: o2.data.token })]);
  check(t.status === 200, 'trigger answers ok');
  const k2 = await shop('paymera/check', { id: o2.data.id, token: o2.data.token });
  check(k2.data.status === 'paid' && k2.data.result.codes.length === 2, 'live: paid with 2 codes');
  check(JSON.stringify(k2.data.result) === JSON.stringify((k.data.status === 'paid' ? k : k2).data.result), 'trigger + check together: same codes (no double issue)');
  const pc = k2.data.result.codes.find((x: any) => x.product === 'pc');
  const lic = (await (await fetch(`${BASE}/api/redeem`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: pc.code, machineIds: ['1A2B-3C4D-5E6F-7A8B'] }) })).json()) as any;
  check(parseLicense(lic.key, PUB)?.customer === 'محل التجربة', 'code redeems in the app');

  // فشل / إلغاء / مبلغ غلط
  const o3 = await shop('paymera/order', cart);
  pays.get('pay-3')!.status = 'F';
  const k3 = await shop('paymera/check', { id: o3.data.id, token: o3.data.token });
  check(k3.data.status === 'failed' && !k3.data.result, 'failed payment: no codes');
  const o4 = await shop('paymera/order', cart);
  pays.get('pay-4')!.status = 'C';
  check((await shop('paymera/check', { id: o4.data.id, token: o4.data.token })).data.error?.includes('ألغى'), 'cancelled payment reported');
  const o5 = await shop('paymera/order', cart);
  pays.get('pay-5')!.status = 'A';
  pays.get('pay-5')!.amount = 100;
  const k5 = await shop('paymera/check', { id: o5.data.id, token: o5.data.token });
  check(k5.status === 400 && String(k5.data.error).includes('خطأ بالمبلغ'), 'amount mismatch refused');
  const k5b = await shop('paymera/check', { id: o5.data.id, token: o5.data.token });
  check(k5b.data.status === 'failed' && !k5b.data.result, 'mismatched order stays failed, no codes');

  await p.reload();
  await p.getByRole('button', { name: 'المتجر' }).click();
  await p.getByText('Paymera 10919 SYP').first().waitFor();
  check(await p.getByText(pc.code).count(), 'paymera order with codes in the owner panel');
} finally {
  await b.close();
  mock.close();
}
console.log(fails.length ? `\n${fails.length} فشل` : '\nكلو تمام');
process.exit(fails.length ? 1 : 0);
