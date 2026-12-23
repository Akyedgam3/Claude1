import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BRAND, featureLocked } from '../brand';
import { normalizeShortCode, SELF_TRIAL_NAME } from './format';
import { normalizeRefCode } from './referral';
import { cleanFeedRates, type FeedRates } from '../core/feed-rates';
import { checkLicense, machineIds as readMachineIds, offlineDaysOf, parseFeed, parseLicense, PLANS, updateFor, type LicenseCheck, type LicenseFeed, type UpdateInfo } from './license';

// يحفظ مفتاح الترخيص وآخر قائمة حالة ووقت آخر تحقق في ملف مشفّر على الجهاز.
// التلاعب بالملف يجعله غير صالح فيُعامل كأنه لم يتم أي تحقق.

interface Stored {
  key?: string;
  feed?: string; // آخر قائمة حالة موقّعة كما وصلت
  lastOnline?: string; // ISO
  lastSeen?: string; // ISO
  /** آخر قائمة «تواصل معنا» (الفريق والوكلاء) وصلت من اللوحة، حتى تبيّن بدون نت. */
  contacts?: SalesContacts;
}

/** أرقام البيع: فريق وزن والوكلاء (من لوحة الإدارة). */
export interface SalesContacts {
  team: { name: string; phone: string; city?: string }[];
  agents: { name: string; phone: string; city?: string }[];
}

export interface LicenseStatus {
  machineId: string;
  locked: boolean;
  reason?: Extract<LicenseCheck, { status: 'locked' }>['reason'];
  message?: string;
  licenseId?: string;
  customer?: string;
  planName?: string;
  expiresAt?: string | null;
  daysLeft?: number | null;
  devices: number;
  /** خدمة الاتصال عن بعد مفعّلة لهالترخيص (من القائمة الموقّعة). */
  cloud: boolean;
  /** «ربط الموقع (API)» مفعّل لهالترخيص (من القائمة الموقّعة). */
  api?: boolean;
  onlineEnabled: boolean;
  lastOnline?: string;
  /** وقت نشر آخر قائمة حالة وصلت لهالجهاز (حتى يتأكد البائع إنو التعديل وصل). */
  feedIssuedAt?: string;
  /** أيام متبقية قبل القفل إن لم يتصل بالإنترنت. */
  offlineDaysLeft?: number;
  /** «جرّب 7 أيام» (فعّلها الزبون من البرنامج). */
  trial?: boolean;
  /** نسخة أحدث منشورة (من القائمة الموقّعة). */
  update?: UpdateInfo & { mandatory: boolean };
  /** سعر الصرف المنشور من لوحة الإدارة (من القائمة الموقّعة). */
  rates?: FeedRates;
  /** «جيب جارك»: كم زبون اشترك بكود الدعوة تبع هالرخصة. */
  refs?: number;
}

export interface ManagerOptions {
  dataDir: string;
  publicKey: string;
  feedUrls: string[];
  fetcher?: (url: string) => Promise<string>;
  now?: () => Date;
  machineId?: string;
  /** البصمة القديمة لنفس الجهاز (تراخيص قبل 1.2.19). */
  legacyMachineId?: string;
  /** نسخة البرنامج الحالية، لمعرفة إذا في تحديث. */
  appVersion?: string;
  /** روابط التفعيل بالكود القصير (لوحة الإدارة على النت). */
  redeemUrls?: string[];
  /** «mobile» للجوال (أندرويد والآيفون): اللوحة بتفتح «عن بعد» ببلاش مع نسخة الجوال. */
  platform?: 'mobile' | 'desktop';
}

const DAY = 86_400_000;

/**
 * اسم الخطة والتجربة حسب الانتهاء الفعلي (بعد قائمة الحالة): التجربة اللي حوّلها المدير/الوكيل لاشتراك من اللوحة
 * بتضل بنفس المفتاح (اسمه «نسخة تجريبية») بس انتهاؤها بيتغيّر بالقائمة، فما منعتبرها تجربة إلا إذا مدّتها قصيرة.
 */
function planInfo(payload: { id: string; customer: string; plan: keyof typeof PLANS; issuedAt: string }, expiresAt: string | null): Pick<LicenseStatus, 'licenseId' | 'customer' | 'planName' | 'trial'> {
  const selfTrial = payload.customer === SELF_TRIAL_NAME;
  const span = expiresAt === null ? Infinity : (new Date(expiresAt).getTime() - new Date(payload.issuedAt).getTime()) / DAY;
  if (selfTrial && span <= 8) return { licenseId: payload.id, customer: payload.customer, planName: 'تجربة', trial: true };
  // الانتهاء الفعلي غيّر المدة (تمديد من اللوحة): اسم الخطة حسب المدة الحقيقية
  let plan = payload.plan;
  if (expiresAt === null) plan = 'lifetime';
  else if (selfTrial || plan === 'lifetime') plan = span > 300 ? 'annual' : span > 150 ? 'semiannual' : span > 60 ? 'quarterly' : 'monthly';
  return { licenseId: payload.id, customer: selfTrial ? 'مشترك بوزن' : payload.customer, planName: PLANS[plan].nameAr };
}

