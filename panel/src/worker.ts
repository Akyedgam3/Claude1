// لوحة إدارة وزن على النت (Cloudflare Worker + Durable Object):
// - صاحب البرنامج: كل شي (الزباين، الوكلاء، الباقات، التحديثات، الإعدادات، سجل النشاط).
// - الوكيل: رصيده وزباينه بس، وبيفعّل ويجدد من رصيده.
// كل تغيير بيأثر على قائمة الحالة بينشر feed.txt لحالو على GitHub (mizan-updates) بعد ثواني.
// البيانات كلها بـ Durable Object واحد (بيتنفذ طلب ورا طلب، فما في تضارب برصيد الوكيل).
import { DurableObject } from 'cloudflare:workers';
import { agentBalance, agentPlan as agentPlanOf, agentCloud, agentApi, agentLite, type AgentSvc, apiActive, svcActive, AGENT_DEFAULT_DEVICES, AGENT_TIERS, POINT_TIERS, POINT_UNIT, RegistryCore, type Agent, type AgentKind, type Customer, type RegistryFile } from '../../admin/registry-core';
import { PLANS, publicKeyFromPrivate, signText, type FeedStatus, type Plan } from '../../src/license/format';
import { LOGO_PNG } from './logo';
import { COURSES, DEFAULT_ACADEMY, OFFER_COURSES, OFFER_NAMES, RECEIPT_MAX, REVIEW_HOURS, TSESSION_DAYS, GOVS, certStage, cleanProfile, cleanSettings, cleanShip, easyPassword, enrollActive, grant, normalizePhone, normalizeTxn, priceOf, publicConfig, receiptType, traineeView, type AcademyOrder, type AcademySettings, type CourseId, type OfferId, type Trainee, type TraineeProfile } from './academy';
import { EXAM_GRACE_MS, certCode, grade, gradeWord, makePaper, paperView, type ExamPaper } from './exam';
import UI from './ui.html';
import APP_JS from './app.js.txt';
import qrcode from 'qrcode-generator';
import { LinkDO, parseLinkToken, tokenOf } from './link';
import { verifyGoogleIdToken } from './google-id';
export { LinkDO };
import { BOT_MODELS, PAUSE_MS, askClaude, newConv, parseEvents, pushMsg, remember, sendText, signatureOk, typing, userName, type BotSettings, type Conv } from './messenger';
import { fulfillOrder, money, priceCart, shopCatalog, type Buyer, type OrderResult, type PricedLine } from '../../admin/shop-core';

export interface Env {
  REGISTRY: DurableObjectNamespace<RegistryDO>;
  /** «ربط الموقع (API)»: Durable Object لكل محل (المواد وطلبات الموقع). */
  LINK: DurableObjectNamespace<LinkDO>;
  /** مفتاح تشفير الأسرار المخزّنة (المفتاح الخاص ورمز GitHub)، سر بـ wrangler secret. */
  SECRET_KEY: string;
  /** رمز الإعداد لأول مرة (إنشاء حساب المدير)، سر بـ wrangler secret. */
  SETUP_CODE: string;
  /** المفتاح العام اللي لازم يطابق المفتاح الخاص المرفوع (المفتاح الحقيقي تبع البرنامج). */
  EXPECTED_PUBLIC_KEY: string;
  /** مستودع الموقع وملف القائمة. */
  FEED_REPO: string;
  FEED_PATH: string;
  FEED_BRANCH: string;
  /** عنوان خدمة «وزن سحابي» (cloud-svc) ومفتاحها (سر). بدونهن الميزة مطفية. */
  CLOUD_SVC_URL?: string;
  CLOUD_SVC_KEY?: string;
  /** للتجربة بس: مدة صلاحية تأكيد كلمة السر بالثواني (الافتراضي ربع ساعة) */
  REAUTH_SECONDS?: string;
  /** للتجربة بس: عنوان PayPal وهمي */
  PAYPAL_API?: string;
  /** للتجربة بس: عنوان Paymera eGate وهمي */
  PAYMERA_API?: string;
  /** للتجربة بس: Claude API وفيسبوك Graph وهميين (بوت ماسنجر) */
  ANTHROPIC_API?: string;
  GRAPH_API?: string;
  /** للتجربة بس: مفاتيح غوغل العامة (تسجيل الدخول بغوغل بالدورات) */
  GOOGLE_JWKS?: string;
}

/** طلب من متجر الموقع */
interface ShopOrder {
  id: string;
  status: 'created' | 'paid' | 'failed';
  lines: PricedLine[];
  total: number;
  buyer: Buyer;
  token: string;
  createdAt: string;
  paidAt?: string;
  payer?: string;
  captureId?: string;
  result?: OrderResult;
  error?: string;
  /** الدفع ببطاقة محلية (Paymera): المبلغ بالليرة السورية الجديدة وسعر الصرف وقت الطلب */
  method?: 'paymera';
  paymentId?: string;
  amountSyp?: number;
  rate?: number;
  rrn?: string;
  /** طلب بوضع التجربة: ما بينعمل كود تفعيل */
  test?: boolean;
}
interface PaymeraSettings {
  apiKey: string;
  terminalId: string;
  mode: 'test' | 'live';
  /** ليرة سورية جديدة لكل دولار */
  rate: number;
}
interface PaypalSettings {
  clientId: string;
  secret: string;
  mode: 'sandbox' | 'live';
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      return new Response(UI, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ...SECURITY_HEADERS } });
    }
    if (req.method === 'GET' && url.pathname === '/app.js') {
      return new Response(APP_JS, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache', ...SECURITY_HEADERS } });
    }
    // «ربط الموقع»: موقع المحل والبرنامج بيحكوا مع Durable Object المحل مباشرة (ما بيمرّوا عاللوحة الرئيسية)
    if (url.pathname.startsWith('/api/v1/') || (url.pathname.startsWith('/api/link/') && url.pathname !== '/api/link/register')) {
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Api-Key', 'Access-Control-Max-Age': '86400' };
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      const t = parseLinkToken(tokenOf(req));
      if (!t) return new Response(JSON.stringify({ error: 'unauthorized', message: 'مفتاح غير صالح' }), { status: 401, headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors } });
      return env.LINK.get(env.LINK.idFromName(t.link)).fetch(req);
    }
    if (url.pathname === '/feed.txt' || url.pathname.startsWith('/api/')) {
      return env.REGISTRY.get(env.REGISTRY.idFromName('main')).fetch(req);
    }
    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

/** رسائل عرض التجربة باليوم (واتساب) */
const PROMO_DAILY = 25;
const SECURITY_HEADERS = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  // السكربت من /app.js بس: حتى لو حدا كتب كود باسم زبون، ما بيتنفّذ
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body, (k, v) => (k === 'account' && v && typeof v === 'object' && 'hash' in v ? { username: (v as { username: string }).username, at: (v as { at: string }).at } : v)), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...headers } });

// ───────────── تشفير وكلمات سر ─────────────

const enc = new TextEncoder();
const dec = new TextDecoder();
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const randomHex = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (text: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));

/** PBKDF2 (عدد دورات معتدل لأن Workers المجاني إلو حد بوقت المعالج؛ كلمات سر الوكلاء عشوائية وطويلة). */
const PBKDF2_ITER = 20_000;
async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: PBKDF2_ITER }, key, 256));
}

