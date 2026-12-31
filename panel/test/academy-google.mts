// تسجيل الدخول بغوغل بالدورات: مفاتيح غوغل وهمية على 8796.
// cd panel && npx wrangler dev --port 8789 --persist-to /tmp/acadg --var GOOGLE_JWKS:http://127.0.0.1:8796/jwks ؛ بعدين npx tsx panel/test/academy-google.mts
import http from 'node:http';
import crypto from 'node:crypto';

const BASE = process.env['PANEL_URL'] ?? 'http://127.0.0.1:8789';
const fails: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) fails.push(what); console.log(ok ? '✓' : '✗', what); };
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const srv = http.createServer((_, res) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ keys: [jwk] })); }).listen(8796);
const b64 = (o: unknown) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const idToken = (sub: string, over: Record<string, unknown> = {}, key = privateKey) => {
  const t = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'RS256', kid: 'k1', typ: 'JWT' })}.${b64({ iss: 'https://securetoken.google.com/wazn-5d0f2', aud: 'wazn-5d0f2', sub, iat: t, exp: t + 3600, email: `${sub}@gmail.com`, name: 'سامر العلي', ...over })}`;
  return `${body}.${crypto.sign('sha256', Buffer.from(body), key).toString('base64url')}`;
};
const ac = async (path: string, body?: unknown, token?: string) => {
  const r = await fetch(`${BASE}/api/academy/${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, data: (await r.json()) as any };
};
try {
  const u = 'u' + Date.now();
  check((await ac('google', { idToken: idToken(u, {}, other.privateKey) })).data.error?.includes('غوغل'), 'forged signature refused');
  check((await ac('google', { idToken: idToken(u, { aud: 'other-project' }) })).data.error, 'other Firebase project refused');
  check((await ac('google', { idToken: idToken(u, { exp: Math.floor(Date.now() / 1000) - 3600 }) })).data.error, 'expired token refused');
  const first = await ac('google', { idToken: idToken(u) });
  check(first.data.need === 'phone' && first.data.name === 'سامر العلي', 'first time asks for the phone, name prefilled');
  check((await ac('google', { idToken: idToken(u), phone: '0933', name: 'سامر العلي' })).data.error?.includes('رقم'), 'bad phone refused');
  const phone = '09' + String(Date.now()).slice(-8);
  const reg = await ac('google', { idToken: idToken(u), phone, name: 'سامر العلي' });
  check(/^[0-9a-f]{64}$/.test(reg.data.token), 'new trainee by Google gets a session');
  const me = await ac('me', undefined, reg.data.token);
  check(me.data.name === 'سامر العلي' && me.data.google === `${u}@gmail.com`, 'me shows the Google email');
  const again = await ac('google', { idToken: idToken(u) });
  check(/^[0-9a-f]{64}$/.test(again.data.token), 'next time Google alone logs in');

  // رقم مسجّل بكلمة سر: الربط بدو كلمة السر
  const phone2 = '09' + String(Date.now() + 7).slice(-8);
  await ac('register', { name: 'رنا الحسن', phone: phone2, password: 'secret9', nid: '11122233344', mother: 'ليلى', birth: '1999-03-03', sex: 'f' });
  const v = 'v' + Date.now();
  check((await ac('google', { idToken: idToken(v), phone: phone2, name: 'أي حدا' })).data.need === 'password', 'existing number needs its password to link');
  check((await ac('google', { idToken: idToken(v), phone: phone2, password: 'wrong' })).data.need === 'password', 'wrong password does not link');
  const link = await ac('google', { idToken: idToken(v), phone: phone2, password: 'secret9' });
  check(/^[0-9a-f]{64}$/.test(link.data.token) && (await ac('me', undefined, link.data.token)).data.name === 'رنا الحسن', 'linked with the right password, name kept');
  check(/^[0-9a-f]{64}$/.test((await ac('login', { phone: phone2, password: 'secret9' })).data.token), 'password login still works after linking');
  check((await ac('google', { idToken: idToken('w' + Date.now()), phone: phone2, password: 'secret9' })).data.error?.includes('تاني'), 'a second Google account cannot take a linked number');
} finally {
  srv.close();
}
console.log(fails.length ? `\n${fails.length} failed` : '\nall passed');
process.exit(fails.length ? 1 : 0);
