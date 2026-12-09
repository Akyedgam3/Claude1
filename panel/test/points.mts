// وكيل ونقاط بيعه: cd panel && npx wrangler dev --port 8789 --persist-to /tmp/pt ؛ بعدين npx tsx panel/test/points.mts
import fs from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env['PANEL_URL'] ?? 'http://127.0.0.1:8789';
const PEM = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const fails: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) fails.push(what); console.log(ok ? '✓' : '✗', what); };
const b = await chromium.launch({ executablePath: process.env['PW_EXE'] ?? '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 1200, height: 1000 } });
const p = await ctx.newPage();
p.on('dialog', (d) => d.accept());
const toast = (t: string) => p.locator('.toast', { hasText: t }).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
try {
  await p.goto(BASE);
  await p.locator('input[name=code]').fill('SETUP-1234');
  await p.locator('input[name=username]').fill('owner');
  await p.locator('input[name=password]').fill('StrongPass123');
  await p.getByRole('button', { name: 'إنشاء الحساب' }).click();
  await p.getByText('لوحة المدير').waitFor();
  await p.getByRole('button', { name: 'الإعدادات' }).click();
  await p.locator('#pem').setInputFiles({ name: 'k.pem', mimeType: 'text/plain', buffer: Buffer.from(PEM) });
  await toast('انحفظ مفتاح التوقيع');

  // وكيل جديد من الواجهة
  await p.getByRole('button', { name: 'الوكلاء' }).click();
  await p.locator('#newag').click();
  await p.locator('#na input[name=name]').fill('وكيل الشام');
  await p.locator('#na input[name=username]').fill('sham.agent');
  await p.locator('#na').getByRole('button', { name: 'إنشاء' }).click();
  await p.locator('.modal .key').waitFor();
  const agentPass = (await p.locator('.modal .key').innerText()).match(/كلمة السر[^\n]*?:\s*(\S+)/)?.[1];
  await p.locator('#x').click();
  check(agentPass, 'agent created with credentials');

  // رصيد بالنموذج الموحّد: كمبيوتر سنوي 10 + عن بعد سنوي 3
  await p.locator('[data-act=custom]').first().click();
  await p.locator('.modal [data-for=type] [data-v=pc]').click();
  await p.locator('.modal #durc [data-v=annual]').click();
  await p.locator('.modal input[name=count]').fill('10');
  await p.locator('.modal').getByRole('button', { name: 'إضافة' }).click();
  check(await toast('انضاف الرصيد'), 'unified form: PC annual balance added');
  await p.locator('[data-act=custom]').first().click();
  await p.locator('.modal [data-for=type] [data-v=cloud]').click();
  await p.locator('.modal #durc [data-v=annual]').click();
  await p.locator('.modal input[name=count]').fill('3');
  await p.locator('.modal').getByRole('button', { name: 'إضافة' }).click();
  check(await toast('انضاف رصيد عن بعد'), 'unified form: remote balance added');

  // نقطة بيع تابعة عبر API المدير، وتحويل أكواد من الوكيل
  const api = (path: string, body: unknown) => p.evaluate(async ([pa, bo]) => { const r = await fetch(pa as string, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Wazn': '1' }, body: JSON.stringify(bo) }); return { s: r.status, d: await r.json() }; }, [path, body]);
  const st = await p.evaluate(async () => (await (await fetch('/api/state')).json()));
  const agent = st.agents.find((a: any) => a.name === 'وكيل الشام');
  check(agent?.balance?.annual?.total === 10, 'agent has 10 annual');
  const created = await api('/api/agents', { name: 'نقطة الوكيل', username: 'sub.point', point: true, parentId: agent.id });
  check(created.s === 200 && created.d.agent.parentId === agent.id, 'owner creates a point under the agent');

  // دخول الوكيل
  const ag = await (await b.newContext({ viewport: { width: 1000, height: 1000 } })).newPage();
  ag.on('dialog', (d) => d.accept());
  await ag.goto(BASE);
  await ag.locator('input[name=username]').fill('sham.agent');
  await ag.locator('input[name=password]').fill(agentPass ?? '');
  await ag.getByRole('button', { name: /دخول/ }).click();
  await ag.getByText('نقاط البيع التابعة لي').waitFor();
  check(true, 'agent panel shows its points section');
  await ag.locator('[data-grant]').first().click();
  await ag.locator('.modal select[name=src]').selectOption('b:annual');
  await ag.locator('.modal input[name=count]').fill('4');
  await ag.locator('.modal').getByRole('button', { name: 'إعطاء' }).click();
  await ag.locator('.toast', { hasText: 'انعطت' }).first().waitFor({ timeout: 8000 });
  await ag.getByText('سنوي: 4').first().waitFor();
  check(true, 'point shows 4 annual after grant');
  const over = await ag.evaluate(async (pid) => { const r = await fetch(`/api/agent/points/${pid}/grant`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Wazn': '1' }, body: JSON.stringify({ count: 7, kind: 'annual' }) }); return { s: r.status, d: await r.json() }; }, created.d.agent.id);
  check(over.s === 400 && String(over.d.error).includes('رصيدك'), 'cannot give more than available');
  const mine = await ag.evaluate(async () => (await (await fetch('/api/agent/state')).json()).balance.annual.left);
  check(mine === 6, 'agent balance dropped to 6');
  // الوكيل بيعمل نقطة بنفسو
  const made = await ag.evaluate(async () => { const r = await fetch('/api/agent/points', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Wazn': '1' }, body: JSON.stringify({ name: 'نقطة 2', username: 'sub.two' }) }); return { s: r.status, d: await r.json() }; });
  check(made.s === 200 && made.d.agent.parentId, 'agent creates a point with its own login');
} finally {
  await b.close();
}
console.log(fails.length ? `\n${fails.length} فشل` : '\nكلو تمام');
process.exit(fails.length ? 1 : 0);
