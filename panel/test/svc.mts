// وزن سحابي من اللوحة: cd cloud-svc && npx wrangler dev --port 8799 --var CREATE_KEY:k1 --persist-to /tmp/sv1 &
// cd panel && npx wrangler dev --port 8789 --persist-to /tmp/sv2 --var CLOUD_SVC_URL:http://127.0.0.1:8799 --var CLOUD_SVC_KEY:k1 & ثم npx tsx panel/test/svc.mts
import fs from 'node:fs';
const P = process.env['PANEL_URL'] ?? 'http://127.0.0.1:8789';
const S = process.env['CLOUD_URL'] ?? 'http://127.0.0.1:8799';
const setup = process.env['SETUP_CODE'] ?? 'SETUP-1234';
const pem = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
let ck = '';
const api = async (path: string, body?: unknown) => {
  const r = await fetch(P + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'X-Wazn': '1', Cookie: ck }, body: body === undefined ? undefined : JSON.stringify(body) });
  const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]!;
  return { status: r.status, j: (await r.json().catch(() => ({}))) as Record<string, any> };
};
const ok = (c: unknown, w: string) => { console.log(c ? '✓' : '✗', w); if (!c) process.exitCode = 1; };
await api('/api/setup', { code: setup, username: 'owner', password: 'StrongPass123' });
if (!ck) await api('/api/login', { username: 'owner', password: 'StrongPass123' });
await api('/api/settings/key', { pem });
const c = (await api('/api/customers', { name: 'محل سحابي', machineId: '1A2B-3C4D-5E6F-7A8B', plan: 'annual' })).j;
const id = (c['id'] ?? c['customer']?.['id']) as string;
const co = 'svc' + Date.now().toString(36);
ok((await api(`/api/customers/${id}/svc`, { plan: 'monthly', company: co, ownerUser: 'o', ownerPass: 'abc' })).status === 400, 'short password refused');
const r = await api(`/api/customers/${id}/svc`, { plan: 'monthly', company: co, name: 'محل سحابي', ownerUser: 'owner', ownerPass: 'secret1' });
ok(r.status === 200 && r.j['svcCompany'] === co, 'subscription opened: ' + JSON.stringify(r.j).slice(0, 80));
const post = (op: string, b: unknown = {}) => fetch(`${S}/api/c/${co}/${op}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Create-Key': 'k1' }, body: JSON.stringify(b) }).then((x) => x.json() as Promise<Record<string, any>>);
let st = await post('status');
ok(st['created'] && !st['suspended'], 'company exists on server and is active');
const login = await fetch(`${S}/api/c/${co}/login`, { method: 'POST', body: JSON.stringify({ username: 'owner', password: 'secret1' }) }).then((x) => x.json() as Promise<Record<string, any>>);
ok(!!login['token'], 'owner can log in to the cloud company');
const r2 = await api(`/api/customers/${id}/svc`, { plan: 'monthly' });
ok(r2.status === 200 && new Date(r2.j['svcUntil']).getTime() > Date.now() + 55 * 86_400_000, 'renewal extends from the end date');
console.log(process.exitCode ? 'FAILED' : 'ALL OK');
