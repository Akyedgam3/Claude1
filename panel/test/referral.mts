// «جيب جارك» على اللوحة: cd panel && npx wrangler dev --port 8789 --persist-to /tmp/rf ؛ بعدين npx tsx panel/test/referral.mts
import fs from 'node:fs';
import { chromium } from 'playwright';
import { parseLicense } from '../../src/license/license';
import { publicKeyFromPrivate } from '../../src/license/format';
import { refCodeOf } from '../../src/license/referral';

const BASE = process.env['PANEL_URL'] ?? 'http://127.0.0.1:8789';
const PEM = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const PUB = publicKeyFromPrivate(PEM);
const fails: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) fails.push(what); console.log(ok ? '✓' : '✗', what); };
const b = await chromium.launch({ executablePath: process.env['PW_EXE'] ?? '/opt/pw-browsers/chromium' });
const p = await (await b.newContext()).newPage();
p.on('dialog', (d) => d.accept());
const post = (path: string, body: unknown) => fetch(`${BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, j: (await r.json()) as Record<string, any> }));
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
  const owner = await admin('/api/customers', { name: 'أبو علي', machineId: '1A2B-3C4D-5E6F-7A8B', plan: 'annual' });
  const ownerId = owner.customer?.id ?? owner.id;
  check(ownerId, 'owner created');
  const code = refCodeOf(ownerId);

  let r = await post('/api/trial', { machineIds: ['1111-2222-3333-4444'], name: 'غلط', ref: 'ZZZZZZ' });
  check(r.status === 400 && /مش موجود/.test(r.j.error), 'unknown code refused with a clear message');
  r = await post('/api/trial', { machineIds: ['1A2B-3C4D-5E6F-7A8B'], name: 'أنا', ref: code });
  check(r.status === 400 && /تبعك/.test(r.j.error), 'own code refused');
  r = await post('/api/trial', { machineIds: ['1111-2222-3333-4444'], name: 'أبو حسن', ref: code.toLowerCase() });
  check(r.status === 200 && parseLicense(r.j.key, PUB), 'trial with a friend code');

  // البائع بيعمل كرت والجديد بيفعّل فيه
  const card = await admin('/api/cards', { name: 'أبو حسن', plan: 'annual' });
  const cardCode = card.card?.code ?? card.code;
  r = await post('/api/redeem', { code: cardCode, machineIds: ['1111-2222-3333-4444'] });
  check(r.status === 200, 'friend activates with a card');
  const days = (new Date(r.j.expiresAt).getTime() - Date.now()) / 86_400_000;
  check(days > 365 + 13 && days < 365 + 15, `friend got +14 days (${days.toFixed(1)})`);
  const st = await admin('/api/state');
  const o = st.customers.find((c: any) => c.id === ownerId);
  check(o.refs === 1, 'owner counted 1 referral');
  check((new Date(o.expiresAt).getTime() - Date.now()) / 86_400_000 > 365 + 29, 'owner got +30 days');
  await p.reload();
  await p.getByRole('button', { name: 'الزباين' }).click();
  check(await p.locator('.item', { hasText: 'أبو علي' }).getByText('جاب 1').count(), 'panel shows «جاب 1»');
} catch (e) {
  fails.push(String(e));
  console.log(e);
} finally {
  await b.close();
}
console.log(fails.length ? `FAILED ${fails.length}` : 'ALL OK');
process.exit(fails.length ? 1 : 0);