async function defaultFetch(url: string): Promise<string> {
  const sep = url.includes('?') ? '&' : '?';
  const res = await fetch(`${url}${sep}t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export class LicenseManager {
  readonly machineId: string;
  private readonly legacyId: string;
  private readonly file: string;
  private readonly secret: Buffer;
  private readonly fetcher: (url: string) => Promise<string>;
  private readonly now: () => Date;

  constructor(private readonly o: ManagerOptions) {
    const ids = o.machineId ? { id: o.machineId, legacy: o.legacyMachineId ?? o.machineId } : readMachineIds();
    this.machineId = ids.id;
    this.legacyId = ids.legacy;
    this.file = path.join(o.dataDir, 'license.dat');
    // مفتاح تشفير ملف الترخيص من البصمة القديمة حتى يضل الملف المحفوظ ينقرا بعد التحديث
    this.secret = createHash('sha256').update(`mizan-local|${this.legacyId}`).digest();
    this.fetcher = o.fetcher ?? defaultFetch;
    this.now = o.now ?? (() => new Date());
  }

  get onlineEnabled(): boolean {
    return this.o.feedUrls.length > 0;
  }

  private read(): Stored {
    try {
      const buf = fs.readFileSync(this.file);
      const decipher = createDecipheriv('aes-256-gcm', this.secret, buf.subarray(0, 12));
      decipher.setAuthTag(buf.subarray(12, 28));
      return JSON.parse(Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8'));
    } catch {
      return {};
    }
  }

  private write(data: Stored): void {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.secret, iv);
    const ct = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    // حفظ آمن: ملف مؤقت ثم استبدال، حتى لا يضيع الترخيص إن انقطعت الكهرباء أثناء الحفظ
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, Buffer.concat([iv, cipher.getAuthTag(), ct]));
    fs.renameSync(tmp, this.file);
  }

  private feedOf(data: Stored): LicenseFeed | null {
    return data.feed ? parseFeed(data.feed, this.o.publicKey) : null;
  }

  /** المفتاح الطويل المحفوظ (لإثبات الرخصة للوحة، متل «ربط الموقع»). */
  licenseKey(): string | null {
    return this.read().key || null;
  }

  status(): LicenseStatus {
    const data = this.read();
    const now = this.now();
    const check = checkLicense(data.key, this.o.publicKey, {
      machineId: [this.machineId, this.legacyId],
      now,
      ...(data.lastSeen ? { lastSeen: new Date(data.lastSeen) } : {}),
      feed: this.feedOf(data),
      lastOnline: data.lastOnline ? new Date(data.lastOnline) : null,
      onlineRequired: this.onlineEnabled,
    });
    if (check.status !== 'locked' || check.reason !== 'clock') {
      if (!data.lastSeen || new Date(data.lastSeen) < now) this.write({ ...data, lastSeen: now.toISOString() });
    }
    const payload = check.payload;
    const update = this.o.appVersion ? updateFor(this.feedOf(data), this.o.appVersion) : null;
    const base: LicenseStatus = {
      // جهاز مفعّل بالبصمة القديمة بيضل يعرضها (هي اللي مسجّلة عندنا)
      machineId: payload && payload.machineId === this.legacyId ? this.legacyId : this.machineId,
      locked: check.status === 'locked',
      devices: check.status === 'valid' ? check.devices : (payload?.devices ?? 1),
      cloud: check.status === 'valid' && check.cloud && !featureLocked('cloud'),
      ...(check.status === 'valid' && check.api && !featureLocked('siteLink') ? { api: true } : {}),
      ...(check.status === 'valid' && check.refs ? { refs: check.refs } : {}),
      onlineEnabled: this.onlineEnabled,
      ...(data.lastOnline ? { lastOnline: data.lastOnline } : {}),
      ...(this.feedOf(data) ? { feedIssuedAt: this.feedOf(data)!.issuedAt } : {}),
      ...(update ? { update } : {}),
      ...(cleanFeedRates(this.feedOf(data)?.rates) ? { rates: cleanFeedRates(this.feedOf(data)?.rates)! } : {}),
      ...(payload ? planInfo(payload, check.status === 'valid' ? check.expiresAt : payload.expiresAt) : {}),
    };
    if (check.status === 'locked') return { ...base, reason: check.reason, message: check.message };
    const offlineDaysLeft = this.onlineEnabled
      ? Math.max(0, Math.ceil(((data.lastOnline ? new Date(data.lastOnline).getTime() : new Date(check.payload.issuedAt).getTime()) + offlineDaysOf(check.payload) * DAY - now.getTime()) / DAY))
      : undefined;
    return {
      ...base,
      expiresAt: check.expiresAt,
      daysLeft: check.daysLeft,
      ...(check.message ? { message: check.message } : {}),
      ...(offlineDaysLeft !== undefined ? { offlineDaysLeft } : {}),
    };
  }

  /**
   * تفعيل بكود قصير (16 حرف): منبعت الكود وبصمات الجهاز للوحة الإدارة، وبترجّع المفتاح الطويل الموقّع
   * فمنفعّله متل العادة (يعني التحقق من التوقيع والجهاز بيضل هون، واللوحة ما بتقدر تمرّق مفتاح مزوّر).
   */
  async activateCode(text: string, ref?: string): Promise<LicenseStatus> {
    const code = normalizeShortCode(text);
    if (!code) throw new Error('كود التفعيل غلط. لازم يكون 16 حرف ورقم.');
    const offline = 'ما قدرنا نوصل لسيرفر التفعيل. تأكد من النت وجرّب مرة تانية، أو اطلب المفتاح الطويل من البائع.';
    for (const url of this.o.redeemUrls ?? []) {
      let res: Response;
      try {
        res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, machineIds: [this.machineId, this.legacyId], ...this.appInfo(), ...(normalizeRefCode(ref) ? { ref: normalizeRefCode(ref) } : {}) }), signal: AbortSignal.timeout(20_000) });
      } catch {
        continue;
      }
      const j = (await res.json().catch(() => ({}))) as { key?: string; error?: string };
      if (!res.ok) throw new Error(j.error || offline);
      if (typeof j.key === 'string') return this.activate(j.key);
    }
    throw new Error(offline);
  }

  /** دخول بحساب (اسم مستخدم + كلمة سر): اللوحة بتتحقق وبترجّع المفتاح الموقّع لهالجهاز (وبتنقل الترخيص إلو إذا كان على جهاز تاني). */
  async activateAccount(username: string, password: string): Promise<LicenseStatus> {
    const u = String(username ?? '').trim();
    if (!u || !password) throw new Error('اكتب اسم المستخدم وكلمة السر.');
    const offline = 'ما قدرنا نوصل لسيرفر التفعيل. تأكد من النت وجرّب مرة تانية.';
    for (const url of this.panelUrl('/api/account/login')) {
      let res: Response;
      try {
        res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password, machineIds: [this.machineId, this.legacyId], ...this.appInfo() }), signal: AbortSignal.timeout(20_000) });
      } catch {
        continue;
      }
      const j = (await res.json().catch(() => ({}))) as { key?: string; error?: string };
      if (!res.ok) throw new Error(j.error || offline);
      if (typeof j.key === 'string') return this.activate(j.key);
    }
    throw new Error(offline);
  }

  /** شو البرنامج اللي عم يطلب (وزن بلا `brand` متل النسخ القديمة). */
  private appInfo(): { platform?: string; brand?: string } {
    return { ...(this.o.platform ? { platform: this.o.platform } : {}), ...(BRAND.id === 'wazn' ? {} : { brand: BRAND.id }) };
  }

  /** روابط اللوحة (من رابط التفعيل بالكود). */
  private panelUrl(pathname: string): string[] {
    return (this.o.redeemUrls ?? []).map((u) => u.replace(/\/api\/redeem$/, pathname));
  }

  /**
   * تجربة 7 أيام ببلاش، من البرنامج نفسه: اللوحة بتعطي مرة وحدة لكل جهاز (وإذا الجهاز أخدها قبل بترجّع نفس التجربة).
   */
  async startTrial(who: { name?: string; phone?: string; ref?: string } = {}): Promise<LicenseStatus> {
    const offline = 'ما قدرنا نوصل للسيرفر. التجربة بدها نت لحظة التفعيل بس، تأكد من النت وجرّب مرة تانية.';
    for (const url of this.panelUrl('/api/trial')) {
      let res: Response;
      try {
        res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ machineIds: [this.machineId, this.legacyId], ...this.appInfo(), ...(who.name?.trim() ? { name: who.name.trim() } : {}), ...(who.phone?.trim() ? { phone: who.phone.trim() } : {}), ...(normalizeRefCode(who.ref) ? { ref: normalizeRefCode(who.ref) } : {}) }), signal: AbortSignal.timeout(20_000) });
      } catch {
        continue;
      }
      const j = (await res.json().catch(() => ({}))) as { key?: string; error?: string };
      if (!res.ok) throw new Error(j.error || offline);
      if (typeof j.key === 'string') {
        const key = j.key.trim().replace(/\s+/g, '');
        const payload = parseLicense(key, this.o.publicKey);
        if (!payload) throw new Error('مفتاح التجربة غير صالح');
        if (payload.machineId !== this.machineId && payload.machineId !== this.legacyId) throw new Error('هذا المفتاح صادر لجهاز آخر');
        // التجربة اللي خلصت (أخدها الجهاز قبل): منحفظها متل ما هي فبتطلع شاشة «خلصت التجربة» مع أرقام البيع
        this.write({ ...this.read(), key });
        void this.contacts(true);
        return this.status();
      }
    }
    throw new Error(offline);
  }

  /** أرقام البيع (فريقنا والوكلاء) من اللوحة، والمحفوظة إذا ما في نت. */
  async contacts(refresh = true): Promise<SalesContacts | null> {
    const saved = this.read().contacts ?? null;
    if (!refresh) return saved;
    for (const url of this.panelUrl(BRAND.id === 'wazn' ? '/api/contacts' : `/api/contacts?brand=${BRAND.id}`)) {
      try {
        const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
        if (!res.ok) continue;
        const j = (await res.json()) as SalesContacts;
        const clean = (l: unknown) => (Array.isArray(l) ? l : []).filter((x) => x && typeof x.name === 'string' && typeof x.phone === 'string').slice(0, 60).map((x) => ({ name: String(x.name).slice(0, 80), phone: String(x.phone).slice(0, 30), ...(x.city ? { city: String(x.city).slice(0, 40) } : {}) }));
        const c: SalesContacts = { team: clean(j.team), agents: clean(j.agents) };
        if (!c.team.length && !c.agents.length) continue;
        this.write({ ...this.read(), contacts: c });
        return c;
      } catch {
        /* الرابط التاني */
      }
    }
    return saved;
  }

  /** تفعيل مفتاح جديد. يرمي خطأ إن كان غير صالح لهذا الجهاز. */
  activate(key: string): LicenseStatus {
    const clean = key.trim().replace(/\s+/g, '');
    const payload = parseLicense(clean, this.o.publicKey);
    if (!payload) throw new Error('مفتاح الترخيص غير صالح');
    if (payload.machineId !== this.machineId && payload.machineId !== this.legacyId) throw new Error('هذا المفتاح صادر لجهاز آخر');
    const data = this.read();
    // لا نعيد ضبط وقت آخر تحقق عند التفعيل؛ مهلة العمل بدون إنترنت تُحسب من تاريخ إصدار المفتاح
    // أو من آخر تحقق فعلي، حتى لا يكفي إعادة إدخال المفتاح لتجاوز التحقق
    const old = data.key ? parseLicense(data.key, this.o.publicKey) : null;
    const now = this.now();
    // مفتاح أحدث من البائع (موقّع) دليل على وقت صحيح: يصلح قفل "تاريخ الجهاز" إن قفزت الساعة للمستقبل سابقاً
    const newer = (!old || payload.issuedAt > old.issuedAt) && now.getTime() >= new Date(payload.issuedAt).getTime() - DAY;
    this.write({ ...data, key: clean, ...(newer ? { lastSeen: now.toISOString() } : {}) });
    const s = this.status();
    if (s.locked && s.reason !== 'offline') throw new Error(s.message ?? 'تعذر التفعيل');
    return s;
  }

  /**
   * التحقق من الإنترنت. يعيد true إن وصلت قائمة صالحة.
   * منسأل كل الروابط مع بعض ومناخد الأحدث: إذا الرابط الأول محجوب والاحتياطي مخزّن نسخة قديمة، ما منعلق عليها.
   */
  async refresh(): Promise<boolean> {
    if (!this.onlineEnabled) return false;
    const got = await Promise.allSettled(this.o.feedUrls.map(async (url) => {
      const text = await this.fetcher(url);
      const feed = parseFeed(text, this.o.publicKey);
      if (!feed) throw new Error('قائمة غير صالحة');
      return { text, feed };
    }));
    const valid = got.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    if (!valid.length) return false;
    const best = valid.reduce((a, b) => (b.feed.issuedAt > a.feed.issuedAt ? b : a));
    const data = this.read();
    const cached = this.feedOf(data);
    // نرفض قائمة أقدم من المحفوظة (حتى لا تُستخدم نسخة قديمة لإعادة تفعيل ترخيص موقوف)
    if (cached && best.feed.issuedAt < cached.issuedAt) return false;
    const now = this.now();
    // القائمة الموقّعة وقت موثوق: إن لم تكن ساعة الجهاز متأخرة عنها نصحّح آخر وقت محفوظ
    const clockOk = now.getTime() >= new Date(best.feed.issuedAt).getTime() - DAY;
    this.write({ ...data, feed: best.text.trim(), lastOnline: now.toISOString(), ...(clockOk ? { lastSeen: now.toISOString() } : {}) });
    return true;
  }
}
