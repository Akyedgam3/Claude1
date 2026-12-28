// رصيد «ربط الموقع» و«المبسّط» للوكلاء: cd panel && npx wrangler dev --port 8789 --persist-to /tmp/svc ؛ بعدين npx tsx panel/test/agent-svc.mts
import fs from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env['PANEL_URL'] ?? 'http://127.0.0.1:8789';
const PEM = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const SHOTS = process.env['SHOTS'];
const fails: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) fails.push(what); console.log(ok ? '✓' : '✗', what); };
const b = await chromium.launch({ executablePath: process.env['PW_EXE'] ?? '/opt/pw-browsers/chromium' });
const p = await (await b.newContext({ viewport: { width: 1200, height: 1000 } })).newPage();
p.on('dialog', (d) => d.accept());
const toast = (pg: typeof p, t: string) => pg.locator('.toast', { hasText: t }).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
try {
  await p.goto(BASE);
  await p.locator('input[name=code]').fill('SETUP-1234');
  await p.locator('input[name=username]').fill('owner');
  await p.locator('input[name=password]').fill('StrongPass123');
  await p.getByRole('button', { name: 'إنشاء الحساب' }).click();
  await p.getByText('لوحة المدير').waitFor();
  await p.getByRole('button', { name: 'الإعدادات' }).click();
  await p.locator('#pem').setInputFiles({ name: 'k.pem', mimeType: 'text/plain', buffer: Buffer.from(PEM) });
  await toast(p, 'انحفظ مفتاح التوقيع');
  await p.getByRole('button', { name: 'الوكلاء' }).click();
  await p.locator('#newag').click();
  await p.locator('#na input[name=name]').fill('وكيل حماة');
  await p.locator('#na input[name=username]').fill('hama.agent');
  await p.locator('#na').getByRole('button', { name: 'إنشاء' }).click();
  await p.locator('.modal .key').waitFor();
  const pass = (await p.locator('.modal .key').innerText()).match(/كلمة السر[^\n]*?:\s*(\S+)/)?.[1] ?? '';
  await p.locator('#x').click();

  for (const [type, dur, n, msg] of [['api', 'annual', '5', 'انضاف رصيد ربط الموقع'], ['lite', 'lifetime', '10', 'انضاف رصيد المبسّط']] as const) {
    await p.locator('[data-act=custom]').first().click();
    await p.locator(`.modal [data-for=type] [data-v=${type}]`).click();
    await p.locator(`.modal #durc [data-v=${dur}]`).click();
    await p.locator('.modal input[name=count]').fill(n);
    await p.locator('.modal').getByRole('button', { name: 'إضافة' }).click();
    check(await toast(p, msg), `owner adds ${type} balance from the unified form`);
  }
  await p.getByText('ربط الموقع سنوي').first().waitFor();
  check(await p.getByText('المبسّط دائم').first().isVisible(), 'agent card shows the new balances');
  if (SHOTS) await p.locator('.item', { hasText: 'وكيل حماة' }).first().screenshot({ path: `${SHOTS}/admin-agent.png` });

  // الوكيل
  const ag = await (await b.newContext({ viewport: { width: 1000, height: 1100 } })).newPage();
  ag.on('dialog', (d) => d.accept());
  await ag.goto(BASE);
  await ag.locator('input[name=username]').fill('hama.agent');
  await ag.locator('input[name=password]').fill(pass);
  await ag.getByRole('button', { name: /دخول/ }).click();
  await ag.getByText('رصيدي').waitFor();
  check(await ag.getByText('المبسّط دائم').first().isVisible(), 'agent sees lite balance');
  if (SHOTS) await ag.locator('.card', { hasText: 'رصيدي' }).first().screenshot({ path: `${SHOTS}/agent-balance.png` });
  // تفعيل مبسّط بالبصمة (رصيد الرخص الكاملة صفر)
  await ag.getByRole('button', { name: /تفعيل مستخدم جديد/ }).first().click();
  await ag.locator('[data-how=fp]').click();
  await ag.locator('[data-dev=pc]').click();
  await ag.locator('#wz input[name=name]').fill('بقالية الحي');
  await ag.locator('#wz input[name=machineId]').fill('1A2B-3C4D-5E6F-7A8B');
  await ag.locator('#wz input[name=lite]').check();
  check((await ag.locator('#wz .afrom').innerText()).includes('المبسّط دائم'), 'wizard says it comes from the lite balance');
  if (SHOTS) await ag.locator('.modal').screenshot({ path: `${SHOTS}/agent-wizard.png` });
  await ag.locator('#wzgo').click();
  check(await toast(ag, 'تم التفعيل'), 'agent activates a lite license');
  await ag.locator('.modal').getByRole('button', { name: /سكّر|إغلاق/ }).first().click().catch(() => ag.keyboard.press('Escape'));
  const st = await ag.evaluate(async () => (await (await fetch('/api/agent/state')).json()));
  const cust = st.customers.find((c: any) => c.name === 'بقالية الحي');
  check(cust?.lite === true && st.lite.plans.lifetime.left === 9, 'customer is lite and lite balance is 9');
  // ربط الموقع من رصيده
  await ag.goto(BASE);
  await ag.locator(`[data-c=aapi][data-id="${cust.id}"]`).first().click();
  await ag.locator('.modal select[name=plan]').selectOption('quarterly');
  await ag.locator('.modal').getByRole('button', { name: 'تفعيل' }).click();
  check(await toast(ag, 'تم'), 'agent opens site link from its balance');
  const st2 = await ag.evaluate(async () => (await (await fetch('/api/agent/state')).json()));
  check(st2.api.plans.annual.left === 4 && st2.customers.find((c: any) => c.id === cust.id)?.apiPlan === 'quarterly', 'site link on, annual api balance 4');
} catch (e) {
  fails.push(String(e));
  console.log(e);
} finally {
  await b.close();
}
console.log(fails.length ? `FAIL ${fails.length}` : 'ALL OK');
process.exit(fails.length ? 1 : 0);