function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function aesKey(secret: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(`wazn-panel|${secret}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function seal(secret: string, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(secret), enc.encode(text));
  return `${hex(iv)}.${hex(ct)}`;
}
async function unseal(secret: string, sealed: string): Promise<string> {
  const [iv, ct] = sealed.split('.');
  const bytes = (h: string) => new Uint8Array(h.match(/../g)!.map((x) => parseInt(x, 16)));
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv!) }, await aesKey(secret), bytes(ct!)));
}

/** كلمة سر عشوائية سهلة القراءة (بدون حروف بتتلخبط متل 0 و O). */
function newPassword(len = 12): string {
  const A = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [...crypto.getRandomValues(new Uint8Array(len))].map((b) => A[b % A.length]).join('');
}

// ───────────── التحقق بخطوتين (TOTP، متل Google Authenticator) ─────────────

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function unbase32(text: string): Uint8Array {
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of text.toUpperCase().replace(/[^A-Z2-7]/g, '')) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}
async function totpAt(secret: string, step: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', unbase32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const msg = new Uint8Array(8);
  new DataView(msg.buffer).setUint32(4, step);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const o = h[19]! & 15;
  const n = (((h[o]! & 127) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!) % 1_000_000;
  return String(n).padStart(6, '0');
}
/** الرمز من تطبيق المصادقة (منقبل الدقيقة يلي قبل وبعد لفرق الساعة). */
async function totpOk(secret: string, code: string): Promise<boolean> {
  const c = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return false;
  const step = Math.floor(Date.now() / 30_000);
  for (const d of [-1, 0, 1]) if (sameString(await totpAt(secret, step + d), c)) return true;
  return false;
}

// ───────────── Durable Object: السجل كله ─────────────

type Role = 'owner' | 'agent';
type UserRow = {
  username: string;
  role: Role;
  agent_id: string | null;
  hash: string;
  salt: string;
  disabled: number;
  totp: string | null;
};
interface Session {
  username: string;
  role: Role;
  agentId: string | null;
  /** بصمة رمز الجلسة ووقت آخر تأكيد لكلمة السر */
  tokenHash?: string;
  authAt?: number;
}

const SESSION_DAYS = 30;
/** جلسة المدير أقصر (هو يلي بيتحكم بكل شي). */
const OWNER_SESSION_DAYS = 7;
const MAX_FAILS = 8;
/** قفل الحساب نفسه بيحتاج محاولات أكتر (حتى ما حدا يقفل المدير برّا عن قصد). */
const MAX_USER_FAILS = 20;
/** حد الطلبات لكل عنوان بالدقيقة. */
const RATE_PER_MIN = 240;
const LOCK_MINUTES = 15;
/** عمليات المدير اللي بدها تأكيد كلمة السر من جديد (إذا مر أكتر من ربع ساعة عالدخول أو آخر تأكيد) */
const SENSITIVE = /^\/api\/(backup|import|settings\/(key|github|paypal|paymera|messenger)|agents|agents\/[^/]+\/(reset|login|delete))$/;
const REAUTH_MS = 15 * 60_000;
const PUBLISH_DELAY_MS = 4000;
const DAILY_MS = 24 * 60 * 60_000;
const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

export class RegistryDO extends DurableObject<Env> {
  private sql: SqlStorage;
  private reg: RegistryCore | null = null;
  private regKey = '';
  /** نسخة JSON من كل زبون ووكيل محفوظة، لحتى نكتب يلي تغيّر بس. */
  private saved = new Map<string, string>();
  private savedLog = new WeakSet<object>();
  private rate = new Map<string, { n: number; t: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS ent (k TEXT PRIMARY KEY, v TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, v TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, role TEXT NOT NULL, agent_id TEXT, hash TEXT NOT NULL, salt TEXT NOT NULL, disabled INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, username TEXT NOT NULL, expires INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS invoices (n INTEGER PRIMARY KEY AUTOINCREMENT, v TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS fails (k TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, created INTEGER NOT NULL, v TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS mconv (psid TEXT PRIMARY KEY, updated INTEGER NOT NULL, v TEXT NOT NULL)`);
    // الدورات: المتدربين، جلساتهم، طلبات الدفع، والإيصالات (لحالها لأنها كبيرة)
    this.sql.exec(`CREATE TABLE IF NOT EXISTS trainees (phone TEXT PRIMARY KEY, v TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS tsessions (token TEXT PRIMARY KEY, phone TEXT NOT NULL, expires INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS aorders (id TEXT PRIMARY KEY, created INTEGER NOT NULL, phone TEXT NOT NULL, status TEXT NOT NULL, txn TEXT NOT NULL, fhash TEXT NOT NULL, v TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS areceipts (id TEXT PRIMARY KEY, created INTEGER NOT NULL, data TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS exams (id TEXT PRIMARY KEY, phone TEXT NOT NULL, course TEXT NOT NULL, started INTEGER NOT NULL, v TEXT NOT NULL)`);
    try {
      this.sql.exec(`ALTER TABLE users ADD COLUMN totp TEXT`);
    } catch {
      // العمود موجود
    }
    try {
      // وقت آخر تأكيد لكلمة السر بهالجلسة (للعمليات الحساسة)
      this.sql.exec(`ALTER TABLE sessions ADD COLUMN auth_at INTEGER NOT NULL DEFAULT 0`);
    } catch {
      // العمود موجود
    }
  }

  // ── تخزين ──

  /** حجم قاعدة البيانات (SQLite بالـDurable Object، الحد 5GB بالخطة المجانية) */
  private storageInfo() {
    const count = (t: string) => this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`).toArray()[0]?.n ?? 0;
    return { bytes: this.sql.databaseSize, limit: 5 * 1024 * 1024 * 1024, rows: { ent: count('ent'), log: count('log'), invoices: count('invoices'), orders: count('orders'), users: count('users') } };
  }

  private kvGet(k: string): string | null {
    const r = this.sql.exec<{ v: string }>(`SELECT v FROM kv WHERE k = ?`, k).toArray()[0];
    return r?.v ?? null;
  }
  private kvSet(k: string, v: string | null): void {
    if (v === null) this.sql.exec(`DELETE FROM kv WHERE k = ?`, k);
    else this.sql.exec(`INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`, k, v);
  }

  private async privateKey(): Promise<string | null> {
    const s = this.kvGet('secret:privateKey');
    return s ? unseal(this.env.SECRET_KEY, s) : null;
  }

  /** السجل بالذاكرة (بينحمّل مرة وحدة). بدون مفتاح خاص منقدر نقرا بس. */
  private async registry(): Promise<RegistryCore> {
    const key = (await this.privateKey()) ?? '';
    if (this.reg && this.regKey === key) return this.reg;
    this.saved.clear();
    const data: RegistryFile = { customers: [], agents: [], log: [] };
    for (const row of this.sql.exec<{ k: string; v: string }>(`SELECT k, v FROM ent`)) {
      this.saved.set(row.k, row.v);
      const obj = JSON.parse(row.v);
      if (row.k.startsWith('c:')) data.customers.push(obj as Customer);
      else if (row.k.startsWith('a:')) data.agents!.push(obj as Agent);
    }
    data.customers.sort((a, b) => (a.issuedAt < b.issuedAt ? -1 : 1));
    data.agents!.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    const upd = this.kvGet('update');
    if (upd) data.update = JSON.parse(upd);
    const rates = this.kvGet('rates');
    if (rates) data.rates = JSON.parse(rates);
    const lp = this.kvGet('lastPublished');
    if (lp) data.lastPublished = lp;
    for (const row of this.sql.exec<{ v: string }>(`SELECT v FROM (SELECT id, v FROM log ORDER BY id DESC LIMIT 5000) ORDER BY id`)) {
      const e = JSON.parse(row.v);
      this.savedLog.add(e);
      data.log!.push(e);
    }
    const cards = this.kvGet('cards');
    if (cards) data.cards = JSON.parse(cards);
    this.reg = new RegistryCore(data, key, (d) => this.persist(d));
    this.regKey = key;
    // الزباين القدام بياخدوا كود قصير كمان (مفيد لإعادة التنصيب)
    this.reg.ensureCodes();
    void this.ensureDaily();
    return this.reg;
  }

  private persist(d: RegistryFile): void {
    const seen = new Set<string>();
    const write = (k: string, obj: unknown) => {
      seen.add(k);
      const v = JSON.stringify(obj);
      if (this.saved.get(k) === v) return;
      this.sql.exec(`INSERT INTO ent (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`, k, v);
      this.saved.set(k, v);
    };
    for (const c of d.customers) write(`c:${c.id}`, c);
    for (const a of d.agents ?? []) write(`a:${a.id}`, a);
    for (const k of [...this.saved.keys()]) {
      if (!seen.has(k)) {
        this.sql.exec(`DELETE FROM ent WHERE k = ?`, k);
        this.saved.delete(k);
      }
    }
    this.kvSet('update', d.update ? JSON.stringify(d.update) : null);
    this.kvSet('rates', d.rates ? JSON.stringify(d.rates) : null);
    this.kvSet('cards', d.cards?.length ? JSON.stringify(d.cards) : null);
    this.kvSet('lastPublished', d.lastPublished ?? null);
    for (const e of d.log ?? []) {
      if (this.savedLog.has(e)) continue;
      this.sql.exec(`INSERT INTO log (v) VALUES (?)`, JSON.stringify(e));
      this.savedLog.add(e);
    }
    this.sql.exec(`DELETE FROM log WHERE id <= (SELECT MAX(id) FROM log) - 5000`);
  }

  // ── جلسات ──

  private cookieToken(req: Request): string | null {
    const m = /(?:^|;\s*)wazn_s=([a-f0-9]{64})/.exec(req.headers.get('Cookie') ?? '');
    return m?.[1] ?? null;
  }

  private async session(req: Request): Promise<Session | null> {
    const token = this.cookieToken(req);
    if (!token) return null;
    const h = await sha256(token);
    const s = this.sql.exec<{ username: string; expires: number; auth_at: number }>(`SELECT username, expires, auth_at FROM sessions WHERE token = ?`, h).toArray()[0];
    if (!s || s.expires < Date.now()) return null;
    const u = this.sql.exec<UserRow>(`SELECT * FROM users WHERE username = ?`, s.username).toArray()[0];
    if (!u || u.disabled) return null;
    if (u.role === 'agent') {
      const a = (await this.registry()).agents.find((x) => x.id === u.agent_id);
      if (!a || !a.active) return null;
    }
    return { username: u.username, role: u.role, agentId: u.agent_id, tokenHash: h, authAt: s.auth_at ?? 0 };
  }

  private async newSession(username: string): Promise<string> {
    const token = randomHex(32);
    const role = this.sql.exec<{ role: string }>(`SELECT role FROM users WHERE username = ?`, username).toArray()[0]?.role;
    const days = role === 'owner' ? OWNER_SESSION_DAYS : SESSION_DAYS;
    this.sql.exec(`INSERT INTO sessions (token, username, expires, auth_at) VALUES (?, ?, ?, ?)`, await sha256(token), username, Date.now() + days * 86_400_000, Date.now());
    this.sql.exec(`DELETE FROM sessions WHERE expires < ?`, Date.now());
    return `wazn_s=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${days * 86400}`;
  }

  private tooMany(k: string, max = MAX_FAILS): boolean {
    const r = this.sql.exec<{ n: number; until: number }>(`SELECT n, until FROM fails WHERE k = ?`, k).toArray()[0];
    return !!r && r.n >= max && r.until > Date.now();
  }
  private fail(k: string): void {
    const r = this.sql.exec<{ n: number; until: number }>(`SELECT n, until FROM fails WHERE k = ?`, k).toArray()[0];
    const n = r && r.until > Date.now() ? r.n + 1 : 1;
    this.sql.exec(`INSERT INTO fails (k, n, until) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET n = excluded.n, until = excluded.until`, k, n, Date.now() + LOCK_MINUTES * 60_000);
  }

  private async setPassword(username: string, password: string): Promise<void> {
    const salt = randomHex(16);
    this.sql.exec(`UPDATE users SET hash = ?, salt = ? WHERE username = ?`, await hashPassword(password, salt), salt, username);
    this.sql.exec(`DELETE FROM sessions WHERE username = ?`, username);
  }

  private async createUser(username: string, password: string, role: Role, agentId: string | null): Promise<void> {
    if (!USERNAME_RE.test(username)) throw new HttpError(400, 'اسم المستخدم: 3–32 حرف إنكليزي صغير أو رقم (مسموح . _ -)');
    if (this.sql.exec(`SELECT 1 FROM users WHERE username = ?`, username).toArray().length) throw new HttpError(400, 'اسم المستخدم مستعمل');
    const salt = randomHex(16);
    this.sql.exec(`INSERT INTO users (username, role, agent_id, hash, salt, disabled, created) VALUES (?, ?, ?, ?, ?, 0, ?)`, username, role, agentId, await hashPassword(password, salt), salt, new Date().toISOString());
  }

  // ── نشر قائمة الحالة ──

  private schedulePublish(): void {
    this.kvSet('dirty', '1');
    void this.ctx.storage.setAlarm(Date.now() + PUBLISH_DELAY_MS);
  }

  override async alarm(): Promise<void> {
    // كل يوم منعيد النشر: اشتراكات «عن بعد» اللي خلصت مدتها بتوقف لحالها بالقائمة
    const daily = Number(this.kvGet('nextDaily') ?? 0);
    const due = Date.now() >= daily;
    if (due) await this.svcSync();
    if (due) await this.linkSyncAll();
    if (this.kvGet('dirty') === '1' || due) await this.publish();
    if (due) this.kvSet('nextDaily', String(Date.now() + DAILY_MS));
    await this.ensureDaily();
  }

  /** في منبّه دايماً (للنشر اليومي)، ما بيمسح منبّه نشر أقرب. */
  private async ensureDaily(): Promise<void> {
    const next = Number(this.kvGet('nextDaily') ?? 0) || Date.now() + DAILY_MS;
    if (!this.kvGet('nextDaily')) this.kvSet('nextDaily', String(next));
    const cur = await this.ctx.storage.getAlarm();
    if (cur === null || cur > next) await this.ctx.storage.setAlarm(next);
  }

  /** كل يوم: حالة «ربط الموقع» لكل المحلات (اللي خلصت مدتها بتوقف). */
  private async linkSyncAll(): Promise<void> {
    const reg = await this.registry();
    const seen = new Set<string>();
    for (const c of reg.customers) {
      if (!c.apiLink || seen.has(c.apiLink)) continue;
      seen.add(c.apiLink);
      try { await this.linkState(c); } catch { /* بنعيد بكرا */ }
    }
  }

  /** نداء لخدمة «وزن سحابي» (بالمفتاح). */
  private async svcCall(company: string, op: string, body: unknown = {}): Promise<Record<string, unknown>> {
    if (!this.env.CLOUD_SVC_URL || !this.env.CLOUD_SVC_KEY) throw new HttpError(400, 'خدمة وزن السحابي مو مفعّلة باللوحة (CLOUD_SVC_URL / CLOUD_SVC_KEY)');
    const r = await fetch(`${this.env.CLOUD_SVC_URL.replace(/\/$/, '')}/api/c/${encodeURIComponent(company)}/${op}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Create-Key': this.env.CLOUD_SVC_KEY },
      body: JSON.stringify(body),
    });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) throw new HttpError(400, String(j['error'] ?? 'فشل نداء السيرفر'));
    return j;
  }

  /** بيفتح (أول مرة) أو بيجدّد اشتراك «وزن سحابي» لزبون، وبيزامن الإيقاف مع السيرفر. */
  private async svcSubscribe(reg: RegistryCore, id: string, o: { agentId?: string; plan: Plan; company: string; name: string; activity: string; baseCurrency: string; ownerUser: string; ownerPass: string }) {
    const before = reg.customers.find((c) => c.id === id);
    if (!before) throw new HttpError(404, 'الزبون غير موجود');
    const first = !before.svcCompany;
    if (first && (!o.ownerUser.trim() || o.ownerPass.length < 6)) throw new HttpError(400, 'اسم المالك وكلمة سر (6 أحرف على الأقل) مطلوبين');
    const viaAgent = o.agentId ? reg.agentSetSvc(o.agentId, id, o.plan, o.company) : null;
    const c = viaAgent ? viaAgent.customer : reg.setSvcPlan(id, o.plan, o.company);
    try {
      if (first) await this.svcCall(c.svcCompany!, 'create', { name: o.name || c.name, activity: o.activity, baseCurrency: o.baseCurrency, owner: { username: o.ownerUser.trim(), displayName: o.ownerUser.trim(), password: o.ownerPass } });
      await this.svcCall(c.svcCompany!, 'suspend', { on: false });
    } catch (e) {
      // إذا فشل إنشاء الشركة منرجّع السجل متل ما كان (ما يضل اشتراك بلا شركة)
      if (viaAgent) reg.undoAgentSvc(o.agentId!, id, first);
      else if (first) reg.clearSvc(id);
      throw e;
    }
    return c;
  }

  /** يومياً: أي شركة سحابية خلص اشتراكها بتصير للقراءة بس (والمجدّدة بترجع). */
  private async svcSync(): Promise<void> {
    if (!this.env.CLOUD_SVC_URL || !this.env.CLOUD_SVC_KEY) return;
    const reg = await this.registry();
    for (const c of reg.customers) {
      if (!c.svcCompany) continue;
      try { await this.svcCall(c.svcCompany, 'suspend', { on: !svcActive(c) }); } catch { /* بنعيد بكرا */ }
    }
  }

  /** بيوقّع القائمة وبيرفعها على GitHub (والبرامج بتقراها من هناك). */
  private async publish(): Promise<{ ok: boolean; message: string }> {
    const reg = await this.registry();
    if (!(await this.privateKey())) return this.publishStatus(false, 'ما في مفتاح توقيع. ارفعه من الإعدادات.');
    const { text, issuedAt } = reg.buildFeed();
    this.kvSet('feed', text);
    this.kvSet('dirty', null);
    const tokenSealed = this.kvGet('secret:github');
    if (!tokenSealed) return this.publishStatus(false, 'القائمة جاهزة بس ما في رمز GitHub لرفعها. ضيفه من الإعدادات.');
    try {
      const token = await unseal(this.env.SECRET_KEY, tokenSealed);
      const api = `https://api.github.com/repos/${this.env.FEED_REPO}/contents/${this.env.FEED_PATH}`;
      const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'wazn-panel', 'X-GitHub-Api-Version': '2022-11-28' };
      const put = async () => {
        const cur = await fetch(`${api}?ref=${this.env.FEED_BRANCH}`, { headers });
        const sha = cur.ok ? ((await cur.json()) as { sha: string }).sha : undefined;
        return fetch(api, {
          method: 'PUT',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: `feed: نشر تلقائي ${issuedAt.slice(0, 16)}`, content: btoa(text), branch: this.env.FEED_BRANCH, ...(sha ? { sha } : {}) }),
        });
      };
      let r = await put();
      if (r.status === 409) r = await put(); // حدا تاني رفع بنفس اللحظة
      if (!r.ok) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 200)}`);
      // jsDelivr بيخزّن نسخة قديمة لساعات
      await fetch(`https://purge.jsdelivr.net/gh/${this.env.FEED_REPO}@${this.env.FEED_BRANCH}/${this.env.FEED_PATH}`).catch(() => undefined);
      return this.publishStatus(true, 'انتشرت القائمة');
    } catch (e) {
      this.kvSet('dirty', '1');
      await this.ctx.storage.setAlarm(Date.now() + 60_000); // منعيد بعد دقيقة
      return this.publishStatus(false, `ما قدرنا نرفع القائمة: ${(e as Error).message}`);
    }
  }

  private publishStatus(ok: boolean, message: string): { ok: boolean; message: string } {
    this.kvSet('publishStatus', JSON.stringify({ ok, message, at: new Date().toISOString() }));
    return { ok, message };
  }

  private invoices(): Record<string, unknown>[] {
    return this.sql.exec<{ n: number; v: string }>(`SELECT n, v FROM invoices ORDER BY n DESC LIMIT 300`).toArray().map((r) => ({ n: r.n, ...(JSON.parse(r.v) as object) }));
  }

  // ── الطلبات ──

  override async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    try {
      // فيسبوك بيبعت من عناوين كتير ومش من صفحتنا، فقبل حد الطلبات وفحص X-Wazn
      if (url.pathname === '/api/messenger/webhook') return await this.messengerWebhook(req, url);
      // حد الطلبات لكل عنوان (حماية من الإغراق)
      const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
      const now = Date.now();
      const r = this.rate.get(ip);
      if (!r || now - r.t > 60_000) this.rate.set(ip, { n: 1, t: now });
      else if (++r.n > RATE_PER_MIN) return json({ error: 'طلبات كتير، استنى دقيقة' }, 429);
      if (this.rate.size > 5000) this.rate.clear();
      // حجم الطلب: الاستيراد كبير، إعلان التحديث فيه صورة، والباقي صغير
      const max = url.pathname === '/api/import' ? 8_000_000 : url.pathname === '/api/update' ? 400_000 : url.pathname === '/api/academy/order' ? RECEIPT_MAX + 20_000 : 64_000;
      if (Number(req.headers.get('Content-Length') ?? 0) > max) return json({ error: 'الطلب كبير كتير' }, 413);
      if (url.pathname === '/feed.txt') {
        const feed = this.kvGet('feed');
        return feed ? new Response(feed, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } }) : new Response('', { status: 404 });
      }
      if (url.pathname === '/api/redeem') return await this.redeem(req);
      if (url.pathname === '/api/account/login') return await this.accountLogin(req);
      if (url.pathname === '/api/trial') return await this.selfTrial(req);
      if (url.pathname === '/api/contacts') return await this.contacts(req);
      if (url.pathname === '/api/link/register') return await this.linkRegister(req);
      if (url.pathname.startsWith('/api/shop/')) return await this.shop(req, url.pathname);
      if (url.pathname.startsWith('/api/academy/')) return await this.academy(req, url.pathname);
      if (req.method === 'POST') {
        // الطلبات من صفحتنا بس (الكوكي SameSite=Strict، وهاد حماية زيادة)
        if (req.headers.get('X-Wazn') !== '1') throw new HttpError(403, 'غير مصرح');
        const origin = req.headers.get('Origin');
        if (origin && origin !== url.origin) throw new HttpError(403, 'غير مصرح');
      }
      const raw = req.method === 'POST' ? await req.text() : '';
      if (raw.length > max) return json({ error: 'الطلب كبير كتير' }, 413);
      let body: Record<string, unknown> = {};
      try {
        body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      } catch {
        body = {};
      }
      return await this.route(req, url.pathname, body);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      return json({ error: (e as Error).message || 'خطأ' }, 400);
    }
  }

  // ── الدورات ──

  private academySettings(): AcademySettings {
    const v = this.kvGet('academy');
    if (!v) return DEFAULT_ACADEMY;
    const o = JSON.parse(v) as Partial<AcademySettings>;
    return { ...DEFAULT_ACADEMY, ...o, prices: { ...DEFAULT_ACADEMY.prices, ...o.prices }, retake: { ...DEFAULT_ACADEMY.retake, ...o.retake }, episodes: { ...DEFAULT_ACADEMY.episodes, ...o.episodes } };
  }
  private traineeGet(phone: string): Trainee | null {
    const r = this.sql.exec<{ v: string }>(`SELECT v FROM trainees WHERE phone = ?`, phone).toArray()[0];
    return r ? (JSON.parse(r.v) as Trainee) : null;
  }
  private traineePut(t: Trainee): void {
    this.sql.exec(`INSERT INTO trainees (phone, v) VALUES (?, ?) ON CONFLICT(phone) DO UPDATE SET v = excluded.v`, t.phone, JSON.stringify(t));
  }
  private aorderGet(id: string): AcademyOrder | null {
    const r = this.sql.exec<{ v: string }>(`SELECT v FROM aorders WHERE id = ?`, id).toArray()[0];
    return r ? (JSON.parse(r.v) as AcademyOrder) : null;
  }
  private aorderPut(o: AcademyOrder): void {
    this.sql.exec(`INSERT INTO aorders (id, created, phone, status, txn, fhash, v) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET status = excluded.status, v = excluded.v`, o.id, Date.parse(o.created), o.phone, o.status, o.txn, o.fileHash, JSON.stringify(o));
  }
  private aordersOf(phone: string): AcademyOrder[] {
    return this.sql.exec<{ v: string }>(`SELECT v FROM aorders WHERE phone = ? ORDER BY created DESC LIMIT 30`, phone).toArray().map((r) => JSON.parse(r.v) as AcademyOrder);
  }
  private async traineeSession(req: Request): Promise<Trainee | null> {
    const m = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('Authorization') ?? '');
    if (!m) return null;
    const r = this.sql.exec<{ phone: string; expires: number }>(`SELECT phone, expires FROM tsessions WHERE token = ?`, await sha256(m[1]!)).toArray()[0];
    if (!r || r.expires < Date.now()) return null;
    return this.traineeGet(r.phone);
  }
  private async newTraineeSession(phone: string): Promise<string> {
    const token = randomHex(32);
    this.sql.exec(`INSERT INTO tsessions (token, phone, expires) VALUES (?, ?, ?)`, await sha256(token), phone, Date.now() + TSESSION_DAYS * 86_400_000);
    this.sql.exec(`DELETE FROM tsessions WHERE expires < ?`, Date.now());
    return token;
  }
  /** رابط نسخة التدريب: موقّع بمفتاح التراخيص، فيه المستويات الشغّالة وآخر يوم */
  private async trainToken(t: Trainee): Promise<{ token: string; exp: string } | null> {
    const active = (Object.keys(COURSES) as CourseId[]).filter((c) => enrollActive(t.enroll[c]));
    if (!active.length) return null;
    const pk = await this.privateKey();
    if (!pk) throw new Error('نسخة التدريب مش جاهزة حالياً. تواصل معنا عالواتساب.');
    const exp = active.map((c) => t.enroll[c]!.until).sort().at(-1)!;
    const id = (await sha256(`train|${t.phone}`)).slice(0, 12);
    return { token: signText({ t: 'train', id, name: t.name, c: active, exp }, pk), exp };
  }

  /** البيانات الرسمية: الرقم الوطني ما بيتكرّر بين حسابين */
  private setProfile(t: Trainee, p: TraineeProfile): void {
    const owner = this.kvGet(`nid:${p.nid}`);
    if (owner && owner !== t.phone && this.traineeGet(owner)) throw new HttpError(400, 'هالرقم الوطني مسجّل بحساب تاني. إذا في غلط راسلنا عالواتساب.');
    if (t.profile && t.profile.nid !== p.nid) this.kvSet(`nid:${t.profile.nid}`, null);
    t.profile = p;
    this.kvSet(`nid:${p.nid}`, t.phone);
  }
  /** رمز الأمان: توقيع HMAC على رقم الشهادة والاسم والرقم الوطني (8 حروف). أي تغيير بالاسم بيكسرو. */
  private async certSeal(cert: string, t: Trainee): Promise<string> {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(`cert-seal|${this.env.SECRET_KEY}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${cert}|${t.name}|${t.profile?.nid ?? ''}`)));
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 8; i++) out += A[h[i] % 32];
    return `${out.slice(0, 4)}-${out.slice(4)}`;
  }
  /** الشهادات اللي لسا ما انبعتت (للإشعار باللوحة) */
  private certQueue(): { phone: string; course: CourseId }[] {
    const out: { phone: string; course: CourseId }[] = [];
    for (const r of this.sql.exec<{ v: string }>(`SELECT v FROM trainees`).toArray()) {
      const t = JSON.parse(r.v) as Trainee;
      for (const [c, e] of Object.entries(t.enroll)) if (e?.passed && !e.passed.shipped && !e.passed.delivered) out.push({ phone: t.phone, course: c as CourseId });
    }
    return out;
  }
  private examGet(id: string): ExamPaper | null {
    const r = this.sql.exec<{ v: string }>(`SELECT v FROM exams WHERE id = ?`, id).toArray()[0];
    return r ? (JSON.parse(r.v) as ExamPaper) : null;
  }
  private examPut(p: ExamPaper): void {
    this.sql.exec(`INSERT INTO exams (id, phone, course, started, v) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET v = excluded.v`, p.id, p.phone, p.course, p.started, JSON.stringify(p));
  }
  /** الامتحان المفتوح لهالمستوى (إذا لسا وقتو ما خلص) */
  private openExam(t: Trainee, c: CourseId, now = Date.now()): ExamPaper | null {
    const id = t.enroll[c]?.exam;
    const p = id ? this.examGet(id) : null;
    return p && !p.done && now < p.ends + EXAM_GRACE_MS ? p : null;
  }
  /** تصحيح وحفظ (من «تسليم» أو إذا خلص الوقت بلا تسليم = صفر) */
  private finishExam(t: Trainee, p: ExamPaper, theory: unknown, practical: unknown, now = Date.now()) {
    const g = grade(p, theory, practical);
    p.done = { at: now, ...g };
    this.examPut(p);
    const e = t.enroll[p.course]!;
    delete e.exam;
    if (g.passed && !e.passed) {
      let cert = certCode(p.course);
      while (this.kvGet(`cert:${cert}`)) cert = certCode(p.course);
      e.passed = { score: g.score, at: new Date(now).toISOString(), cert };
      this.kvSet(`cert:${cert}`, JSON.stringify({ phone: t.phone, course: p.course }));
    }
    this.traineePut(t);
    return g;
  }
  /** امتحانات خلص وقتها وما انسلّمت: بتنصحّح فاضية (حتى ما يرجع يبلّش بنفس المحاولة) */
  private expireExams(t: Trainee, now = Date.now()): void {
    for (const c of Object.keys(t.enroll) as CourseId[]) {
      const id = t.enroll[c]?.exam;
      if (!id) continue;
      const p = this.examGet(id);
      if (!p || p.done) { delete t.enroll[c]!.exam; this.traineePut(t); continue; }
      if (now >= p.ends + EXAM_GRACE_MS) this.finishExam(t, p, [], [], now);
    }
  }

  /** الموقع (صفحة الدورات): تسجيل، دخول، حالة المتدرب، رفع إيصال شام كاش، ورابط التدريب. */
  private async academy(req: Request, path: string): Promise<Response> {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
    try {
      const s = this.academySettings();
      if (path === '/api/academy/config' && req.method === 'GET') return json(publicConfig(s), 200, cors);
      if (path === '/api/academy/verify' && req.method === 'GET') {
        if (this.tooMany(`acadver|${ip}`, 60)) throw new Error('محاولات كتير، جرّب بعد شوي');
        const code = String(new URL(req.url).searchParams.get('c') ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
        const ref = code ? this.kvGet(`cert:${code}`) : null;
        const hit = ref ? (JSON.parse(ref) as { phone: string; course: CourseId }) : null;
        const tr = hit ? this.traineeGet(hit.phone) : null;
        const ps = tr?.enroll[hit!.course]?.passed;
        if (!hit || !tr || !ps || ps.cert !== code) {
          this.fail(`acadver|${ip}`);
          return json({ ok: false }, 200, cors);
        }
        const sGiven = String(new URL(req.url).searchParams.get('s') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const seal = sGiven ? (await this.certSeal(code, tr)).replace('-', '') === sGiven : null;
        return json({ ok: true, cert: code, name: tr.name, course: COURSES[hit.course].name, at: ps.at, grade: gradeWord(ps.score), seal }, 200, cors);
      }
      const t = await this.traineeSession(req);
      if (path === '/api/academy/me' && req.method === 'GET') {
        if (!t) return json({ error: 'سجّل دخول' }, 401, cors);
        this.expireExams(t);
        return json(traineeView(t, s, this.aordersOf(t.phone)), 200, cors);
      }
      if (req.method !== 'POST') return json({ error: 'غير مسموح' }, 405, cors);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const text = (k: string, n = 120) => String(body[k] ?? '').trim().slice(0, n);
      if (path === '/api/academy/register') {
        if (!s.open) throw new Error('التسجيل مسكّر حالياً. تواصل معنا عالواتساب.');
        if (this.tooMany(`acadreg|${ip}`, 6)) throw new Error('سجّلت كذا حساب من هالجهاز. جرّب بعد شوي.');
        const phone = normalizePhone(body.phone);
        const name = text('name', 80).replace(/\s+/g, ' ');
        const password = String(body.password ?? '');
        if (name.split(' ').length < 2 || name.length < 5) throw new Error('اكتب اسمك الكامل (الاسم والكنية) متل ما بدك ياه عالشهادة');
        if (!phone) throw new Error('اكتب رقم موبايل صحيح');
        if (password.length < 6 || password.length > 100) throw new Error('كلمة السر لازم تكون 6 حروف عالأقل');
        if (this.traineeGet(phone)) throw new Error('هالرقم مسجّل من قبل. سجّل دخول بكلمة السر.');
        const profile = cleanProfile(body);
        const salt = randomHex(16);
        const nt: Trainee = { phone, name, hash: await hashPassword(password, salt), salt, created: new Date().toISOString(), enroll: {} };
        this.setProfile(nt, profile);
        this.traineePut(nt);
        this.fail(`acadreg|${ip}`);
        return json({ token: await this.newTraineeSession(phone) }, 200, cors);
      }
      if (path === '/api/academy/login') {
        const phone = normalizePhone(body.phone);
        if (!phone) throw new Error('اكتب رقم الموبايل');
        if (this.tooMany(`acad|${phone}`) || this.tooMany(`acadip|${ip}`, 30)) throw new Error('محاولات كتير، جرّب بعد ربع ساعة');
        const u = this.traineeGet(phone);
        if (!u || !sameString(await hashPassword(String(body.password ?? ''), u.salt), u.hash)) {
          this.fail(`acad|${phone}`);
          this.fail(`acadip|${ip}`);
          throw new Error('الرقم أو كلمة السر غلط');
        }
        this.sql.exec(`DELETE FROM fails WHERE k = ?`, `acad|${phone}`);
        return json({ token: await this.newTraineeSession(phone) }, 200, cors);
      }
      if (path === '/api/academy/google') {
        // أول مرة: بيرجع need:'phone' والموقع بيطلب الرقم والاسم. رقم مسجّل من قبل بيحتاج كلمة سرّو مرة وحدة للربط.
        if (this.tooMany(`acadg|${ip}`, 30)) throw new Error('محاولات كتير، جرّب بعد ربع ساعة');
        const g = await verifyGoogleIdToken(String(body.idToken ?? ''), this.env.GOOGLE_JWKS || undefined);
        const linked = this.kvGet(`gtrainee:${g.uid}`);
        if (linked && this.traineeGet(linked)) return json({ token: await this.newTraineeSession(linked) }, 200, cors);
        if (body.phone === undefined) return json({ need: 'phone', name: g.name, email: g.email }, 200, cors);
        const phone = normalizePhone(body.phone);
        if (!phone) throw new Error('اكتب رقم موبايل صحيح');
        const old = this.traineeGet(phone);
        if (old) {
          if (old.google && old.google.uid !== g.uid) throw new Error('هالرقم مربوط بحساب غوغل تاني. سجّل دخول بكلمة السر.');
          if (!sameString(await hashPassword(String(body.password ?? ''), old.salt), old.hash)) {
            this.fail(`acadg|${ip}`);
            this.fail(`acad|${phone}`);
            return json({ need: 'password' }, 200, cors);
          }
          old.google = { uid: g.uid, email: g.email };
          this.traineePut(old);
        } else {
          if (!s.open) throw new Error('التسجيل مسكّر حالياً. تواصل معنا عالواتساب.');
          if (this.tooMany(`acadreg|${ip}`, 6)) throw new Error('سجّلت كذا حساب من هالجهاز. جرّب بعد شوي.');
          const name = text('name', 80).replace(/\s+/g, ' ');
          if (name.split(' ').length < 2 || name.length < 5) throw new Error('اكتب اسمك الكامل (الاسم والكنية) متل ما بدك ياه عالشهادة');
          const salt = randomHex(16);
          this.traineePut({ phone, name, hash: await hashPassword(randomHex(24), salt), salt, created: new Date().toISOString(), enroll: {}, google: { uid: g.uid, email: g.email } });
          this.fail(`acadreg|${ip}`);
        }
        this.kvSet(`gtrainee:${g.uid}`, phone);
        return json({ token: await this.newTraineeSession(phone) }, 200, cors);
      }
      if (!t) return json({ error: 'سجّل دخول من جديد' }, 401, cors);
      if (path === '/api/academy/logout') {
        const m = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('Authorization') ?? '');
        if (m) this.sql.exec(`DELETE FROM tsessions WHERE token = ?`, await sha256(m[1]!));
        return json({ ok: true }, 200, cors);
      }
      if (path === '/api/academy/order') {
        const offer = String(body.offer ?? '') as OfferId | 'retake';
        const course = String(body.course ?? '') as CourseId;
        if (!(offer in OFFER_NAMES) && offer !== 'retake') throw new Error('اختار الدورة');
        if (offer === 'retake' && !(course in COURSES)) throw new Error('اختار المستوى');
        if (offer === 'retake' && !t.enroll[course]) throw new Error('ما إلك تسجيل بهالمستوى لتعيد امتحانو');
        if (!s.open && offer !== 'retake') throw new Error('التسجيل مسكّر حالياً. تواصل معنا عالواتساب.');
        const txn = normalizeTxn(body.txn);
        if (txn.length < 4) throw new Error('اكتب رقم العملية من إيصال شام كاش');
        const file = String(body.file ?? '');
        if (file.length > RECEIPT_MAX) throw new Error('الملف كبير. ابعت صورة الإيصال بدل الـ PDF، أو صغّرو.');
        const fileType = receiptType(file);
        if (!fileType) throw new Error('ارفع صورة الإيصال أو ملف PDF');
        const pending = this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM aorders WHERE phone = ? AND status = 'pending'`, t.phone).toArray()[0]?.n ?? 0;
        if (pending >= 3) throw new Error('عندك طلبات لسا عم تتراجع. استنى نراجعها.');
        if (this.sql.exec(`SELECT 1 FROM aorders WHERE txn = ? AND status != 'rejected'`, txn).toArray().length) throw new Error('رقم العملية هاد مستعمل بطلب تاني. إذا في غلط تواصل معنا عالواتساب.');
        const fileHash = await sha256(file);
        const dup = this.sql.exec<{ id: string }>(`SELECT id FROM aorders WHERE fhash = ? LIMIT 1`, fileHash).toArray()[0]?.id;
        const price = priceOf(s, offer, offer === 'retake' ? course : undefined);
        const o: AcademyOrder = { id: `A${Date.now().toString(36).toUpperCase()}${randomHex(2).toUpperCase()}`, phone: t.phone, name: t.name, offer, ...(offer === 'retake' ? { course } : {}), ...price, txn, status: 'pending', created: new Date().toISOString(), fileType, fileHash, ...(dup ? { dupOf: dup } : {}) };
        this.aorderPut(o);
        this.sql.exec(`INSERT INTO areceipts (id, created, data) VALUES (?, ?, ?)`, o.id, Date.now(), file);
        // الإيصالات القديمة (أكتر من 90 يوم) بتنمسح
        this.sql.exec(`DELETE FROM areceipts WHERE created < ?`, Date.now() - 90 * 86_400_000);
        (await this.registry()).record(`طلب دورة: ${t.name} — ${offer === 'retake' ? `إعادة امتحان ${COURSES[course].short}` : OFFER_NAMES[offer]} (${price.usd}$)${dup ? ' ⚠ نفس إيصال طلب قديم' : ''}`);
        return json(traineeView(t, s, this.aordersOf(t.phone)), 200, cors);
      }
      if (path === '/api/academy/profile') {
        if (Object.values(t.enroll).some((e) => e?.passed)) throw new Error('بياناتك عالشهادة ما بتتغيّر بعد النجاح. إذا في غلط راسلنا عالواتساب.');
        const name = text('name', 80).replace(/\s+/g, ' ');
        if (name) {
          if (name.split(' ').length < 2 || name.length < 5) throw new Error('اكتب اسمك الكامل (الاسم والكنية) متل ما بدك ياه عالشهادة');
          t.name = name;
        }
        this.setProfile(t, cleanProfile(body));
        this.traineePut(t);
        return json(traineeView(t, s, this.aordersOf(t.phone)), 200, cors);
      }
      if (path === '/api/academy/exam/start') {
        const c = String(body.course ?? '') as CourseId;
        if (!(c in COURSES)) throw new Error('اختار المستوى');
        this.expireExams(t);
        const e = t.enroll[c];
        if (!e) throw new Error('ما إلك تسجيل بهالمستوى');
        if (e.passed) throw new Error('إنت ناجح بهالمستوى');
        if (!t.profile) throw new Error('كمّل بياناتك الرسمية (الرقم الوطني واسم الأم وتاريخ الميلاد) قبل الامتحان، لأنها بتنطبع عالشهادة.');
        const open = this.openExam(t, c);
        if (open) return json(paperView(open), 200, cors);
        if (!enrollActive(e)) throw new Error('خلصت فترة التدريب. لتعيد الامتحان اطلب «إعادة امتحان».');
        if (e.attempts <= 0) throw new Error('خلصت محاولاتك. اطلب «إعادة امتحان» من تحت.');
        const p = makePaper(`X${Date.now().toString(36).toUpperCase()}${randomHex(3).toUpperCase()}`, t.phone, c, crypto.getRandomValues(new Uint32Array(1))[0]!);
        this.examPut(p);
        e.attempts -= 1;
        e.exam = p.id;
        this.traineePut(t);
        (await this.registry()).record(`امتحان: ${t.name} بلّش ${COURSES[c].short} (باقي ${e.attempts} محاولة)`);
        return json(paperView(p), 200, cors);
      }
      if (path === '/api/academy/exam/submit') {
        const p = this.examGet(String(body.id ?? ''));
        if (!p || p.phone !== t.phone) throw new Error('الامتحان مش موجود');
        if (p.done) return json({ ...p.done, already: true, cert: t.enroll[p.course]?.passed?.cert ?? null }, 200, cors);
        const late = Date.now() >= p.ends + EXAM_GRACE_MS;
        const g = this.finishExam(t, p, late ? [] : body.theory, late ? [] : body.practical);
        const e = t.enroll[p.course]!;
        (await this.registry()).record(`امتحان: ${t.name} — ${COURSES[p.course].short} ${g.score}% ${g.passed ? 'ناجح ✓' : 'راسب'}${late ? ' (خلص الوقت)' : ''}`);
        return json({ ...g, late, attemptsLeft: e.attempts, cert: g.passed ? (e.passed?.cert ?? null) : null, grade: g.passed ? gradeWord(g.score) : null }, 200, cors);
      }
      if (path === '/api/academy/ship') {
        const c = String(body.course ?? '') as CourseId;
        const ps = t.enroll[c]?.passed;
        if (!ps) throw new Error('ما في شهادة بهالمستوى');
        if (ps.shipped || ps.delivered) throw new Error('الشهادة انبعتت. إذا بدك تغيّر شي راسلنا عالواتساب.');
        const first = !ps.ship;
        ps.ship = cleanShip(body);
        this.traineePut(t);
        (await this.registry()).record(`شهادة: ${t.name} ${first ? 'بعت' : 'عدّل'} عنوان الشحن (${ps.ship.gov} — ${ps.ship.city})`);
        return json(traineeView(t, s, this.aordersOf(t.phone)), 200, cors);
      }
      if (path === '/api/academy/train') {
        const tok = await this.trainToken(t);
        if (!tok) throw new Error('ما عندك تدريب شغّال حالياً');
        return json(tok, 200, cors);
      }
      return json({ error: 'غير موجود' }, 404, cors);
    } catch (e) {
      return json({ error: (e as Error).message || 'خطأ' }, 400, cors);
    }
  }

  /** لوحة المدير ← «الدورات»: الطلبات، الإيصالات، القبول والرفض، المتدربين، والإعدادات */
  private async coursesAdmin(req: Request, path: string, body: Record<string, unknown>, reg: RegistryCore): Promise<Response> {
    const s = this.academySettings();
    const now = Date.now();
    const view = (o: AcademyOrder) => ({ ...o, label: o.offer === 'retake' ? `إعادة امتحان ${COURSES[o.course ?? 'l1'].short}` : OFFER_NAMES[o.offer], late: o.status === 'pending' && now - Date.parse(o.created) > REVIEW_HOURS * 3_600_000 });
    const traineeRow = (t: Trainee) => ({ phone: t.phone, name: t.name, created: t.created, manual: !!t.manual, google: t.google?.email ?? null, profile: t.profile ?? null, courses: (Object.keys(t.enroll) as CourseId[]).map((c) => ({ id: c, name: COURSES[c].short, until: t.enroll[c]!.until, active: enrollActive(t.enroll[c], now), attempts: t.enroll[c]!.attempts, passed: t.enroll[c]!.passed ?? null })) });
    const welcome = (t: Trainee, password?: string) =>
      `أهلين ${t.name.split(' ')[0]} 🌷\nانقبل تسجيلك بدورة وزن. التدريب مفتوح لـ ${new Date(Math.max(...Object.values(t.enroll).map((e) => Date.parse(e!.until)))).toLocaleDateString('ar-SY')}.\nادخل من هون: https://waznsy.com/academy.html\nبرقم موبايلك${password ? ` وكلمة السر: ${password}` : ' وكلمة السر تبعك'}.\nبتلاقي الحلقات بالترتيب، وزر «افتح نسخة التدريب» لتتمرّن على وزن.`;
    if (path === '/api/courses' && req.method === 'GET') {
      const orders = this.sql.exec<{ v: string }>(`SELECT v FROM aorders ORDER BY (status = 'pending') DESC, created DESC LIMIT 300`).toArray().map((r) => view(JSON.parse(r.v) as AcademyOrder));
      const trainees = this.sql.exec<{ v: string }>(`SELECT v FROM trainees`).toArray().map((r) => JSON.parse(r.v) as Trainee).sort((a, b) => (a.created < b.created ? 1 : -1)).slice(0, 500).map(traineeRow);
      return json({ settings: s, orders, trainees, pending: orders.filter((o) => o.status === 'pending').length, certs: this.certQueue().length });
    }
    if (path === '/api/courses/pending' && req.method === 'GET') {
      return json({ pending: this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM aorders WHERE status = 'pending'`).toArray()[0]?.n ?? 0, certs: this.certQueue().length });
    }
    if (path === '/api/courses/receipt' && req.method === 'GET') {
      const id = new URL(req.url).searchParams.get('id') ?? '';
      const r = this.sql.exec<{ data: string }>(`SELECT data FROM areceipts WHERE id = ?`, id).toArray()[0];
      if (!r) throw new HttpError(404, 'الإيصال مش موجود (بينمسح بعد 90 يوم)');
      return json({ data: r.data });
    }
    if (req.method !== 'POST') throw new HttpError(405, 'غير مسموح');
    if (path === '/api/courses/settings') {
      const next = cleanSettings(s, body);
      this.kvSet('academy', JSON.stringify(next));
      reg.record('تعديل إعدادات الدورات');
      return json({ ok: true, settings: next });
    }
    if (path === '/api/courses/approve' || path === '/api/courses/reject') {
      const o = this.aorderGet(String(body.id ?? ''));
      if (!o) throw new HttpError(404, 'الطلب مش موجود');
      if (o.status !== 'pending') throw new HttpError(400, o.status === 'approved' ? 'الطلب مقبول من قبل' : 'الطلب مرفوض من قبل');
      const t = this.traineeGet(o.phone);
      if (!t) throw new HttpError(404, 'المتدرب مش موجود');
      o.reviewedAt = new Date().toISOString();
      if (path === '/api/courses/reject') {
        const reason = String(body.reason ?? '').trim().slice(0, 200);
        if (!reason) throw new HttpError(400, 'اكتب سبب الرفض (بيشوفو المتدرب)');
        o.status = 'rejected';
        o.reason = reason;
        this.aorderPut(o);
        reg.record(`رفض طلب دورة: ${t.name} — ${reason}`);
        return json({ ok: true, whatsapp: `أهلين ${t.name.split(' ')[0]}، ما قدرنا نقبل إيصال الدورة: ${reason}.\nفيك ترفع إيصال جديد من https://waznsy.com/academy.html` });
      }
      grant(t, o.offer === 'retake' ? [o.course ?? 'l1'] : OFFER_COURSES[o.offer], now, o.offer === 'retake');
      this.traineePut(t);
      o.status = 'approved';
      this.aorderPut(o);
      reg.record(`قبول طلب دورة: ${t.name} — ${view(o).label} (${o.usd}$)`);
      return json({ ok: true, whatsapp: welcome(t) });
    }
    if (path === '/api/courses/trainee') {
      // متدرب من اللوحة (دفع عالواتساب): بينعمل الحساب أو بيتسجّل بالمستوى
      const phone = normalizePhone(body.phone);
      if (!phone) throw new HttpError(400, 'اكتب رقم موبايل صحيح');
      const offer = String(body.offer ?? '') as OfferId;
      if (!(offer in OFFER_COURSES)) throw new HttpError(400, 'اختار الدورة');
      let t = this.traineeGet(phone);
      let password: string | undefined;
      if (!t) {
        const name = String(body.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
        if (name.length < 5) throw new HttpError(400, 'اكتب اسم المتدرب الكامل');
        password = easyPassword();
        const salt = randomHex(16);
        t = { phone, name, hash: await hashPassword(password, salt), salt, created: new Date().toISOString(), enroll: {}, manual: true };
      }
      if (body.nid) {
        try { this.setProfile(t, cleanProfile(body)); } catch (e) { throw new HttpError(400, (e as Error).message); }
      }
      grant(t, OFFER_COURSES[offer], now);
      this.traineePut(t);
      reg.record(`متدرب من اللوحة: ${t.name} — ${OFFER_NAMES[offer]}`);
      return json({ ok: true, password: password ?? null, whatsapp: welcome(t, password) });
    }
    if (path === '/api/courses/profile') {
      const t = this.traineeGet(normalizePhone(body.phone) ?? '');
      if (!t) throw new HttpError(404, 'المتدرب مش موجود');
      const name = String(body.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
      if (name.length >= 5) t.name = name;
      let prof: TraineeProfile;
      try { prof = cleanProfile(body); } catch (e) { throw new HttpError(400, (e as Error).message); }
      this.setProfile(t, prof);
      this.traineePut(t);
      reg.record(`تعديل بيانات المتدرب ${t.name}`);
      return json({ ok: true });
    }
    if (path === '/api/courses/cert' || path === '/api/courses/delivered' || path === '/api/courses/certstage' || path === '/api/courses/ship') {
      const t = this.traineeGet(normalizePhone(body.phone) ?? '');
      const c = String(body.course ?? '') as CourseId;
      const ps = t?.enroll[c]?.passed;
      if (!t || !ps) throw new HttpError(404, 'ما في شهادة لهالمتدرب بهالمستوى');
      const now = new Date().toISOString();
      if (path === '/api/courses/ship') {
        try { ps.ship = cleanShip(body); } catch (e) { throw new HttpError(400, (e as Error).message); }
        this.traineePut(t);
        reg.record(`شهادة ${COURSES[c].short} للمتدرب ${t.name}: عنوان الشحن من اللوحة`);
        return json({ ok: true });
      }
      if (path === '/api/courses/delivered') {
        if (body.on === false) delete ps.delivered;
        else ps.delivered = now;
        this.traineePut(t);
        reg.record(`شهادة ${COURSES[c].short} للمتدرب ${t.name}: ${ps.delivered ? 'وصلت' : 'رجعت «ما وصلت»'}`);
        return json({ ok: true, delivered: ps.delivered ?? null });
      }
      if (path === '/api/courses/certstage') {
        const step = String(body.step ?? '');
        const on = body.on !== false;
        if (step === 'printed') { if (on) ps.printed = now; else { delete ps.printed; delete ps.shipped; delete ps.delivered; } }
        else if (step === 'shipped') {
          if (on) {
            const company = String(body.company ?? '').trim().slice(0, 60);
            const ref = String(body.ref ?? '').trim().slice(0, 60);
            if (!company) throw new HttpError(400, 'اكتب شركة الشحن');
            ps.printed ??= now;
            ps.shipped = { at: now, company, ref };
          } else { delete ps.shipped; delete ps.delivered; }
        } else throw new HttpError(400, 'خطوة مش معروفة');
        this.traineePut(t);
        const what = step === 'printed' ? (on ? 'انطبعت وانبروزت' : 'رجعت «لسا ما انطبعت»') : on ? `انبعتت مع ${ps.shipped!.company}${ps.shipped!.ref ? ` (${ps.shipped!.ref})` : ''}` : 'رجعت «لسا ما انبعتت»';
        reg.record(`شهادة ${COURSES[c].short} للمتدرب ${t.name}: ${what}`);
        return json({ ok: true, stage: certStage(ps) });
      }
      const seal = await this.certSeal(ps.cert, t);
      const url = `https://waznsy.com/academy.html#cert=${ps.cert}&s=${seal.replace('-', '')}`;
      const qr = qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      return json({ seal, logo: LOGO_PNG, name: t.name, profile: t.profile ?? null, course: COURSES[c].name, short: COURSES[c].short, cert: ps.cert, at: ps.at, score: ps.score, grade: gradeWord(ps.score), url, qr: qr.createSvgTag({ cellSize: 4, margin: 0 }) });
    }
    if (path === '/api/courses/password') {
      const t = this.traineeGet(normalizePhone(body.phone) ?? '');
      if (!t) throw new HttpError(404, 'المتدرب مش موجود');
      const password = easyPassword();
      t.salt = randomHex(16);
      t.hash = await hashPassword(password, t.salt);
      this.traineePut(t);
      this.sql.exec(`DELETE FROM tsessions WHERE phone = ?`, t.phone);
      reg.record(`كلمة سر جديدة للمتدرب ${t.name}`);
      return json({ ok: true, password, whatsapp: `كلمة السر الجديدة لدورة وزن: ${password}\nادخل برقم موبايلك من https://waznsy.com/academy.html` });
    }
    throw new HttpError(404, 'غير موجود');
  }

  // ── بوت ماسنجر ──

  private async botSettings(): Promise<BotSettings | null> {
    const s = this.kvGet('secret:messenger');
    return s ? (JSON.parse(await unseal(this.env.SECRET_KEY, s)) as BotSettings) : null;
  }

  private convGet(psid: string): Conv | null {
    const r = this.sql.exec<{ v: string }>(`SELECT v FROM mconv WHERE psid = ?`, psid).toArray()[0];
    return r ? (JSON.parse(r.v) as Conv) : null;
  }
  private convPut(c: Conv): void {
    this.sql.exec(`INSERT INTO mconv (psid, updated, v) VALUES (?, ?, ?) ON CONFLICT(psid) DO UPDATE SET updated = excluded.updated, v = excluded.v`, c.psid, c.updated, JSON.stringify(c));
  }
  /** رسائل نفس الزبون ورا بعض (ما يجاوب على رسالتين بنفس الوقت) */
  private convQueue = new Map<string, Promise<void>>();

  private async botInfo(s: BotSettings) {
    return { prices: s.prices, contacts: s.contacts, notes: s.notes, agents: (await this.registry()).salesContacts().agents };
  }

  private async messengerWebhook(req: Request, url: URL): Promise<Response> {
    const s = await this.botSettings();
    if (req.method === 'GET') {
      const ok = s && url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === s.verifyToken;
      return ok ? new Response(url.searchParams.get('hub.challenge') ?? '', { headers: { 'Content-Type': 'text/plain' } }) : new Response('forbidden', { status: 403 });
    }
    if (req.method !== 'POST') return new Response('', { status: 405 });
    const raw = await req.text();
    if (raw.length > 200_000) return new Response('', { status: 413 });
    if (!s || !(await signatureOk(s.appSecret, raw, req.headers.get('X-Hub-Signature-256')))) return new Response('bad signature', { status: 403 });
    let body: unknown = null;
    try {
      body = JSON.parse(raw);
    } catch {
      return new Response('', { status: 400 });
    }
    // فيسبوك بدو 200 بسرعة، فالجواب بيكمل بالخلفية
    for (const ev of parseEvents(body)) {
      const prev = this.convQueue.get(ev.psid) ?? Promise.resolve();
      const next = prev.then(() => this.botHandle(s, ev)).catch((e) => this.botError(ev.psid, e));
      this.convQueue.set(ev.psid, next);
      this.ctx.waitUntil(next.finally(() => { if (this.convQueue.get(ev.psid) === next) this.convQueue.delete(ev.psid); }));
    }
    return new Response('EVENT_RECEIVED');
  }

  private botError(psid: string, e: unknown): void {
    const c = this.convGet(psid);
    if (!c) return;
    c.handoff = `البوت ما قدر يرد: ${(e as Error).message?.slice(0, 200) ?? 'خطأ'}`;
    c.updated = Date.now();
    this.convPut(c);
  }

  private async botHandle(s: BotSettings, ev: { psid: string; mid: string; text: string; echo: boolean; attachment: boolean }): Promise<void> {
    const c = this.convGet(ev.psid) ?? newConv(ev.psid);
    const at = new Date().toISOString();
    if (ev.echo) {
      // رسالة طالعة من الصفحة: إذا مش من البوت فصاحب الصفحة رد بنفسو، فالبوت بيسكت
      if (c.sent.includes(ev.mid) || !ev.text) return;
      pushMsg(c, { role: 'owner', text: ev.text, at });
      c.pausedUntil = Date.now() + PAUSE_MS;
      delete c.handoff;
      this.convPut(c);
      return;
    }
    if (ev.mid && c.seen.includes(ev.mid)) return;
    if (ev.mid) remember(c.seen, ev.mid);
    if (!c.name && !c.msgs.length) c.name = await userName(s.pageToken, ev.psid, this.env.GRAPH_API);
    pushMsg(c, { role: 'user', text: ev.text || (ev.attachment ? '(بعت صورة أو ملف)' : ''), at });
    this.convPut(c);
    if (!s.enabled || (c.pausedUntil ?? 0) > Date.now() || !ev.text) {
      if (ev.attachment && !ev.text && s.enabled && !((c.pausedUntil ?? 0) > Date.now())) {
        c.handoff = 'بعت صورة أو ملف';
        this.convPut(c);
      }
      return;
    }
    await typing(s.pageToken, ev.psid, this.env.GRAPH_API);
    const r = await askClaude(s, await this.botInfo(s), c.msgs, this.env.ANTHROPIC_API);
    if (!r.text) return;
    const mids = await sendText(s.pageToken, ev.psid, r.text, this.env.GRAPH_API);
    const cur = this.convGet(ev.psid) ?? c;
    for (const m of mids) remember(cur.sent, m);
    pushMsg(cur, { role: 'bot', text: r.text, at: new Date().toISOString() });
    if (r.handoff) {
      cur.handoff = r.reason ?? 'بدو رد منك';
      cur.pausedUntil = Date.now() + PAUSE_MS;
    }
    this.convPut(cur);
  }

  private convList(): Conv[] {
    return this.sql.exec<{ v: string }>(`SELECT v FROM mconv ORDER BY updated DESC LIMIT 300`).toArray().map((r) => JSON.parse(r.v) as Conv);
  }

  private async messengerRoute(path: string, body: Record<string, unknown>, origin: string): Promise<Response | null> {
    const str = (k: string, max = 500) => (typeof body[k] === 'string' ? (body[k] as string).trim().slice(0, max) : '');
    if (path === '/api/messenger' ) {
      const s = await this.botSettings();
      const convs = this.convList().map((c) => ({ psid: c.psid, name: c.name ?? null, msgs: c.msgs, paused: (c.pausedUntil ?? 0) > Date.now() ? c.pausedUntil : null, handoff: c.handoff ?? null, updated: c.updated }));
      return json({
        webhook: `${origin}/api/messenger/webhook`,
        models: BOT_MODELS,
        settings: s ? { enabled: s.enabled, prices: s.prices, model: s.model, contacts: s.contacts, notes: s.notes, verifyToken: s.verifyToken, hasPage: !!s.pageToken, hasSecret: !!s.appSecret, hasKey: !!s.anthropicKey } : null,
        convs,
      });
    }
    if (path === '/api/settings/messenger') {
      const old = await this.botSettings();
      const model = str('model');
      const s: BotSettings = {
        pageToken: str('pageToken', 1000) || old?.pageToken || '',
        appSecret: str('appSecret', 200) || old?.appSecret || '',
        anthropicKey: str('anthropicKey', 300) || old?.anthropicKey || '',
        verifyToken: old?.verifyToken || randomHex(16),
        model: (BOT_MODELS as readonly string[]).includes(model) ? model : old?.model || BOT_MODELS[0],
        enabled: body['enabled'] === true || body['enabled'] === 'on',
        prices: body['prices'] === true || body['prices'] === 'on',
        contacts: str('contacts', 300) || old?.contacts || '+963 968 037 609 ، +963 980 072 891',
        notes: str('notes', 4000),
      };
      if (s.enabled && (!s.pageToken || !s.appSecret || !s.anthropicKey)) throw new HttpError(400, 'لتشغيل البوت لازم رمز الصفحة وسر التطبيق ومفتاح Claude');
      this.kvSet('secret:messenger', await seal(this.env.SECRET_KEY, JSON.stringify(s)));
      (await this.registry()).record(`بوت ماسنجر: ${s.enabled ? 'شغّال' : 'موقوف'}${s.prices ? '، بيعطي الأسعار' : ''}`);
      return json({ ok: true });
    }
    if (path === '/api/messenger/test') {
      const s = await this.botSettings();
      if (!s?.anthropicKey) throw new HttpError(400, 'حط مفتاح Claude أول');
      const msgs = (Array.isArray(body['msgs']) ? body['msgs'] : []).slice(-20).map((m) => ({ role: (m as { role?: string }).role === 'bot' ? ('bot' as const) : ('user' as const), text: String((m as { text?: string }).text ?? '').slice(0, 2000), at: '' }));
      const r = await askClaude(s, await this.botInfo(s), msgs, this.env.ANTHROPIC_API);
      return json(r);
    }
    if (path === '/api/messenger/conv') {
      const c = this.convGet(str('psid'));
      if (!c) throw new HttpError(404, 'المحادثة مش موجودة');
      const action = str('action');
      if (action === 'reply') {
        const s = await this.botSettings();
        const text = str('text', 2000);
        if (!s?.pageToken || !text) throw new HttpError(400, 'اكتب الرد');
        const mids = await sendText(s.pageToken, c.psid, text, this.env.GRAPH_API);
        // الـ echo تبع هالرسالة بيوصل بعدين: منسجّلها نحنا هون وما منعيدها
        for (const m of mids) remember(c.sent, m);
        pushMsg(c, { role: 'owner', text, at: new Date().toISOString() });
        c.pausedUntil = Date.now() + PAUSE_MS;
        delete c.handoff;
      } else if (action === 'pause') c.pausedUntil = Date.now() + PAUSE_MS * 30;
      else if (action === 'resume') { delete c.pausedUntil; delete c.handoff; }
      else if (action === 'seen') delete c.handoff;
      else if (action === 'delete') { this.sql.exec(`DELETE FROM mconv WHERE psid = ?`, c.psid); return json({ ok: true }); }
      else throw new HttpError(400, 'شو بدك تعمل؟');
      c.updated = Date.now();
      this.convPut(c);
      return json({ ok: true });
    }
    return null;
  }

  // ── «ربط الموقع (API)» ──

  private linkStub(link: string) {
    return this.env.LINK.get(this.env.LINK.idFromName(link));
  }

  /** حالة الاشتراك لـ Durable Object المحل (بعد أي تغيير، وكل يوم). */
  private async linkState(c: Customer): Promise<void> {
    if (!c.apiLink) return;
    // نفس الربط ممكن يكون على أكتر من سجل (إعادة إصدار الرخصة): الشغّال منهن هو اللي بيقرّر
    const reg = await this.registry();
    const live = reg.customers.find((x) => x.apiLink === c.apiLink && apiActive(x) && !x.removed);
    if (live) c = live;
    const on = !!live;
    await this.linkStub(c.apiLink!).fetch('https://link/internal/state', { method: 'POST', body: JSON.stringify({ on, until: c.apiUntil ? new Date(c.apiUntil).getTime() : null, name: c.name }) });
  }

  /**
   * البرنامج بيطلب مفاتيح الربط: بيثبت حالو بالمفتاح الطويل تبع رخصته. كل طلب بيعطي مفاتيح جديدة
   * (والقديمة بتوقف)، فالبرنامج بيحفظها وما بيطلب إلا أول مرة أو لما الزبون يكبس «مفتاح جديد».
   */
  private async linkRegister(req: Request): Promise<Response> {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return json({ error: 'غير مسموح' }, 405, cors);
    const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
    if (this.tooMany(`link|${ip}`, 10)) return json({ error: 'محاولات كتير، جرّب بعد ربع ساعة' }, 429, cors);
    const body = (await req.json().catch(() => ({}))) as { key?: unknown };
    const key = typeof body.key === 'string' ? body.key.trim() : '';
    const reg = await this.registry();
    const c = key ? reg.customers.find((x) => x.key === key && !x.removed) : undefined;
    if (!c) {
      this.fail(`link|${ip}`);
      return json({ error: 'الرخصة غير معروفة' }, 403, cors);
    }
    if (!apiActive(c) || !c.apiLink) return json({ error: 'خدمة ربط الموقع غير مفعّلة في ترخيصك. تواصل معنا لتفعيلها.' }, 403, cors);
    const sync = `wzk_${c.apiLink}_${randomHex(24)}`;
    const site = `wzs_${c.apiLink}_${randomHex(24)}`;
    await this.linkStub(c.apiLink).fetch('https://link/internal/register', {
      method: 'POST',
      body: JSON.stringify({ sync: await sha256(sync), site: await sha256(site), on: true, until: c.apiUntil ? new Date(c.apiUntil).getTime() : null, name: c.name }),
    });
    this.fail(`link|${ip}`); // حتى التسجيل الصح بينحسب (ما حدا بيدوّر مفاتيح بالكوم)
    return json({ sync, site, base: `${new URL(req.url).origin}/api/v1`, until: c.apiUntil ?? null }, 200, cors);
  }

  /** «جرّب 7 أيام» من البرنامج: مرة وحدة لكل جهاز، ومحدودة لكل عنوان إنترنت. */
  private async selfTrial(req: Request): Promise<Response> {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return json({ error: 'غير مسموح' }, 405, cors);
    const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
    if (this.tooMany(`trial|${ip}`, 6)) return json({ error: 'تجارب كتير من نفس الشبكة، جرّب بعد شوي' }, 429, cors);
    const body = (await req.json().catch(() => ({}))) as { machineIds?: unknown; platform?: unknown; name?: unknown; phone?: unknown; ref?: unknown };
    const machineIds = Array.isArray(body.machineIds) ? body.machineIds.map(String).slice(0, 4) : [];
    const who = { name: typeof body.name === 'string' ? body.name.slice(0, 80) : '', phone: typeof body.phone === 'string' ? body.phone.slice(0, 30) : '' };
    try {
      if (!(await this.privateKey())) throw new Error('التجربة مش جاهزة حالياً. تواصل معنا.');
      const reg = await this.registry();
      // «جيب جارك»: كود الدعوة بينحفظ للجهاز، والمكافأة لما يشترك
      if (typeof body.ref === 'string' && body.ref.trim()) reg.addReferral(body.ref.slice(0, 20), machineIds);
      const before = reg.customers.length;
      const c = reg.selfTrial(machineIds, body.platform === 'mobile' ? 'mobile' : undefined, who);
      if (reg.customers.length !== before) {
        this.fail(`trial|${ip}`); // كل تجربة جديدة بتنحسب على العنوان
        this.schedulePublish();
      }
      return json({ key: c.key, expiresAt: c.expiresAt }, 200, cors);
    } catch (e) {
      return json({ error: (e as Error).message }, 400, cors);
    }
  }

  // ── متجر الموقع (PayPal) ──

  private async paypalSettings(): Promise<PaypalSettings | null> {
    const s = this.kvGet('secret:paypal');
    return s ? (JSON.parse(await unseal(this.env.SECRET_KEY, s)) as PaypalSettings) : null;
  }

  private paypalBase(mode: PaypalSettings['mode']): string {
    return this.env.PAYPAL_API || (mode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');
  }

  private async paypalToken(p: PaypalSettings): Promise<string> {
    const r = await fetch(`${this.paypalBase(p.mode)}/v1/oauth2/token`, {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`${p.clientId}:${p.secret}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials',
    });
    if (!r.ok) throw new Error(`PayPal رفض بيانات الحساب (${r.status})`);
    return ((await r.json()) as { access_token: string }).access_token;
  }

  private async paypal(p: PaypalSettings, method: string, path: string, body?: unknown): Promise<{ status: number; data: Record<string, any> }> {
    const r = await fetch(`${this.paypalBase(p.mode)}${path}`, {
      method,
      headers: { Authorization: `Bearer ${await this.paypalToken(p)}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: r.status, data: (await r.json().catch(() => ({}))) as Record<string, any> };
  }


  // ── الدفع ببطاقة محلية (Paymera eGate) ──

  private async paymeraSettings(): Promise<PaymeraSettings | null> {
    const s = this.kvGet('secret:paymera');
    return s ? (JSON.parse(await unseal(this.env.SECRET_KEY, s)) as PaymeraSettings) : null;
  }

  private paymeraBase(m: PaymeraSettings): string {
    return this.env.PAYMERA_API || (m.mode === 'live' ? 'https://egate.paymera.cc' : 'https://egate-t.paymera.cc');
  }

  private async paymera(m: PaymeraSettings, method: 'GET' | 'POST', path: string, body?: unknown): Promise<Record<string, any>> {
    const r = await fetch(`${this.paymeraBase(m)}${path}`, {
      method,
      // مفتاح الـ API هو اسم المستخدم وكلمة السر فاضية (Basic)
      headers: { Authorization: `Basic ${btoa(`${m.apiKey}:`)}`, 'Content-Type': 'application/json' },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const data = (await r.json().catch(() => ({}))) as Record<string, any>;
    if (r.status === 401 || data.ErrorCode === 1) throw new Error('Paymera رفضت المفتاح (غير مصرح). تأكد من الـ API Key والـ Terminal ID والوضع.');
    return data;
  }

  /**
   * بيسأل Paymera عن حالة الدفعة (ما منصدّق triggerURL ولا callbackURL لحالهن) وبيصدر الأكواد إذا انقبضت بالمبلغ الصح.
   * بيتنادى من الـ trigger (سيرفر لسيرفر) ومن صفحة الرجوع بالموقع، وآمن لو انندهوا مع بعض.
   */
  private async paymeraSettle(id: string): Promise<{ order: ShopOrder; pending: boolean }> {
    let o = this.getOrder(id);
    if (!o || o.method !== 'paymera' || !o.paymentId) throw new Error('الطلب مش موجود');
    if (o.status !== 'created') return { order: o, pending: false };
    const m = await this.paymeraSettings();
    if (!m) throw new Error('الدفع ببطاقة محلية مش مفعّل');
    const d = await this.paymera(m, 'GET', `/api/get-payment-status/${encodeURIComponent(o.paymentId)}`);
    const data = (d.Data ?? {}) as Record<string, any>;
    const st = String(data.status ?? '');
    if (d.ErrorCode !== 0 || !st) throw new Error('ما قدرنا نتأكد من حالة الدفعة. جرّب بعد شوي.');
    if (st === 'P') return { order: o, pending: true };
    // الطلب ممكن يكون انسوّى بطلب تاني بنفس الوقت
    o = this.getOrder(id)!;
    if (o.status !== 'created') return { order: o, pending: false };
    if (st !== 'A') {
      o.status = 'failed';
      o.error = st === 'C' ? 'الزبون ألغى الدفع' : 'الدفع فشل';
      this.putOrder(o);
      return { order: o, pending: false };
    }
    if (Number(data.amount) !== o.amountSyp || String(data.terminalId ?? '') !== m.terminalId) {
      o.status = 'failed';
      o.error = `المبلغ أو الـ terminal غير مطابق: ${data.amount} / ${data.terminalId} بدل ${o.amountSyp} / ${m.terminalId}`;
      this.putOrder(o);
      throw new Error('في خطأ بالمبلغ. تواصل معنا وبنصلّحها.');
    }
    o.rrn = String(data.rrn ?? '');
    o.paidAt = new Date().toISOString();
    o.status = 'paid';
    if (o.test) {
      // بوضع التجربة الدفع افتراضي: ما بنصدر أكواد حقيقية
      this.putOrder(o);
      return { order: o, pending: false };
    }
    const reg = await this.registry();
    reg.actor = 'المتجر (Paymera)';
    o.result = fulfillOrder(reg, o.lines, o.buyer, o.id);
    this.putOrder(o);
    reg.record(`بيع من الموقع ببطاقة محلية ${money(o.total)}$ (${o.amountSyp} ل.س): ${o.lines.map((l) => `${l.name} × ${l.qty}`).join('، ')} — ${o.buyer.name}`);
    if (o.result.cloud.some((c) => !c.pending && !c.error)) this.schedulePublish();
    return { order: o, pending: false };
  }

  private async paymeraShop(req: Request, path: string, cors: Record<string, string>): Promise<Response> {
    const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
    // نداء Paymera الخفي بعد الدفع: بس بيدعي السيرفر يتأكد (ما بنصدّق شي منه)
    const tr = /^\/api\/shop\/paymera\/trigger\/([0-9a-f-]{36})$/.exec(path);
    if (tr) {
      await this.paymeraSettle(tr[1]!).catch(() => undefined);
      return json({ ok: true }, 200, cors);
    }
    if (req.method !== 'POST') return json({ error: 'غير مسموح' }, 405, cors);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const m = await this.paymeraSettings();
    if (!m) throw new Error('الدفع ببطاقة محلية مش جاهز حالياً. تواصل معنا عالواتساب.');
    if (path === '/api/shop/paymera/check') {
      if (this.tooMany(`shop|${ip}`)) return json({ error: 'محاولات كتير، جرّب بعد ربع ساعة' }, 429, cors);
      const o0 = this.getOrder(String(body.id ?? ''));
      if (!o0 || o0.token !== String(body.token ?? '')) {
        this.fail(`shop|${ip}`);
        throw new Error('الطلب مش موجود');
      }
      const { order, pending } = await this.paymeraSettle(o0.id);
      return json({ ...this.orderView(order), pending, test: !!order.test, error: order.status === 'failed' ? order.error ?? 'الدفع ما كمل' : undefined }, 200, cors);
    }
    if (path === '/api/shop/paymera/order') {
      if (!(await this.privateKey())) throw new Error('البيع مش جاهز حالياً. تواصل معنا عالواتساب.');
      if (this.tooMany(`shop|${ip}`)) return json({ error: 'محاولات كتير، جرّب بعد ربع ساعة' }, 429, cors);
      const { lines, total } = priceCart(body.items);
      const b = (body.buyer ?? {}) as Record<string, unknown>;
      const buyer: Buyer = { name: String(b.name ?? '').trim().slice(0, 80), phone: String(b.phone ?? '').trim().slice(0, 30), email: String(b.email ?? '').trim().slice(0, 120) };
      if (buyer.name.length < 2) throw new Error('اكتب اسمك أو اسم المحل');
      if (!/^[+0-9 ()-]{7,30}$/.test(buyer.phone ?? '')) throw new Error('اكتب رقم واتساب صحيح');
      // المبلغ بالليرة السورية الجديدة (عدد صحيح): الدولار × سعر الصرف المحفوظ باللوحة، مقرّب لفوق
      const amountSyp = Math.ceil((total / 100) * m.rate);
      if (!(amountSyp >= 1)) throw new Error('سعر الصرف مش مضبوط باللوحة');
      const id = crypto.randomUUID();
      const token = crypto.randomUUID().replace(/-/g, '');
      const site = String(body.returnBase ?? '').startsWith('https://waznsy.com') ? String(body.returnBase) : 'https://waznsy.com/pay-return.html';
      const origin = new URL(req.url).origin;
      const r = await this.paymera(m, 'POST', '/api/create-payment', {
        lang: 'ar',
        terminalId: m.terminalId,
        amount: amountSyp,
        callbackURL: `${site}?o=${id}&t=${token}`,
        triggerURL: `${origin}/api/shop/paymera/trigger/${id}`,
        notes: `Wazn order ${id.slice(0, 8)}`,
      });
      const data = (r.Data ?? {}) as Record<string, any>;
      if (r.ErrorCode !== 0 || !data.paymentId || !data.url) throw new Error(`Paymera ما قبلت الطلب (${r.ErrorMessage ?? r.ErrorCode ?? '?'})`);
      this.putOrder({ id, status: 'created', lines, total, buyer, token, createdAt: new Date().toISOString(), method: 'paymera', paymentId: String(data.paymentId), amountSyp, rate: m.rate, ...(m.mode === 'test' ? { test: true } : {}) });
      return json({ id, token, amountSyp, test: m.mode === 'test', url: String(data.url).replace(/^http:\/\/(egate)/, 'https://$1') }, 200, cors);
    }
    return json({ error: 'غير موجود' }, 404, cors);
  }

  private getOrder(id: string): ShopOrder | null {
    const row = this.sql.exec<{ v: string }>(`SELECT v FROM orders WHERE id = ?`, id).toArray()[0];
    return row ? (JSON.parse(row.v) as ShopOrder) : null;
  }

  private putOrder(o: ShopOrder): void {
    this.sql.exec(`INSERT OR REPLACE INTO orders (id, created, v) VALUES (?, ?, ?)`, o.id, new Date(o.createdAt).getTime(), JSON.stringify(o));
  }

  private orders(): ShopOrder[] {
    return this.sql.exec<{ v: string }>(`SELECT v FROM orders ORDER BY created DESC LIMIT 200`).toArray().map((r) => JSON.parse(r.v) as ShopOrder);
  }

  /** للزبون: الأكواد بس (بدون بيانات PayPal) */
  private orderView(o: ShopOrder) {
    return { id: o.id, status: o.status, total: money(o.total), lines: o.lines.map((l) => ({ product: l.product, plan: l.plan, qty: l.qty, name: l.name, total: money(l.total) })), result: o.result ?? null, token: o.token, paidAt: o.paidAt ?? null };
  }

  /** الموقع: الأسعار، إنشاء طلب PayPal، قبض المبلغ وإصدار الأكواد، ورجوع للطلب. */
  private async shop(req: Request, path: string): Promise<Response> {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
    try {
      if (path.startsWith('/api/shop/paymera/')) return await this.paymeraShop(req, path, cors);
      const p = await this.paypalSettings();
      if (path === '/api/shop/config' && req.method === 'GET') {
        const pm = await this.paymeraSettings();
        return json({ ready: !!p && !!(await this.privateKey()), clientId: p?.clientId ?? null, mode: p?.mode ?? null, paymera: pm && (await this.privateKey()) ? { mode: pm.mode, rate: pm.rate } : null, catalog: shopCatalog() }, 200, { ...cors, 'Cache-Control': 'no-store' });
      }
      if (req.method !== 'POST') return json({ error: 'غير مسموح' }, 405, cors);
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      if (path === '/api/shop/lookup') {
        if (this.tooMany(`shop|${ip}`)) return json({ error: 'محاولات كتير، جرّب بعد ربع ساعة' }, 429, cors);
        const o = this.getOrder(String(body.id ?? ''));
        if (!o || o.token !== String(body.token ?? '')) {
          this.fail(`shop|${ip}`);
          throw new Error('الطلب مش موجود');
        }
        return json(this.orderView(o), 200, cors);
      }
      if (!p) throw new Error('الدفع الإلكتروني مش جاهز حالياً. تواصل معنا عالواتساب.');
      if (!(await this.privateKey())) throw new Error('البيع مش جاهز حالياً. تواصل معنا عالواتساب.');
      if (path === '/api/shop/order') {
        const { lines, total } = priceCart(body.items);
        const b = (body.buyer ?? {}) as Record<string, unknown>;
        const buyer: Buyer = { name: String(b.name ?? '').trim().slice(0, 80), phone: String(b.phone ?? '').trim().slice(0, 30), email: String(b.email ?? '').trim().slice(0, 120) };
        if (buyer.name.length < 2) throw new Error('اكتب اسمك أو اسم المحل');
        if (!/^[+0-9 ()-]{7,30}$/.test(buyer.phone ?? '')) throw new Error('اكتب رقم واتساب صحيح');
        const r = await this.paypal(p, 'POST', '/v2/checkout/orders', {
          intent: 'CAPTURE',
          purchase_units: [
            {
              description: 'Wazn licenses',
              amount: { currency_code: 'USD', value: money(total), breakdown: { item_total: { currency_code: 'USD', value: money(total) } } },
              items: lines.map((l) => ({ name: l.nameEn.slice(0, 127), quantity: String(l.qty), unit_amount: { currency_code: 'USD', value: money(l.unit) }, category: 'DIGITAL_GOODS' })),
            },
          ],
          application_context: { brand_name: 'Wazn', shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW' },
        });
        if (r.status >= 300 || !r.data.id) throw new Error(`PayPal ما قبل الطلب (${r.status})`);
        const token = crypto.randomUUID().replace(/-/g, '');
        this.putOrder({ id: String(r.data.id), status: 'created', lines, total, buyer, token, createdAt: new Date().toISOString() });
        return json({ id: r.data.id, token }, 200, cors);
      }
      if (path === '/api/shop/capture') {
        const o = this.getOrder(String(body.id ?? ''));
        if (!o) throw new Error('الطلب مش موجود');
        if (o.status === 'paid') return json(this.orderView(o), 200, cors);
        let r = await this.paypal(p, 'POST', `/v2/checkout/orders/${encodeURIComponent(o.id)}/capture`, {});
        // انقبض من قبل (الرد ضاع): منقرا الطلب من PayPal
        if (r.status === 422) r = await this.paypal(p, 'GET', `/v2/checkout/orders/${encodeURIComponent(o.id)}`);
        const cap = r.data.purchase_units?.[0]?.payments?.captures?.[0];
        if (r.data.status !== 'COMPLETED' || !cap || cap.status !== 'COMPLETED') {
          throw new Error(cap?.status === 'PENDING' ? 'الدفعة معلّقة عند PayPal. بس توصل منبعتلك الأكواد عالواتساب.' : 'الدفع ما كمل. جرّب مرة تانية أو تواصل معنا.');
        }
        if (cap.amount?.currency_code !== 'USD' || cap.amount?.value !== money(o.total)) {
          o.status = 'failed';
          o.error = `المبلغ المقبوض ${cap.amount?.value} ${cap.amount?.currency_code} غير ${money(o.total)} USD`;
          this.putOrder(o);
          throw new Error('في خطأ بالمبلغ. تواصل معنا وبنصلّحها.');
        }
        const reg = await this.registry();
        reg.actor = 'المتجر (PayPal)';
        o.result = fulfillOrder(reg, o.lines, o.buyer, o.id);
        o.status = 'paid';
        o.paidAt = new Date().toISOString();
        o.captureId = String(cap.id ?? '');
        o.payer = String(r.data.payer?.email_address ?? '');
        this.putOrder(o);
        reg.record(`بيع من الموقع ${money(o.total)}$: ${o.lines.map((l) => `${l.name} × ${l.qty}`).join('، ')} — ${o.buyer.name}`);
        if (o.result.cloud.some((c) => !c.pending && !c.error)) this.schedulePublish();
        return json(this.orderView(o), 200, cors);
      }
      return json({ error: 'غير موجود' }, 404, cors);
    } catch (e) {
      return json({ error: (e as Error).message }, 400, cors);
    }
  }

  /** أرقام البيع (فريقنا والوكلاء) للبرنامج لما تخلص التجربة. */
  private async contacts(req: Request): Promise<Response> {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=600' };
    if (req.method !== 'GET') return json({ error: 'غير مسموح' }, 405, cors);
    return json((await this.registry()).salesContacts(), 200, cors);
  }

  /** عمل/تغيير/حذف حساب دخول لزبون: كلمة السر بتنولّد وبتنرجع مرة وحدة. */
  private async makeAccount(reg: RegistryCore, id: string, username: string, remove: boolean, agentId?: string, own = ''): Promise<Record<string, unknown>> {
    if (remove) {
      reg.removeAccount(id, agentId);
      return { ok: true };
    }
    const c = reg.find(id);
    const name = username || c.account?.username || '';
    if (!name) throw new HttpError(400, 'اكتب اسم المستخدم');
    if (own && own.length < 6) throw new HttpError(400, 'كلمة السر 6 أحرف على الأقل');
    const password = own || newPassword();
    const salt = randomHex(16);
    reg.setAccount(id, name, await hashPassword(password, salt), salt, agentId);
    return { username: RegistryCore.accountName(name), password, name: c.name, phone: c.phone ?? '' };
  }

  /** البرنامج بيبعت اسم المستخدم وكلمة السر وبصمة الجهاز، ومنرجعله المفتاح الطويل (مفتوح لكل البرامج). */
  private async accountLogin(req: Request): Promise<Response> {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return json({ error: 'غير مسموح' }, 405, cors);
    const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
    const body = (await req.json().catch(() => ({}))) as { username?: unknown; password?: unknown; machineIds?: unknown; platform?: unknown };
    const uname = String(body.username ?? '').trim().toLowerCase().slice(0, 40);
    // حد المحاولات لكل جهاز ولكل اسم مستخدم (بدون ما حدا يقفل حساب غيرو من بعيد أكتر من 15 دقيقة)
    if (this.tooMany(`acct|${ip}`) || this.tooMany(`acct-u|${uname}`)) return json({ error: 'محاولات كتير، جرّب بعد ربع ساعة' }, 429, cors);
    const machineIds = Array.isArray(body.machineIds) ? body.machineIds.map(String).slice(0, 4) : [];
    const bad = () => { this.fail(`acct|${ip}`); this.fail(`acct-u|${uname}`); return json({ error: 'اسم المستخدم أو كلمة السر غلط' }, 400, cors); };
    try {
      if (!(await this.privateKey())) throw new Error('الدخول بحساب مش جاهز حالياً. تواصل مع البائع.');
      const reg = await this.registry();
      const c = reg.accountOf(uname);
      if (!c?.account) return bad();
      if (!sameString(await hashPassword(String(body.password ?? ''), c.account.salt), c.account.hash)) return bad();
      const before = JSON.stringify(reg.customers.map((x) => [x.id, x.machineId, x.status]));
      const out = reg.loginAccount(uname, machineIds, body.platform === 'mobile' ? 'mobile' : undefined);
      if (JSON.stringify(reg.customers.map((x) => [x.id, x.machineId, x.status])) !== before) this.schedulePublish();
      return json({ key: out.key, name: out.name, plan: out.plan, expiresAt: out.expiresAt }, 200, cors);
    } catch (e) {
      return json({ error: (e as Error).message }, 400, cors);
    }
  }

  /** البرنامج بيبعت الكود القصير وبصمات الجهاز، ومنرجعله المفتاح الطويل (مفتوح لكل البرامج، بدون كوكي). */
  private async redeem(req: Request): Promise<Response> {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return json({ error: 'غير مسموح' }, 405, cors);
    const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
    if (this.tooMany(`redeem|${ip}`)) return json({ error: 'محاولات كتير، جرّب بعد ربع ساعة' }, 429, cors);
    const body = (await req.json().catch(() => ({}))) as { code?: unknown; machineIds?: unknown; platform?: unknown; ref?: unknown };
    const machineIds = Array.isArray(body.machineIds) ? body.machineIds.map(String).slice(0, 4) : [];
    try {
      if (!(await this.privateKey())) throw new Error('التفعيل بالكود مش جاهز حالياً. اطلب المفتاح الطويل من البائع.');
      const reg = await this.registry();
      if (typeof body.ref === 'string' && body.ref.trim()) reg.addReferral(body.ref.slice(0, 20), machineIds);
      const before = reg.customers.length;
      const phonesBefore = reg.customers.filter((x) => x.onPhone).length;
      const c = reg.redeem(String(body.code ?? ''), machineIds, body.platform === 'mobile' ? 'mobile' : undefined);
      // رخصة جديدة، أو صارت «نسخة جوال»: منعيد نشر القائمة
      if (reg.customers.length !== before || reg.customers.filter((x) => x.onPhone).length !== phonesBefore) this.schedulePublish();
      return json({ key: c.key, name: c.name, plan: c.plan, expiresAt: c.expiresAt }, 200, cors);
    } catch (e) {
      this.fail(`redeem|${ip}`);
      return json({ error: (e as Error).message }, 400, cors);
    }
  }

  private async route(req: Request, path: string, body: Record<string, unknown>): Promise<Response> {
    // كل نص محدود الطول (ما حدا يعبّي السجل بنصوص ضخمة)
    const str = (k: string) => (typeof body[k] === 'string' ? (body[k] as string).trim().slice(0, k === 'pem' || k === 'token' ? 4000 : 500) : '');
    const num = (k: string) => (body[k] === undefined || body[k] === '' ? undefined : Number(body[k]));
    /** نوع الكود: كمبيوتر بس أو جوال بس (بدونه = متل قبل) */
    const cardOnly = (): 'mobile' | 'pc' | undefined => (body['only'] === 'mobile' || body['only'] === 'pc' ? body['only'] : undefined);
    /** كذا كود دفعة وحدة (count 2–50): بيرجع { cards }، وإذا خلص الرصيد بالنص بيرجع اللي انعمل مع السبب */
    const makeCards = (one: () => unknown) => {
      const count = Math.max(1, Math.min(50, Math.floor(Number(body['count']) || 1)));
      if (count === 1 && body['count'] === undefined) return one();
      const cards: unknown[] = [];
      for (let i = 0; i < count; i++) {
        try {
          cards.push(one());
        } catch (e) {
          if (!cards.length) throw e;
          return { cards, error: `انعمل ${cards.length} من ${count}: ${(e as Error).message}` };
        }
      }
      return { cards };
    };
    const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
    const hasOwner = this.sql.exec(`SELECT 1 FROM users WHERE role = 'owner'`).toArray().length > 0;

    // ── بدون تسجيل دخول ──
    if (path === '/api/me' && req.method === 'GET') {
      const s = await this.session(req);
      if (!s) return json({ user: null, needsSetup: !hasOwner });
      const agent = s.agentId ? (await this.registry()).agents.find((a) => a.id === s.agentId) : null;
      const u = this.sql.exec<UserRow>(`SELECT * FROM users WHERE username = ?`, s.username).toArray()[0];
      return json({ user: { username: s.username, role: s.role, name: agent?.name ?? 'المدير', twoFactor: !!u?.totp } });
    }
    if (path === '/api/setup' && req.method === 'POST') {
      if (hasOwner) throw new HttpError(400, 'الإعداد صار من قبل');
      if (this.tooMany(`setup|${ip}`)) throw new HttpError(429, 'محاولات كتير، جرّب بعد ربع ساعة');
      if (!this.env.SETUP_CODE || !sameString(str('code'), this.env.SETUP_CODE)) {
        this.fail(`setup|${ip}`);
        throw new HttpError(403, 'رمز الإعداد غلط');
      }
      if (str('password').length < 10) throw new HttpError(400, 'كلمة السر لازم تكون 10 حروف عالأقل');
      await this.createUser(str('username').toLowerCase(), str('password'), 'owner', null);
      return json({ ok: true }, 200, { 'Set-Cookie': await this.newSession(str('username').toLowerCase()) });
    }
    if (path === '/api/login' && req.method === 'POST') {
      const username = str('username').toLowerCase();
      const country = req.headers.get('CF-IPCountry') ?? '?';
      if (this.tooMany(`u|${username}`, MAX_USER_FAILS) || this.tooMany(`ip|${ip}`)) throw new HttpError(429, 'محاولات دخول كتير، جرّب بعد ربع ساعة');
      const u = this.sql.exec<UserRow>(`SELECT * FROM users WHERE username = ?`, username).toArray()[0];
      const ok = u && !u.disabled && sameString(await hashPassword(str('password'), u.salt), u.hash);
      if (!ok) {
        this.fail(`u|${username}`);
        this.fail(`ip|${ip}`);
        if (this.tooMany(`u|${username}`, MAX_USER_FAILS) && u) (await this.registry()).record(`⚠ محاولات دخول فاشلة كتير على حساب ${username} (من ${country})، انقفل ربع ساعة`);
        throw new HttpError(401, 'اسم المستخدم أو كلمة السر غلط');
      }
      if (u.totp) {
        // التحقق بخطوتين: بعد كلمة السر الصح، الرمز من تطبيق المصادقة
        if (!str('otp')) return json({ needOtp: true }, 401);
        if (!(await totpOk(await unseal(this.env.SECRET_KEY, u.totp), str('otp')))) {
          this.fail(`u|${username}`);
          this.fail(`ip|${ip}`);
          throw new HttpError(401, 'رمز التحقق غلط');
        }
      }
      if (u.role === 'agent') {
        const a = (await this.registry()).agents.find((x) => x.id === u.agent_id);
        if (!a?.active) throw new HttpError(403, 'حساب الوكيل موقوف. تواصل مع وزن.');
      }
      this.sql.exec(`DELETE FROM fails WHERE k = ?`, `u|${username}`);
      const reg0 = await this.registry();
      const who = u.role === 'owner' ? 'المدير' : (reg0.agents.find((a) => a.id === u.agent_id)?.name ?? username);
      // دخول من بلد أول مرة منشوفه لهالحساب: تنبيه بالسجل (ممكن حدا عرف كلمة السر)
      const seen = JSON.parse(this.kvGet(`countries:${username}`) ?? '[]') as string[];
      const fresh = seen.length > 0 && !seen.includes(country);
      if (!seen.includes(country)) this.kvSet(`countries:${username}`, JSON.stringify([...seen, country].slice(-20)));
      reg0.record(`${fresh ? '⚠ دخول من بلد جديد: ' : 'دخول '}${who} (${country})`, u.agent_id ? { agentId: u.agent_id } : {});
      return json({ ok: true }, 200, { 'Set-Cookie': await this.newSession(username) });
    }
    if (path === '/api/logout' && req.method === 'POST') {
      const t = this.cookieToken(req);
      if (t) this.sql.exec(`DELETE FROM sessions WHERE token = ?`, await sha256(t));
      return json({ ok: true }, 200, { 'Set-Cookie': 'wazn_s=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' });
    }

    const s = await this.session(req);
    if (!s) throw new HttpError(401, 'سجّل دخول من جديد');

    // تأكيد كلمة السر (والرمز إذا التحقق بخطوتين شغّال) قبل العمليات الحساسة: صالح ربع ساعة بهالجلسة بس
    if (path === '/api/reauth' && req.method === 'POST') {
      if (this.tooMany(`u|${s.username}`, MAX_USER_FAILS) || this.tooMany(`ip|${ip}`)) throw new HttpError(429, 'محاولات كتير، جرّب بعد ربع ساعة');
      const u = this.sql.exec<UserRow>(`SELECT * FROM users WHERE username = ?`, s.username).toArray()[0]!;
      const passOk = sameString(await hashPassword(str('password'), u.salt), u.hash);
      const otpOk = !u.totp || (await totpOk(await unseal(this.env.SECRET_KEY, u.totp), str('otp')));
      if (!passOk || !otpOk) {
        this.fail(`u|${s.username}`);
        this.fail(`ip|${ip}`);
        throw new HttpError(400, !passOk ? 'كلمة السر غلط' : 'رمز التحقق غلط');
      }
      this.sql.exec(`UPDATE sessions SET auth_at = ? WHERE token = ?`, Date.now(), s.tokenHash!);
      return json({ ok: true });
    }
    if (s.role === 'owner' && SENSITIVE.test(path) && Date.now() - (s.authAt ?? 0) > (this.env.REAUTH_SECONDS ? Number(this.env.REAUTH_SECONDS) * 1000 : REAUTH_MS)) {
      return json({ reauth: true, error: 'أكّد كلمة السر للمتابعة' }, 403);
    }

    if (path === '/api/password' && req.method === 'POST') {
      const u = this.sql.exec<UserRow>(`SELECT * FROM users WHERE username = ?`, s.username).toArray()[0]!;
      if (!sameString(await hashPassword(str('old'), u.salt), u.hash)) throw new HttpError(400, 'كلمة السر الحالية غلط');
      if (str('new').length < (s.role === 'owner' ? 10 : 8)) throw new HttpError(400, `كلمة السر الجديدة لازم تكون ${s.role === 'owner' ? 10 : 8} حروف عالأقل`);
      await this.setPassword(s.username, str('new'));
      return json({ ok: true }, 200, { 'Set-Cookie': await this.newSession(s.username) });
    }

    if (path === '/api/logout-all' && req.method === 'POST') {
      this.sql.exec(`DELETE FROM sessions WHERE username = ?`, s.username);
      return json({ ok: true }, 200, { 'Set-Cookie': 'wazn_s=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' });
    }
    if (path === '/api/2fa/start' && req.method === 'POST') {
      const secret = base32(crypto.getRandomValues(new Uint8Array(20)));
      this.kvSet(`totp-pending:${s.username}`, await seal(this.env.SECRET_KEY, secret));
      const uri = `otpauth://totp/${encodeURIComponent(`Wazn:${s.username}`)}?secret=${secret}&issuer=Wazn&digits=6&period=30`;
      const qr = qrcode(0, 'M');
      qr.addData(uri);
      qr.make();
      return json({ secret, uri, svg: qr.createSvgTag({ cellSize: 5, margin: 3 }) });
    }
    if (path === '/api/2fa/enable' && req.method === 'POST') {
      const pending = this.kvGet(`totp-pending:${s.username}`);
      if (!pending) throw new HttpError(400, 'ابدأ من جديد');
      if (!(await totpOk(await unseal(this.env.SECRET_KEY, pending), str('code')))) throw new HttpError(400, 'الرمز غلط. تأكد إنو ساعة الجوال مضبوطة وجرّب الرمز الجديد.');
      this.sql.exec(`UPDATE users SET totp = ? WHERE username = ?`, pending, s.username);
      this.kvSet(`totp-pending:${s.username}`, null);
      (await this.registry()).record(`تفعيل التحقق بخطوتين لحساب ${s.username}`);
      return json({ ok: true });
    }
    if (path === '/api/2fa/disable' && req.method === 'POST') {
      const u = this.sql.exec<UserRow>(`SELECT * FROM users WHERE username = ?`, s.username).toArray()[0]!;
      if (!sameString(await hashPassword(str('password'), u.salt), u.hash)) throw new HttpError(400, 'كلمة السر غلط');
      if (u.totp && !(await totpOk(await unseal(this.env.SECRET_KEY, u.totp), str('code')))) throw new HttpError(400, 'رمز التحقق غلط');
      this.sql.exec(`UPDATE users SET totp = NULL WHERE username = ?`, s.username);
      (await this.registry()).record(`⚠ إيقاف التحقق بخطوتين لحساب ${s.username}`);
      return json({ ok: true });
    }

    const reg = await this.registry();
    const canSign = !!(await this.privateKey());
    const needKey = () => {
      if (!canSign) throw new HttpError(400, 'لوحة الإدارة لسا ما فيها مفتاح التوقيع. المدير لازم يرفعه من الإعدادات.');
    };

    // ── الوكيل ──
    if (s.role === 'agent') {
      const agent = reg.agent(s.agentId!);
      reg.actor = agent.name;
      const mine = () => reg.customers.filter((c) => c.agentId === agent.id && !c.removed);
      const own = (id: string) => {
        const c = reg.find(id);
        if (c.agentId !== agent.id) throw new HttpError(403, 'هالزبون مش من زباينك');
        return c;
      };
      if (path === '/api/agent/state' && req.method === 'GET') {
        return json({ agent: { name: agent.name, city: agent.city ?? '', phone: agent.phone ?? '', ...(agent.point ? { point: true } : {}) }, balance: agentBalance(agent), cloud: agentCloud(agent), api: agentApi(agent), lite: agentLite(agent), customers: mine(), cards: reg.cards.filter((c) => c.agentId === agent.id), points: reg.agents.filter((x) => x.parentId === agent.id).map((x) => ({ id: x.id, name: x.name, phone: x.phone ?? '', city: x.city ?? '', active: x.active, balance: agentBalance(x), cloud: agentCloud(x), customers: reg.customers.filter((c) => c.agentId === x.id && !c.phoneOf && !c.removed).length })), tiers: AGENT_TIERS, devices: AGENT_DEFAULT_DEVICES, canSign });
      }
      // أي مدة (شهر، 3، 6، سنة، دائم): الدائم بيغطي كل شي والسنوي بيغطي سنة وأقل؛ flex = الوكيل اختار يصرف من المرن
      const agentPlan = (): Plan => agentPlanOf(str('plan'));
      if (path === '/api/agent/cards' && req.method === 'POST') {
        return json(makeCards(() => reg.createCard({ name: str('name'), phone: str('phone'), plan: agentPlan(), mobile: body['mobile'] === true, agentId: agent.id, flex: body['flex'] === true, only: cardOnly(), ...(body['lite'] === true ? { lite: true } : {}) })));
      }
      // نقاط البيع التابعة للوكيل: بيعملها وبيعطيها أكواد من رصيده
      if (path === '/api/agent/points' && req.method === 'POST') {
        if (agent.point) throw new HttpError(403, 'غير مسموح');
        const username = str('username').toLowerCase();
        if (!USERNAME_RE.test(username)) throw new HttpError(400, 'اسم المستخدم: 3–32 حرف إنكليزي صغير أو رقم (مسموح . _ -)');
        if (this.sql.exec(`SELECT 1 FROM users WHERE username = ?`, username).toArray().length) throw new HttpError(400, 'اسم المستخدم مستعمل');
        const pt = reg.addAgent({ name: str('name'), point: true, parentId: agent.id, ...(str('phone') ? { phone: str('phone') } : {}), ...(str('city') ? { city: str('city') } : {}) });
        const password = newPassword();
        await this.createUser(username, password, 'agent', pt.id);
        return json({ agent: pt, username, password });
      }
      const gp = /^\/api\/agent\/points\/([^/]+)\/grant$/.exec(path);
      if (gp && req.method === 'POST') {
        const out = reg.grantToPoint(agent.id, gp[1]!, {
          count: num('count') ?? 0,
          ...(body['cloud'] === true ? { cloud: true, plan: (str('plan') || 'lifetime') as Plan } : {}),
          ...(str('kind') ? { kind: str('kind') as AgentKind } : {}),
          ...(body['mobile'] === true ? { mobile: true } : {}),
          ...(body['phone'] === true ? { phone: true } : {}),
        });
        return json({ id: out.id, balance: agentBalance(out) });
      }
      const mv = /^\/api\/agent\/cards\/([^/]+)\/void$/.exec(path);
      if (mv && req.method === 'POST') {
        const card = reg.cards.find((c) => c.id === mv[1]);
        if (!card || card.agentId !== agent.id) throw new HttpError(403, 'هالكود مش إلك');
        return json(reg.voidCard(card.id));
      }
      if (path === '/api/agent/trial' && req.method === 'POST') {
        needKey();
        const c = reg.trial({ name: str('name'), machineId: str('machineId'), days: num('days') ?? 0, agentId: agent.id, ...(str('phone') ? { phone: str('phone') } : {}) });
        this.schedulePublish();
        return json({ customer: c });
      }
      if (path === '/api/agent/customers' && req.method === 'POST') {
        needKey();
        const plan = agentPlan();
        const mobile = body['mobile'] === true;
        const c = reg.add({ name: str('name'), machineId: str('machineId'), plan, agentId: agent.id, mobile, flex: body['flex'] === true, ...(body['onPhone'] === true ? { onPhone: true } : {}), ...(body['lite'] === true ? { lite: true } : {}), ...(str('phone') ? { phone: str('phone') } : {}), ...(str('notes') ? { notes: str('notes') } : {}) });
        let phone: Customer | null = null;
        if (mobile && str('phoneMachineId')) phone = reg.addPhone(c.id, str('phoneMachineId'));
        this.schedulePublish();
        return json({ customer: c, phone });
      }
      const msv = /^\/api\/agent\/customers\/([^/]+)\/svc$/.exec(path);
      if (msv && req.method === 'POST') {
        const c = own(msv[1]!);
        return json(await this.svcSubscribe(reg, c.id, {
          agentId: agent.id,
          plan: str('plan') as Plan,
          company: str('company'),
          name: str('name'),
          activity: str('activity') || 'general',
          baseCurrency: str('baseCurrency') || 'SYP',
          ownerUser: str('ownerUser'),
          ownerPass: str('ownerPass'),
        }));
      }
      const ma = /^\/api\/agent\/customers\/([^/]+)\/account$/.exec(path);
      if (ma && req.method === 'POST') return json(await this.makeAccount(reg, own(ma[1]!).id, str('username'), body['remove'] === true, agent.id, str('password')));
      const m = /^\/api\/agent\/customers\/([^/]+)\/(renew|lifetime|phone|cloud|api|rebind|move)$/.exec(path);
      if (m && req.method === 'POST') {
        const c = own(m[1]!);
        if (m[2] === 'api') {
          const out = reg.agentSetApi(agent.id, c.id, (str('plan') || 'annual') as Plan | 'off');
          this.schedulePublish();
          return json(out);
        }
        if (m[2] === 'cloud') {
          // plan: شهري/3/6/سنوي/دائم من رصيده، أو off (القديم on=false)
          const plan = str('plan') || (body['on'] === false ? 'off' : 'lifetime');
          const out = reg.agentSetCloud(agent.id, c.id, plan as Plan | 'off');
          this.schedulePublish();
          return json(out);
        }
        needKey();
        const flex = body['flex'] === true;
        const out = m[2] === 'move' ? reg.moveDevice(c.id, str('machineId'), { agentId: agent.id }) : m[2] === 'rebind' ? reg.rebind(c.id, agent.id) : m[2] === 'renew' ? reg.extend(c.id, agentPlanOf(str('plan')), { flex }) : m[2] === 'lifetime' ? reg.extend(c.id, 'lifetime', { flex }) : reg.addPhone(c.id, str('machineId'));
        this.schedulePublish();
        return json(out);
      }
      throw new HttpError(404, 'غير موجود');
    }

    // ── المدير ──
    reg.actor = 'المدير';
    const agentUsers = () => Object.fromEntries(this.sql.exec<{ username: string; agent_id: string }>(`SELECT username, agent_id FROM users WHERE role = 'agent'`).toArray().map((u) => [u.agent_id, u.username]));
    if (path === '/api/state' && req.method === 'GET') {
      const users = agentUsers();
      return json({
        customers: reg.customers,
        agents: reg.agents.map((a) => ({ ...a, balance: agentBalance(a), cloudBalance: agentCloud(a), apiBalance: agentApi(a), liteBalance: agentLite(a), username: users[a.id] ?? null })),
        update: reg.appUpdate ?? null,
        rates: reg.rates ?? null,
        cards: reg.cards,
        tiers: AGENT_TIERS,
        pointTiers: POINT_TIERS,
        pointUnit: POINT_UNIT,
        storage: this.storageInfo(),
        plans: PLANS,
        devices: AGENT_DEFAULT_DEVICES,
        log: reg.log.slice(-400).reverse(),
        lastPublished: reg.lastPublished ?? null,
        publish: JSON.parse(this.kvGet('publishStatus') ?? 'null'),
        pending: this.kvGet('dirty') === '1',
        settings: { hasKey: canSign, hasGithub: !!this.kvGet('secret:github'), feedRepo: this.env.FEED_REPO, paypal: await this.paypalSettings().then((p) => (p ? { clientId: p.clientId, mode: p.mode } : null)), paymera: await this.paymeraSettings().then((p) => (p ? { terminalId: p.terminalId, mode: p.mode, rate: p.rate } : null)) },
        orders: this.orders().map((o) => ({ ...o, token: undefined })),
        invoices: this.invoices(),
      });
    }

    // فواتير الاشتراك: رقم متسلسل وسجل، والصورة بتنرسم بالمتصفح
    if (path === '/api/invoices' && req.method === 'POST') {
      const price = num('price') ?? NaN;
      const inv = {
        name: str('name'),
        phone: str('phone'),
        plan: str('plan'),
        planName: str('planName'),
        mobile: body.mobile === true,
        devices: Math.max(1, Math.min(20, Math.round(num('devices') ?? 2))),
        price,
        currency: str('currency') === 'SYP' ? 'SYP' : 'USD',
        date: str('date'),
        until: str('until'),
        paid: body.paid !== false,
        code: str('code'),
        note: str('note'),
        customerId: str('customerId'),
        createdAt: new Date().toISOString(),
      };
      if (!inv.name) throw new HttpError(400, 'اكتب اسم العميل');
      if (!inv.planName) throw new HttpError(400, 'اختار نوع الاشتراك');
      if (!(Number.isFinite(price) && price >= 0 && price < 1e9)) throw new HttpError(400, 'السعر غير صالح');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(inv.date) || (inv.until && !/^\d{4}-\d{2}-\d{2}$/.test(inv.until))) throw new HttpError(400, 'تاريخ غير صالح');
      const n = this.sql.exec<{ n: number }>(`INSERT INTO invoices (v) VALUES (?) RETURNING n`, JSON.stringify(inv)).one().n;
      reg.record(`فاتورة اشتراك رقم ${n}: ${inv.name} (${inv.planName})`, inv.customerId ? { customerId: inv.customerId } : {});
      return json({ invoice: { n, ...inv } });
    }
    const im = /^\/api\/invoices\/(\d+)\/void$/.exec(path);
    if (im && req.method === 'POST') {
      const row = this.sql.exec<{ v: string }>(`SELECT v FROM invoices WHERE n = ?`, Number(im[1])).toArray()[0];
      if (!row) throw new HttpError(404, 'الفاتورة مش موجودة');
      const inv = JSON.parse(row.v) as { name: string; void?: string };
      inv.void = new Date().toISOString();
      this.sql.exec(`UPDATE invoices SET v = ? WHERE n = ?`, JSON.stringify(inv), Number(im[1]));
      reg.record(`إلغاء فاتورة اشتراك رقم ${im[1]}: ${inv.name}`);
      return json({ ok: true });
    }

    const touch = <T>(v: T) => {
      this.schedulePublish();
      return json(v);
    };
    if (path === '/api/trial' && req.method === 'POST') {
      needKey();
      const c = reg.trial({ name: str('name'), machineId: str('machineId'), days: num('days') ?? 0, ...(str('phone') ? { phone: str('phone') } : {}), ...(str('notes') ? { notes: str('notes') } : {}) });
      this.schedulePublish();
      return json({ customer: c });
    }
    if (path === '/api/customers' && req.method === 'POST') {
      needKey();
      return touch(
        reg.add({
          name: str('name'),
          machineId: str('machineId'),
          plan: str('plan') as Plan,
          ...(str('phone') ? { phone: str('phone') } : {}),
          ...(str('notes') ? { notes: str('notes') } : {}),
          ...(num('devices') ? { devices: num('devices')! } : {}),
          ...(num('offlineDays') ? { offlineDays: num('offlineDays')! } : {}),
          ...(body['force'] ? { force: true } : {}),
          // زبون للوكيل (هو بيتحكم فيه من لوحته)، والمدير بيختار يخصم من رصيده أو لأ
          ...(str('agentId') ? { agentId: str('agentId') } : {}),
          ...(body['mobile'] === true || body['mobile'] === 'on' ? { mobile: true } : {}),
          ...(body['onPhone'] === true ? { onPhone: true } : {}),
        }, str('agentId') && !(body['charge'] === true || body['charge'] === 'on') ? { free: true } : {}),
      );
    }
    const mac = /^\/api\/customers\/([^/]+)\/account$/.exec(path);
    if (mac && req.method === 'POST') return json(await this.makeAccount(reg, mac[1]!, str('username'), body['remove'] === true, undefined, str('password')));
    const msv = /^\/api\/customers\/([^/]+)\/svc$/.exec(path);
    if (msv && req.method === 'POST') {
      needKey();
      return json(await this.svcSubscribe(reg, msv[1]!, {
        plan: str('plan') as Plan,
        company: str('company'),
        name: str('name'),
        activity: str('activity') || 'general',
        baseCurrency: str('baseCurrency') || 'SYP',
        ownerUser: str('ownerUser'),
        ownerPass: str('ownerPass'),
      }));
    }
    const mc = /^\/api\/customers\/([^/]+)\/(extend|status|update|cloud|api|lite|phone|onphone|reissue|transfer|remove|rebind|move)$/.exec(path);
    if (mc && req.method === 'POST') {
      const [, id, action] = mc;
      if (action !== 'status' && action !== 'cloud' && action !== 'api' && action !== 'lite' && action !== 'onphone') needKey();
      if (action === 'api') {
        const c = reg.setApiPlan(id!, (str('plan') || 'off') as Plan | 'off');
        await this.linkState(c);
        return touch(c);
      }
      if (action === 'extend') {
        if (!(str('plan') in PLANS)) throw new HttpError(400, 'نوع الاشتراك غير معروف');
        return touch(reg.extend(id!, str('plan') as Plan, body['free'] === true ? { free: true } : {}));
      }
      if (action === 'status') {
        if (!['active', 'suspended', 'revoked'].includes(str('status'))) throw new HttpError(400, 'حالة غير معروفة');
        const c = reg.setStatus(id!, str('status') as FeedStatus, str('message') || undefined);
        await this.linkState(c).catch(() => undefined);
        return touch(c);
      }
      if (action === 'cloud') {
        const plan = str('plan');
        return touch(plan ? reg.setCloudPlan(id!, plan as Plan | 'off') : reg.setCloud(id!, body['on'] === true));
      }
      if (action === 'phone') return touch(reg.addPhone(id!, str('machineId')));
      if (action === 'onphone') return touch(reg.setOnPhone(id!, body['on'] === true));
      if (action === 'lite') return touch(reg.setLite(id!, body['on'] === true));
      // امسح وفعّل من جديد: نفس البصمة (أو بصمة جديدة إذا انبعتت)، كود تفعيل جديد
      if (action === 'reissue') {
        const c = reg.reissue(id!, str('machineId') || undefined);
        await this.linkState(c).catch(() => undefined);
        return touch(c);
      }
      // نقل الرخصة لوكيل (أو رجّعها مباشر)، مع خصم من رصيده أو بدون
      if (action === 'rebind') return touch(reg.rebind(id!));
      if (action === 'move') return touch(reg.moveDevice(id!, str('machineId')));
      if (action === 'remove') {
        const before = reg.customers.find((x) => x.id === id);
        const r = touch(reg.removeCustomer(id!));
        if (before) await this.linkState(before).catch(() => undefined);
        return r;
      }
      if (action === 'transfer') return touch(reg.transfer(id!, str('agentId') || null, { charge: body['charge'] === true || body['charge'] === 'on' }));
      return touch(
        reg.update(id!, {
          ...(body['name'] !== undefined ? { name: str('name') } : {}),
          ...(body['phone'] !== undefined ? { phone: str('phone') } : {}),
          ...(body['notes'] !== undefined ? { notes: str('notes') } : {}),
          ...(num('devices') ? { devices: num('devices')! } : {}),
          ...(num('offlineDays') ? { offlineDays: num('offlineDays')! } : {}),
          ...(str('machineId') ? { machineId: str('machineId') } : {}),
        }),
      );
    }
    if (path === '/api/cards' && req.method === 'POST') {
      return json(makeCards(() => reg.createCard({ name: str('name'), phone: str('phone'), plan: str('plan') as Plan, mobile: body['mobile'] === true, only: cardOnly(), ...(body['lite'] === true || str('lite') === 'on' ? { lite: true } : {}), ...(num('devices') ? { devices: num('devices')! } : {}) })));
    }
    const mcv = /^\/api\/cards\/([^/]+)\/void$/.exec(path);
    if (mcv && req.method === 'POST') return json(reg.voidCard(mcv[1]!));
    if (path === '/api/agents' && req.method === 'POST') {
      const username = str('username').toLowerCase();
      if (!USERNAME_RE.test(username)) throw new HttpError(400, 'اسم المستخدم: 3–32 حرف إنكليزي صغير أو رقم (مسموح . _ -)');
      if (this.sql.exec(`SELECT 1 FROM users WHERE username = ?`, username).toArray().length) throw new HttpError(400, 'اسم المستخدم مستعمل');
      const a = reg.addAgent({ name: str('name'), ...(body['point'] === true || str('point') === 'true' ? { point: true } : {}), ...(str('parentId') ? { parentId: str('parentId') } : {}), ...(str('phone') ? { phone: str('phone') } : {}), ...(str('city') ? { city: str('city') } : {}), ...(str('notes') ? { notes: str('notes') } : {}) });
      const password = newPassword();
      await this.createUser(username, password, 'agent', a.id);
      if (str('tier')) {
        if (str('tier').startsWith('pt-')) reg.addPointPackage(a.id, str('tier'));
        else reg.addPackage(a.id, { tier: str('tier') });
      }
      return json({ agent: a, username, password });
    }
    const ma = /^\/api\/agents\/([^/]+)\/(package|deduct|update|reset|login|cloud|apibal|litebal|delete)$/.exec(path);
    if (ma && req.method === 'POST') {
      const [, id, action] = ma;
      const a = reg.agent(id!);
      if (action === 'package') {
        if (str('tier').startsWith('pt-')) return json(reg.addPointPackage(a.id, str('tier')));
        return json(
          reg.addPackage(a.id, {
            ...(str('tier') ? { tier: str('tier') } : {}),
            ...(str('kind') ? { kind: str('kind') as AgentKind } : {}),
            ...(body['mobile'] === true ? { mobile: true } : {}),
            ...(body['phone'] === true ? { phone: true } : {}),
            ...(num('count') !== undefined ? { count: num('count')! } : {}),
            ...(num('price') !== undefined ? { price: num('price')! } : {}),
            ...(str('currency') === 'USD' ? { currency: 'USD' as const } : {}),
            ...(str('note') ? { note: str('note') } : {}),
          }),
        );
      }
      if (action === 'cloud' || action === 'apibal' || action === 'litebal') return json(reg.addSvc(a.id, (action === 'apibal' ? 'api' : action === 'litebal' ? 'lite' : 'cloud') as AgentSvc, num('count') ?? 0, str('note') || undefined, (str('plan') || 'lifetime') as Plan));
      if (action === 'deduct') {
        return json(
          reg.deductPackage(a.id, {
            kind: str('kind') === 'lifetime' ? 'lifetime' : str('kind') === 'flex' ? 'flex' : 'annual',
            ...(body['mobile'] === true ? { mobile: true } : {}),
            ...(body['phone'] === true ? { phone: true } : {}),
            count: num('count') ?? 0,
            ...(num('refund') !== undefined ? { refund: num('refund')! } : {}),
            ...(str('note') ? { note: str('note') } : {}),
          }),
        );
      }
      if (action === 'delete') {
        // حذف نهائي: حسابه وجلساته بينمسحوا، والسجل بيتعدّل وبينتشر
        if (str('confirm') !== a.name) throw new HttpError(400, 'اكتب اسم الوكيل بالضبط للتأكيد');
        const out = reg.deleteAgent(a.id, { revokeCustomers: body['revokeCustomers'] === true });
        for (const u of this.sql.exec<UserRow>(`SELECT username FROM users WHERE agent_id = ?`, a.id).toArray()) this.sql.exec(`DELETE FROM sessions WHERE username = ?`, u.username);
        this.sql.exec(`DELETE FROM users WHERE agent_id = ?`, a.id);
        return touch(out);
      }
      if (action === 'reset') {
        const u = this.sql.exec<UserRow>(`SELECT * FROM users WHERE agent_id = ?`, a.id).toArray()[0];
        if (!u) throw new HttpError(400, 'هالوكيل ما إلو حساب دخول');
        const password = newPassword();
        await this.setPassword(u.username, password);
        reg.record(`كلمة سر جديدة للوكيل ${a.name}`, { agentId: a.id });
        return json({ username: u.username, password });
      }
      if (action === 'login') {
        // وكيل قديم (من السجل المستورد) بدون حساب دخول
        const username = str('username').toLowerCase();
        const password = newPassword();
        await this.createUser(username, password, 'agent', a.id);
        reg.record(`حساب دخول للوكيل ${a.name}`, { agentId: a.id });
        return json({ username, password });
      }
      const out = reg.updateAgent(a.id, {
        ...(body['name'] !== undefined ? { name: str('name') } : {}),
        ...(body['phone'] !== undefined ? { phone: str('phone') } : {}),
        ...(body['city'] !== undefined ? { city: str('city') } : {}),
        ...(body['notes'] !== undefined ? { notes: str('notes') } : {}),
        ...(typeof body['active'] === 'boolean' ? { active: body['active'] as boolean } : {}),
        ...(typeof body['point'] === 'boolean' ? { point: body['point'] as boolean } : {}),
        ...(body['parentId'] !== undefined ? { parentId: str('parentId') || null } : {}),
      });
      if (body['active'] === false) {
        // إيقاف الوكيل بيطلعه من اللوحة فوراً
        const u = this.sql.exec<UserRow>(`SELECT username FROM users WHERE agent_id = ?`, a.id).toArray()[0];
        if (u) this.sql.exec(`DELETE FROM sessions WHERE username = ?`, u.username);
      }
      return json(out);
    }
    if (path === '/api/update' && req.method === 'POST') {
      if (body['clear']) return touch({ update: reg.setUpdate(null) ?? null });
      const upImg = typeof body['image'] === 'string' ? (body['image'] as string).trim().slice(0, 210000) : '';
      return touch({ update: reg.setUpdate({ version: str('version'), url: str('url'), notes: str('notes'), ...(str('minVersion') ? { minVersion: str('minVersion') } : {}), ...(upImg ? { image: upImg } : {}) }) });
    }
    if (path === '/api/rates' && req.method === 'POST') {
      // سعر الصرف لكل البرامج: كم ليرة سورية جديدة لكل وحدة (USD, EUR, TRY...)
      if (body['clear']) return touch({ rates: reg.setRates(null) ?? null });
      const values = body['values'] && typeof body['values'] === 'object' ? (body['values'] as Record<string, string | number>) : {};
      return touch({ rates: reg.setRates(values) ?? null });
    }
    if (path === '/api/backup' && req.method === 'GET') {
      // نسخة احتياطية من كل السجل (بدون المفتاح الخاص ورمز GitHub): بتنفتح بلوحة الإدارة القديمة كمان
      const stamp = new Date().toISOString().slice(0, 10);
      reg.record('تنزيل نسخة احتياطية');
      return new Response(JSON.stringify(reg.raw, null, 1), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="wazn-registry-${stamp}.json"`, 'Cache-Control': 'no-store', ...SECURITY_HEADERS } });
    }
    if (path === '/api/publish' && req.method === 'POST') {
      return json(await this.publish());
    }

    // ── الإعدادات (مرة وحدة) ──
    if (path === '/api/settings/key' && req.method === 'POST') {
      const pem = str('pem');
      let pub: string;
      try {
        pub = publicKeyFromPrivate(pem);
      } catch {
        throw new HttpError(400, 'هاد مش ملف مفتاح صالح. ارفع keys/license-private.pem');
      }
      const norm = (k: string) => k.replace(/\s/g, '');
      if (norm(pub) !== norm(this.env.EXPECTED_PUBLIC_KEY)) throw new HttpError(400, 'هالمفتاح مش مفتاح وزن الحقيقي (ما بيطابق المفتاح العام بالبرنامج). تأكد إنك رفعت keys/license-private.pem');
      this.kvSet('secret:privateKey', await seal(this.env.SECRET_KEY, pem));
      this.reg = null;
      return json({ ok: true });
    }
    if (path === '/api/settings/github' && req.method === 'POST') {
      const token = str('token');
      if (!token) throw new HttpError(400, 'الرمز فاضي');
      const r = await fetch(`https://api.github.com/repos/${this.env.FEED_REPO}`, { headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'wazn-panel', Accept: 'application/vnd.github+json' } });
      if (!r.ok) throw new HttpError(400, `GitHub ما قبل الرمز (${r.status}). تأكد إنو إلو صلاحية Contents: Read and write على ${this.env.FEED_REPO}`);
      const perms = ((await r.json()) as { permissions?: { push?: boolean } }).permissions;
      if (perms && !perms.push) throw new HttpError(400, 'الرمز ما إلو صلاحية كتابة على المستودع');
      this.kvSet('secret:github', await seal(this.env.SECRET_KEY, token));
      // منجرّب ننشر فوراً حتى ما تضل رسالة «ما في رمز» القديمة
      return json({ ok: true, publish: await this.publish() });
    }
    if (path === '/api/courses' || path.startsWith('/api/courses/')) return await this.coursesAdmin(req, path, body, reg);
    if (path === '/api/promo' || path.startsWith('/api/promo/')) {
      // عرض لأصحاب «جرّب 7 أيام» عالواتساب: النص، مين انبعتلو، ومين ما بدو رسائل. حد 25 باليوم حتى ما ينحظر الرقم.
      const st = JSON.parse(this.kvGet('promo:state') ?? '{}') as { text?: string; sent?: Record<string, string>; out?: Record<string, string> };
      st.sent ??= {};
      st.out ??= {};
      const day = (t: string | number) => new Date(new Date(t).getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
      const today = day(Date.now());
      const sentToday = () => Object.values(st.sent!).filter((t) => day(t) === today).length;
      const save = () => this.kvSet('promo:state', JSON.stringify(st));
      const phone = String(body.phone ?? '').replace(/\D/g, '').slice(0, 20);
      if (path === '/api/promo' && req.method === 'GET') return json({ text: st.text ?? '', sent: st.sent, out: st.out, today: sentToday(), limit: PROMO_DAILY });
      if (req.method !== 'POST') throw new HttpError(405, 'غير مسموح');
      if (path === '/api/promo/text') {
        st.text = String(body.text ?? '').slice(0, 1500);
        save();
        return json({ ok: true });
      }
      if (!phone) throw new HttpError(400, 'الرقم فاضي');
      if (path === '/api/promo/sent') {
        if (!st.sent[phone] && sentToday() >= PROMO_DAILY) throw new HttpError(400, `خلصت رسائل اليوم (${PROMO_DAILY}). كمّل بكرا حتى ما ينحظر الرقم.`);
        st.sent[phone] = new Date().toISOString();
        save();
        return json({ ok: true, today: sentToday() });
      }
      if (path === '/api/promo/out') {
        if (body.on === false) delete st.out[phone];
        else st.out[phone] = new Date().toISOString();
        save();
        reg.record(`عرض التجربة: ${phone} ${body.on === false ? 'رجع عالقائمة' : 'ما بدو رسائل'}`);
        return json({ ok: true });
      }
      throw new HttpError(404, 'غير موجود');
    }
    if (path === '/api/messenger' || path === '/api/settings/messenger' || path.startsWith('/api/messenger/')) {
      if (path !== '/api/messenger' && req.method !== 'POST') throw new HttpError(405, 'غير مسموح');
      const out = await this.messengerRoute(path, body, new URL(req.url).origin);
      if (out) return out;
    }
    if (path === '/api/settings/paymera' && req.method === 'POST') {
      const apiKey = str('apiKey');
      const terminalId = str('terminalId');
      if (!apiKey && !terminalId) {
        this.kvSet('secret:paymera', null);
        reg.record('إيقاف الدفع ببطاقة محلية (Paymera)');
        return json({ ok: true });
      }
      const mode = body['mode'] === 'live' ? 'live' : 'test';
      const rate = Number(body['rate']);
      if (!/^[0-9]{8}$/.test(terminalId)) throw new HttpError(400, 'الـ Terminal ID لازم يكون 8 أرقام');
      if (apiKey.length < 8) throw new HttpError(400, 'اكتب الـ API Key');
      if (!(rate > 0 && rate < 100000)) throw new HttpError(400, 'اكتب سعر الدولار بالليرة السورية الجديدة');
      this.kvSet('secret:paymera', await seal(this.env.SECRET_KEY, JSON.stringify({ apiKey, terminalId, mode, rate } satisfies PaymeraSettings)));
      reg.record(`ربط Paymera (${mode === 'live' ? 'حقيقي' : 'تجربة'}) — الدولار ${rate} ل.س`);
      return json({ ok: true });
    }
    if (path === '/api/settings/paypal' && req.method === 'POST') {
      const clientId = str('clientId');
      const secret = str('secret');
      const mode = body['mode'] === 'live' ? 'live' : 'sandbox';
      if (!clientId && !secret) {
        this.kvSet('secret:paypal', null);
        reg.record('إيقاف الدفع بـ PayPal');
        return json({ ok: true });
      }
      const settings: PaypalSettings = { clientId, secret, mode };
      try {
        await this.paypalToken(settings);
      } catch {
        throw new HttpError(400, `PayPal ما قبل الـ Client ID والـ Secret (${mode === 'live' ? 'Live' : 'Sandbox'}). تأكد إنك نسختهن من نفس التطبيق ونفس الوضع.`);
      }
      this.kvSet('secret:paypal', await seal(this.env.SECRET_KEY, JSON.stringify(settings)));
      reg.record(`ربط PayPal (${mode === 'live' ? 'حقيقي' : 'تجربة'})`);
      return json({ ok: true });
    }
    if (path === '/api/import' && req.method === 'POST') {
      // نقل السجل من لوحة الإدارة القديمة (keys/registry.json) مرة وحدة
      needKey();
      if (reg.customers.length || reg.agents.length) throw new HttpError(400, 'اللوحة فيها بيانات أصلاً. الاستيراد بيصير مرة وحدة على لوحة فاضية بس.');
      let data: RegistryFile;
      try {
        data = JSON.parse(String(body['registry'] ?? '')) as RegistryFile;
      } catch {
        throw new HttpError(400, 'الملف مش registry.json صالح');
      }
      if (!Array.isArray(data.customers)) throw new HttpError(400, 'الملف مش registry.json صالح');
      reg.raw.customers.push(...data.customers);
      reg.raw.agents = [...(data.agents ?? [])];
      if (data.update) reg.raw.update = data.update;
      if (data.rates) reg.raw.rates = data.rates;
      reg.record(`استيراد السجل القديم: ${data.customers.length} زبون و${(data.agents ?? []).length} وكيل`);
      this.schedulePublish();
      return json({ customers: data.customers.length, agents: (data.agents ?? []).length });
    }
    throw new HttpError(404, 'غير موجود');
  }
}
