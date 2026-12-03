// تأكيد كلمة السر قبل العمليات الحساسة (لوحة محلية بـ REAUTH_SECONDS=2):
// npx wrangler dev --port 8788 --var REAUTH_SECONDS:2  ثم  npx tsx panel/test/reauth.mts
const BASE = process.env.PANEL_URL ?? 'http://127.0.0.1:8788';
let cookie = '';
async function call(path: string, body?: unknown) {
  const r = await fetch(BASE + path, body === undefined ? { headers: { Cookie: cookie } } : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Wazn': '1', Cookie: cookie }, body: JSON.stringify(body) });
  const c = r.headers.get('set-cookie');
  if (c) cookie = c.split(';')[0]!;
  return { status: r.status, json: (await r.json().catch(() => ({}))) as Record<string, unknown> };
}
const ok = (c: boolean, m: string) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) process.exitCode = 1; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
await call('/api/setup', { code: 'SETUP-1234', username: 'owner', password: 'StrongPass123' });
ok((await call('/api/backup')).status === 200, 'fresh login: backup allowed');
await wait(2500);
const late = await call('/api/backup');
ok(late.status === 403 && late.json['reauth'] === true, 'after the window: asks to confirm the password');
const agentLate = await call('/api/agents', { username: 'ag.one', name: 'وكيل' });
ok(agentLate.status === 403, 'creating an agent also needs the confirmation');
ok((await call('/api/reauth', { password: 'wrong' })).status === 400, 'wrong password refused');
ok((await call('/api/reauth', { password: 'StrongPass123' })).status === 200, 'right password accepted');
ok((await call('/api/agents', { username: 'ag.one', name: 'وكيل' })).status === 200, 'agent created after confirming');
ok((await call('/api/state')).status === 200, 'normal pages never ask');
