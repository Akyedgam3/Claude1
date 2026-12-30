// التحقق من «تسجيل الدخول بغوغل» (Firebase Auth، مشروع wazn-5d0f2): توقيع RS256 بمفاتيح غوغل العامة، والمشروع، والمدة.
export const FIREBASE_PROJECT = 'wazn-5d0f2';
const JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

export interface GoogleUser {
  uid: string;
  email: string;
  name: string;
}

let cache: { at: number; keys: JsonWebKey[]; url: string } | null = null;

async function keys(url: string): Promise<JsonWebKey[]> {
  if (cache && cache.url === url && Date.now() - cache.at < 3_600_000) return cache.keys;
  const r = await fetch(url);
  if (!r.ok) throw new Error('ما قدرنا نتأكد من حساب غوغل. جرّب بعد شوي.');
  const j = (await r.json()) as { keys: JsonWebKey[] };
  cache = { at: Date.now(), keys: j.keys, url };
  return j.keys;
}

const b64 = (s: string): Uint8Array => {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

/** بيرجّع المستخدم إذا التوكن صحيح، وإلا بيرمي خطأ. `jwksUrl` للتجربة بس. */
export async function verifyGoogleIdToken(token: string, jwksUrl = JWKS, project = FIREBASE_PROJECT, now = Date.now()): Promise<GoogleUser> {
  const bad = (): never => { throw new Error('تسجيل الدخول بغوغل ما زبط. جرّب مرة تانية.'); };
  const parts = String(token ?? '').split('.');
  if (parts.length !== 3 || token.length > 4096) bad();
  let head: { alg?: string; kid?: string }, p: Record<string, unknown>;
  try {
    head = JSON.parse(new TextDecoder().decode(b64(parts[0]!)));
    p = JSON.parse(new TextDecoder().decode(b64(parts[1]!)));
  } catch { return bad(); }
  if (head.alg !== 'RS256' || !head.kid) bad();
  const jwk = (await keys(jwksUrl)).find((k) => (k as { kid?: string }).kid === head.kid);
  if (!jwk) bad();
  const key = await crypto.subtle.importKey('jwk', { ...jwk!, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64(parts[2]!), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) bad();
  const t = Math.floor(now / 1000);
  if (p.aud !== project || p.iss !== `https://securetoken.google.com/${project}`) bad();
  if (typeof p.exp !== 'number' || p.exp < t - 60 || typeof p.iat !== 'number' || p.iat > t + 300) bad();
  if (typeof p.sub !== 'string' || !p.sub || p.sub.length > 128) bad();
  return { uid: p.sub as string, email: String(p.email ?? '').slice(0, 120), name: String(p.name ?? '').slice(0, 80) };
}
