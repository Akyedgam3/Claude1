// تجربة حقيقية على Worker محلي: npx wrangler dev --port 8799 --var CREATE_KEY:dev ثم npx tsx cloud-svc/e2e.mts
const B = process.env['CLOUD_URL'] ?? 'http://127.0.0.1:8799';
const co = 'shop' + Date.now().toString(36);
const post = async (op: string, body: unknown, h: Record<string, string> = {}) => {
  const t = Date.now();
  const r = await fetch(`${B}/api/c/${co}/${op}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(body) });
  const j = (await r.json()) as Record<string, any>;
  return { status: r.status, j, ms: Date.now() - t };
};
const ok = (c: unknown, w: string) => { console.log(c ? '✓' : '✗', w); if (!c) process.exitCode = 1; };
ok((await post('create', { name: 'x', activity: 'general', baseCurrency: 'USD', owner: { username: 'o', displayName: 'O', password: 'secret1' } })).status === 403, 'create refused without key');
const c = await post('create', { name: 'محل', activity: 'general', baseCurrency: 'USD', owner: { username: 'owner', displayName: 'المالك', password: 'secret1' } }, { 'X-Create-Key': 'dev' });
ok(c.j['ok'], `company created (${c.ms}ms)`);
ok((await post('login', { username: 'owner', password: 'nope' })).status === 400, 'wrong password refused');
const a = await post('login', { username: 'owner', password: 'secret1' });
const b = await post('login', { username: 'owner', password: 'secret1' });
ok(a.j['token'] && b.j['token'], `two sessions (${a.ms}ms login)`);
const ta = a.j['token'], tb = b.j['token'];
const call = (t: string, method: string, args: unknown[]) => post('call', { token: t, method, args });
await call(ta, 'saveItem', [{ id: 'x', code: 'X', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 500, priceCurrency: 'USD' }]);
await call(ta, 'adjustStock', [{ kind: 'opening', date: '2026-12-01', lines: [{ itemId: 'x', qty: 100000, unitCost: 200 }] }]);
const s0 = (await post('snapshot', { token: tb })).j['seq'];
// 500 فاتورة بالتتابع + قياس الزمن
const times: number[] = [];
for (let i = 0; i < 500; i++) {
  const r = await call(i % 2 ? ta : tb, 'postInvoice', [{ kind: 'sale', date: '2026-12-01', paid: 500, lines: [{ itemId: 'x', qty: 1, price: 500 }] }]);
  if (r.status !== 200) { ok(false, 'invoice ' + i + ' ' + JSON.stringify(r.j)); break; }
  times.push(r.ms);
}
times.sort((x, y) => x - y);
console.log('invoice ms: p50', times[250], 'p95', times[475], 'max', times[499]);
const ev = await post('events', { token: ta, seq: s0 });
ok(ev.j['items'].length >= 500, `other session sees the diff (${ev.j['items'].length} events, ${ev.ms}ms)`);
const snap = await post('snapshot', { token: tb });
ok(snap.j['state'].invoices.length === 500, `full snapshot has 500 invoices (${snap.ms}ms, ${(JSON.stringify(snap.j).length / 1024).toFixed(0)}KB)`);
// 20 طلب متوازي: الـDO بيسلسلها وأرقام الفواتير بتضل فريدة
const par = await Promise.all(Array.from({ length: 20 }, () => call(ta, 'postInvoice', [{ kind: 'sale', date: '2026-12-01', paid: 500, lines: [{ itemId: 'x', qty: 1, price: 500 }] }])));
const nums = par.map((r) => r.j['value']?.number);
ok(new Set(nums).size === 20, 'parallel invoices have unique numbers');
