// عرض لأصحاب التجربة عالواتساب: cd panel && npx wrangler dev --port 8789 --persist-to <مجلد فاضي> ؛ بعدين npx tsx panel/test/promo.mts [مجلد الصور]
import fs from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env['PANEL_URL'] ?? 'http://127.0.0.1:8789';
const OUT = process.argv[2] ?? '/tmp';
const PEM = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const fails: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) fails.push(what); console.log(ok ? '✓' : '✗', what); };
const post = async (path: string, body: unknown) => (await fetch(`${BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json() as Promise<any>;

const b = await chromium.launch({ executablePath: process.env['PW_EXE'] ?? '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 1300, height: 1000 } });
await ctx.route('https://wa.me/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'wa' }));
const p: Page = await ctx.newPage();
p.on('dialog', (d) => d.accept());
const admin = (path: string, body?: unknown) => p.evaluate(([a, bd]) => (window as any).api(a, bd), [path, body] as const);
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

  // تلات تجارب: وحدة رح تشتري، وحدة بلا رقم
  await post('/api/trial', { machineIds: ['1111-2222-3333-4444'], name: 'أحمد الخطيب', phone: '0944 111 222' });
  await post('/api/trial', { machineIds: ['5555-6666-7777-8888'], name: 'سارة', phone: '+963 955 333 444' });
  await post('/api/trial', { machineIds: ['9999-AAAA-BBBB-CCCC'], name: 'بلا رقم' });
  const bought = await post('/api/trial', { machineIds: ['DDDD-EEEE-FFFF-0000'], name: 'اشترى', phone: '0933000111' });
  check(bought.key || bought.ok || bought.status, 'trials created');
  await admin('/api/customers', { name: 'اشترى', machineId: 'DDDD-EEEE-FFFF-0000', plan: 'annual' });

  await p.reload();
  await p.getByRole('button', { name: /الزباين/ }).first().click();
  await p.locator('#promo').click();
  await p.getByText('اليوم: 0 من 25').waitFor();
  const rows = await p.locator('[data-pr]').count();
  check(rows === 2, `two trial users without a purchase and with a number (got ${rows})`);
  check(await p.locator('[data-pr="963944111222"]').count() === 1, 'local number normalised to 963');
  await p.screenshot({ path: `${OUT}/promo.png`, fullPage: true });

  const [wa] = await Promise.all([ctx.waitForEvent('page'), p.locator('[data-send="963944111222"]').click()]);
  await wa.waitForLoadState();
  const u = decodeURIComponent(wa.url());
  check(u.includes('963944111222') && u.includes('أحمد') && u.includes('خصم 50%'), 'WhatsApp opens with the name and the offer');
  await wa.close();
  await p.getByText('اليوم: 1 من 25').waitFor();
  check(await p.locator('[data-pr="963944111222"]').count() === 0, 'sent user leaves the «not sent» list');
  await p.locator('[data-out="963955333444"]').click();
  await p.getByText('ما بدهن رسائل: 1').waitFor();
  check(await p.locator('[data-pr]').count() === 0, 'opted-out user is hidden');

  let last: any;
  for (let i = 0; i < 25; i++) last = await admin('/api/promo/sent', { phone: `96390000${String(i).padStart(4, '0')}` }).catch((e: Error) => ({ error: e.message }));
  check(last?.error?.includes('خلصت رسائل اليوم'), 'the 26th message of the day is refused');
  const st = await admin('/api/promo');
  check(st.today === 25 && st.out['963955333444'], 'state saved');
} catch (e) {
  console.error('✗', e);
  fails.push(String(e));
}
await b.close();
console.log(fails.length ? `\n${fails.length} فشل` : '\nكلو تمام');
process.exit(fails.length ? 1 : 0);
