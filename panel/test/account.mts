// حساب دخول للزبون: cd panel && npx wrangler dev --port 8789 --persist-to /tmp/ac ؛ بعدين npx tsx panel/test/account.mts
import fs from 'node:fs';
import { chromium } from 'playwright';
import { parseLicense } from '../../src/license/license';
import { publicKeyFromPrivate } from '../../src/license/format';

const BASE = process.env['PANEL_URL'] ?? 'http://127.0.0.1:8789';
const PEM = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const PUB = publicKeyFromPrivate(PEM);
const fails: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) fails.push(what); console.log(ok ? '✓' : '✗', what); };
const b = await chromium.launch({ executablePath: process.env['PW_EXE'] ?? '/opt/pw-browsers/chromium' });
const p = await (await b.newContext({ viewport: { width: 1200, height: 1000 } })).newPage();
p.on('dialog', (d) => d.accept());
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
  // زبون عادي من واجهة المدير (API) وبعدين حساب من الواجهة
  await p.evaluate(async () => { await fetch('/api/customers', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Wazn': '1' }, body: JSON.stringify({ name: 'محل الحساب', machineId: '1A2B-3C4D-5E6F-7A8B', plan: 'annual' }) }); });
  await p.reload();
  await p.getByRole('button', { name: 'الزباين' }).click();
  await p.locator('.item', { hasText: 'محل الحساب' }).getByRole('button', { name: 'حساب دخول' }).click();
  await p.locator('.modal input[name=username]').fill('shop.one');
  await p.locator('.modal input[name=password]').fill('Secret123');
  await p.locator('.modal').getByRole('button', { name: 'إنشاء الحساب' }).click();
  const shown = await p.locator('.modal .key').innerText();
  check(shown.includes('shop.one') && shown.includes('Secret123'), 'credentials shown once to the seller');
  await p.locator('.modal').getByRole('button', { name: 'سكّر' }).click();
  const state = await p.evaluate(async () => (await fetch('/api/state')).text());
  check(!/"hash"/.test(state.split('"account"')[1]?.slice(0, 120) ?? '') && state.includes('shop.one'), 'state never leaks the password hash');

  const login = (body: unknown) => fetch(`${BASE}/api/account/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let r = await login({ username: 'shop.one', password: 'wrong', machineIds: ['AAAA-BBBB-CCCC-DDDD'] });
  check(r.status === 400, 'wrong password rejected');
  r = await login({ username: 'shop.one', password: 'Secret123', machineIds: ['1A2B-3C4D-5E6F-7A8B'] });
  let j = (await r.json()) as { key?: string };
  check(r.ok && parseLicense(j.key!, PUB)?.machineId === '1A2B-3C4D-5E6F-7A8B', 'same device gets its signed key');
  r = await login({ username: 'shop.one', password: 'Secret123', machineIds: ['AAAA-BBBB-CCCC-DDDD'] });
  j = (await r.json()) as { key?: string };
  check(r.ok && parseLicense(j.key!, PUB)?.machineId === 'AAAA-BBBB-CCCC-DDDD', 'new device gets a key for itself (license moved)');
  // بعد النقل الجهاز القديم بيطلع ملغى بالقائمة
  await p.getByRole('button', { name: 'الزباين' }).click();
  const old = await p.evaluate(async () => ((await (await fetch('/api/state')).json()) as { customers: { machineId: string; status: string }[] }).customers.find((c) => c.machineId === '1A2B-3C4D-5E6F-7A8B')?.status);
  check(old === 'revoked', 'old device is cancelled');
  // تحديد المحاولات
  let blocked = false;
  for (let i = 0; i < 12 && !blocked; i++) blocked = (await login({ username: 'shop.one', password: 'bad' + i, machineIds: ['AAAA-BBBB-CCCC-DDDD'] })).status === 429;
  check(blocked, 'brute force is rate limited');
} catch (e) {
  fails.push(String(e));
  console.error(e);
}
await b.close();
console.log(fails.length ? 'FAILED: ' + fails.join(' | ') : 'كلو تمام');
process.exit(fails.length ? 1 : 0);
