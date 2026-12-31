// دورات وزن (الأكاديمية): حسابات المتدربين، طلبات الدفع بشام كاش مع الإيصال، مراجعة المدير، ورابط نسخة التدريب.
// كل شي محفوظ بـ SQLite تبع الـ Durable Object (جداول trainees / tsessions / aorders / areceipts).

export type CourseId = 'l1' | 'l2';
export type OfferId = CourseId | 'both';

export const COURSES: Record<CourseId, { name: string; short: string }> = {
  l1: { name: 'المستوى الأول: مستخدم وزن', short: 'مستخدم وزن' },
  l2: { name: 'المستوى التاني: محاسب وزن', short: 'محاسب وزن' },
};
export const OFFER_COURSES: Record<OfferId, CourseId[]> = { l1: ['l1'], l2: ['l2'], both: ['l1', 'l2'] };
export const OFFER_NAMES: Record<OfferId, string> = { l1: COURSES.l1.name, l2: COURSES.l2.name, both: 'المستويين سوا' };

/** مدة التدريب من لحظة قبول الإيصال */
export const TRAIN_DAYS = 15;
/** محاولات الامتحان مع كل تسجيل */
export const EXAM_ATTEMPTS = 2;
/** المراجعة الموعودة للزبون: إذا مرقت بيصير الطلب بالأحمر باللوحة */
export const REVIEW_HOURS = 3;
/** أكبر إيصال (base64) — صف SQLite بالـ Durable Object حدّه 2MB */
export const RECEIPT_MAX = 1_900_000;
export const TSESSION_DAYS = 30;

export interface Episode {
  title: string;
  /** رابط الفيديو (فاضي = «قريباً») */
  url?: string;
}

export interface AcademySettings {
  /** التسجيل مفتوح بالموقع */
  open: boolean;
  /** رمز حساب شام كاش (اللي بالباركود) */
  shamCode: string;
  /** ليرة سورية جديدة لكل دولار (لعرض المبلغ بالليرة) */
  rate: number;
  prices: Record<OfferId, number>;
  /** سعر إعادة الامتحان */
  retake: Record<CourseId, number>;
  episodes: Record<CourseId, Episode[]>;
}

export const DEFAULT_ACADEMY: AcademySettings = {
  open: true,
  shamCode: '8b3dacb4512edabc4652274c99e88374',
  rate: 0,
  prices: { l1: 25, l2: 40, both: 55 },
  retake: { l1: 10, l2: 15 },
  episodes: {
    l1: ['التنصيب وإنشاء شركة والمستخدمين', 'المواد والوحدات والأسعار والباركود', 'فاتورة المبيع', 'نقطة البيع والكاشير', 'فاتورة الشراء', 'الزباين والموردين والديون', 'الصندوق والسندات', 'التقارير اليومية والنسخ الاحتياطي'].map((title) => ({ title })),
    l2: ['شجرة الحسابات والقيود', 'العملات وسعر الصرف', 'المخزون: الجرد والتالف والتحويل بين المستودعات', 'التكاليف الإضافية والأصول الثابتة', 'المرتجعات وتعديل وإلغاء الفواتير', 'الموظفين والرواتب', 'الشركاء ورأس المال', 'كشوف الحساب وأعمار الديون', 'قائمة الدخل والميزانية', 'إقفال الفترة والصلاحيات'].map((title) => ({ title })),
  },
};

/** روابط الحلقات (أسماء عشوائية بالموقع، ما في رابط إلها بأي صفحة). بتنعطى بس للمتدرب اللي دورته شغّالة.
 * إذا المدير ما حط رابط للحلقة (أو حط الرابط القديم academy/videos/…) منستعمل هدول. */
export const VIDEO_URLS: Record<CourseId, string[]> = {
  'l1': [
    'https://waznsy.com/academy/v/c030c52b46e3a16809cfff75.mp4',
    'https://waznsy.com/academy/v/ca63036dcdd449a87e8745c0.mp4',
    'https://waznsy.com/academy/v/cc3abbc805e8e6bf586fc2ac.mp4',
    'https://waznsy.com/academy/v/02a72fd7d447a66f7745c2ff.mp4',
    'https://waznsy.com/academy/v/126de8841f6df9465eddb85e.mp4',
    'https://waznsy.com/academy/v/a84ce512a29d32a92c51ed47.mp4',
    'https://waznsy.com/academy/v/5aaa5368cdc472054e721151.mp4',
    'https://waznsy.com/academy/v/75e1b91b1bbdb107b4f717fc.mp4'
  ],
  'l2': [
    'https://waznsy.com/academy/v/15f89857d317088e9915cba9.mp4',
    'https://waznsy.com/academy/v/8c3300ee72c82f96e652188d.mp4',
    'https://waznsy.com/academy/v/6aff05c7431eda24af1638b8.mp4',
    'https://waznsy.com/academy/v/3e93f9463811dc12b6b578e5.mp4',
    'https://waznsy.com/academy/v/d8fb0a95a1e4f490875e2059.mp4',
    'https://waznsy.com/academy/v/8007f5571c67799ec0ab1a40.mp4',
    'https://waznsy.com/academy/v/45cd41f7ac3ba15d0886cb3f.mp4',
    'https://waznsy.com/academy/v/2a64443729a44744c62a30a9.mp4',
    'https://waznsy.com/academy/v/b1875cbb245682df5fbb317e.mp4',
    'https://waznsy.com/academy/v/d2320f1540e57b25e43b784c.mp4'
  ]
};

export function episodeUrl(c: CourseId, i: number, ep: Episode): string | undefined {
  if (ep.url && !ep.url.includes('/academy/videos/')) return ep.url;
  return VIDEO_URLS[c]?.[i];
}

export interface Enrollment {
  /** آخر يوم تدريب (ISO) */
  until: string;
  attempts: number;
  passed?: {
    score: number; at: string; cert: string;
    /** عنوان الشحن من المتدرب */
    ship?: ShipAddress;
    /** طبعناها وبروزناها */
    printed?: string;
    /** انبعتت بالشحن */
    shipped?: { at: string; company: string; ref: string };
    /** وصلت للمتدرب */
    delivered?: string;
  };
  /** امتحان مفتوح هلق (رقم الورقة) */
  exam?: string;
}

export interface Trainee {
  phone: string;
  name: string;
  hash: string;
  salt: string;
  created: string;
  enroll: Partial<Record<CourseId, Enrollment>>;
  /** انعمل من اللوحة (بدون دفع بالموقع) */
  manual?: boolean;
  /** مربوط بحساب غوغل (تسجيل الدخول بغوغل بالموقع) */
  google?: { uid: string; email: string };
  /** البيانات الرسمية للشهادة */
  profile?: TraineeProfile;
}

export interface ShipAddress {
  name: string;
  phone: string;
  gov: string;
  city: string;
  address: string;
  note?: string;
  at: string;
}

/** المحافظات للشحن */
export const GOVS = ['دمشق', 'ريف دمشق', 'حلب', 'إدلب', 'حماة', 'حمص', 'اللاذقية', 'طرطوس', 'دير الزور', 'الرقة', 'الحسكة', 'درعا', 'السويداء', 'القنيطرة', 'خارج سوريا'];

/** عنوان الشحن من النموذج */
export function cleanShip(b: Record<string, unknown>, now = Date.now()): ShipAddress {
  const t = (k: string, n: number) => String(b[k] ?? '').trim().replace(/\s+/g, ' ').slice(0, n);
  const name = t('name', 80);
  if (name.length < 3) throw new Error('اكتب اسم اللي رح يستلم الشهادة');
  const phone = normalizePhone(b.phone);
  if (!phone) throw new Error('اكتب رقم موبايل صحيح للتواصل وقت التسليم');
  const gov = t('gov', 30);
  if (!GOVS.includes(gov)) throw new Error('اختار المحافظة');
  const city = t('city', 60);
  if (city.length < 2) throw new Error('اكتب المدينة أو المنطقة');
  const address = t('address', 300);
  if (address.length < 6) throw new Error('اكتب العنوان بالتفصيل (الحي، الشارع، أقرب معلم)');
  const note = t('note', 200);
  return { name, phone, gov, city, address, ...(note ? { note } : {}), at: new Date(now).toISOString() };
}

/** شو وضع الشهادة المطبوعة */
export function certStage(p: NonNullable<Enrollment['passed']>): 'address' | 'print' | 'ship' | 'transit' | 'done' {
  if (p.delivered) return 'done';
  if (p.shipped) return 'transit';
  if (p.printed) return 'ship';
  return p.ship ? 'print' : 'address';
}

export interface TraineeProfile {
  /** الرقم الوطني (11 رقم) */
  nid: string;
  mother: string;
  /** تاريخ الميلاد YYYY-MM-DD */
  birth: string;
  sex: 'm' | 'f';
}

const digits = (v: unknown) => String(v ?? '').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0));

/** البيانات الرسمية من النموذج: كل حقل بيتفحص */
export function cleanProfile(b: Record<string, unknown>, now = Date.now()): TraineeProfile {
  const nid = digits(b.nid).replace(/\D/g, '');
  if (nid.length !== 11) throw new Error('الرقم الوطني لازم يكون 11 رقم متل ما هو عالهوية');
  const mother = String(b.mother ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  if (mother.length < 2 || /\d/.test(mother)) throw new Error('اكتب اسم الأم متل ما هو عالهوية');
  const birth = digits(b.birth).trim();
  const t = Date.parse(`${birth}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth) || !Number.isFinite(t)) throw new Error('اختار تاريخ الميلاد');
  const age = (now - t) / (365.25 * 86_400_000);
  if (age < 12 || age > 90) throw new Error('تأكد من تاريخ الميلاد');
  const sex = b.sex === 'f' ? 'f' : b.sex === 'm' ? 'm' : null;
  if (!sex) throw new Error('اختار ذكر أو أنثى');
  return { nid, mother, birth, sex };
}

export type OrderStatus = 'pending' | 'approved' | 'rejected';

export interface AcademyOrder {
  id: string;
  phone: string;
  name: string;
  offer: OfferId | 'retake';
  /** للإعادة: أي مستوى */
  course?: CourseId;
  usd: number;
  syp: number;
  txn: string;
  status: OrderStatus;
  created: string;
  reviewedAt?: string;
  reason?: string;
  fileType: string;
  fileHash: string;
  /** إيصال بنفس البصمة انرفع قبل (رقم الطلب التاني) */
  dupOf?: string;
}

/** الرقم بشكل واحد: أرقام بس، 09… ← 9639… */
export function normalizePhone(raw: unknown): string | null {
  let d = String(raw ?? '').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0)).replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 && d.startsWith('09')) d = `963${d.slice(1)}`;
  if (d.length === 9 && d.startsWith('9')) d = `963${d}`;
  return d.length >= 9 && d.length <= 15 ? d : null;
}

/** رقم العملية: حروف وأرقام بس، بدون فراغات وشرطات */
export const normalizeTxn = (raw: unknown) => String(raw ?? '').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[^0-9A-Za-z]/g, '').toUpperCase().slice(0, 40);

export function enrollActive(e: Enrollment | undefined, now = Date.now()): boolean {
  return !!e && Date.parse(e.until) > now;
}

/** إعادة الامتحان: 7 أيام تدريب زيادة */
export const RETAKE_DAYS = 7;

/** التدريب بعد القبول: 15 يوم من هلق (وإذا لسا شغّال ما بيقصر). الإعادة: محاولتين كمان و7 أيام من آخر يوم أو من هلق. */
export function grant(t: Trainee, courses: CourseId[], now = Date.now(), retake = false): void {
  for (const c of courses) {
    const cur = t.enroll[c];
    if (retake) {
      const from = Math.max(now, cur ? Date.parse(cur.until) : 0);
      t.enroll[c] = { ...(cur ?? { attempts: 0 }), until: new Date(from + RETAKE_DAYS * 86_400_000).toISOString(), attempts: (cur?.attempts ?? 0) + EXAM_ATTEMPTS };
      continue;
    }
    const until = Math.max(now + TRAIN_DAYS * 86_400_000, cur ? Date.parse(cur.until) : 0);
    t.enroll[c] = { until: new Date(until).toISOString(), attempts: Math.max(EXAM_ATTEMPTS, enrollActive(cur, now) ? cur!.attempts : 0), ...(cur?.passed ? { passed: cur.passed } : {}) };
  }
}

/** المبلغ لطلب: بالدولار، وبالليرة الجديدة إذا في سعر (مقرّب لفوق) */
export function priceOf(s: AcademySettings, offer: OfferId | 'retake', course?: CourseId): { usd: number; syp: number } {
  const usd = offer === 'retake' ? s.retake[course ?? 'l1'] : s.prices[offer];
  return { usd, syp: s.rate > 0 ? Math.ceil(usd * s.rate) : 0 };
}

/** نوع الملف من بداية الـ data URL (صورة أو PDF بس) */
export function receiptType(dataUrl: string): string | null {
  const m = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,/.exec(dataUrl);
  if (!m) return null;
  return /^[A-Za-z0-9+/]+={0,2}$/.test(dataUrl.slice(m[0].length)) ? m[1]! : null;
}

/** حالة المتدرب للموقع (بدون كلمة السر) مع الحلقات للمستويات الشغّالة */
export function traineeView(t: Trainee, s: AcademySettings, orders: AcademyOrder[], now = Date.now()) {
  const courses = (Object.keys(COURSES) as CourseId[]).map((c) => {
    const e = t.enroll[c];
    const active = enrollActive(e, now);
    return {
      id: c,
      name: COURSES[c].name,
      enrolled: !!e,
      active,
      until: e?.until ?? null,
      daysLeft: e ? Math.max(0, Math.ceil((Date.parse(e.until) - now) / 86_400_000)) : 0,
      attempts: e?.attempts ?? 0,
      passed: e?.passed ?? null,
      exam: !!e?.exam,
      episodes: s.episodes[c].map((ep, i) => { const url = episodeUrl(c, i, ep); return { n: i + 1, title: ep.title, ...(active && url ? { url } : {}), ready: !!url }; }),
    };
  });
  return {
    phone: t.phone,
    name: t.name,
    google: t.google?.email ?? null,
    profile: t.profile ?? null,
    /** بعد النجاح البيانات بتنقفل (عالشهادة) */
    profileLocked: Object.values(t.enroll).some((e) => e?.passed),
    courses,
    orders: orders.map((o) => ({ id: o.id, offer: o.offer, course: o.course ?? null, name: o.offer === 'retake' ? `إعادة امتحان ${COURSES[o.course ?? 'l1'].short}` : OFFER_NAMES[o.offer], usd: o.usd, syp: o.syp, status: o.status, reason: o.reason ?? null, created: o.created, reviewedAt: o.reviewedAt ?? null, late: o.status === 'pending' && now - Date.parse(o.created) > REVIEW_HOURS * 3_600_000 })),
  };
}

/** الأسعار والحلقات (بدون روابط) للصفحة قبل الدخول */
export function publicConfig(s: AcademySettings) {
  return {
    open: s.open,
    shamCode: s.shamCode,
    rate: s.rate,
    days: TRAIN_DAYS,
    attempts: EXAM_ATTEMPTS,
    reviewHours: REVIEW_HOURS,
    offers: (['l1', 'l2', 'both'] as OfferId[]).map((o) => ({ id: o, name: OFFER_NAMES[o], ...priceOf(s, o) })),
    retake: (Object.keys(COURSES) as CourseId[]).map((c) => ({ course: c, ...priceOf(s, 'retake', c) })),
    courses: (Object.keys(COURSES) as CourseId[]).map((c) => ({ id: c, name: COURSES[c].name, episodes: s.episodes[c].map((e) => e.title) })),
  };
}

/** إعدادات من المدير: كل حقل بيتفحص */
export function cleanSettings(prev: AcademySettings, b: Record<string, unknown>): AcademySettings {
  const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) < 1e7 ? Math.round(Number(v) * 100) / 100 : d);
  const p = (b.prices ?? {}) as Record<string, unknown>;
  const r = (b.retake ?? {}) as Record<string, unknown>;
  const eps = (b.episodes ?? null) as Record<string, unknown> | null;
  const epList = (c: CourseId): Episode[] => {
    const v = eps?.[c];
    if (!Array.isArray(v)) return prev.episodes[c];
    return v.slice(0, 40).map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      const url = String(o.url ?? '').trim().slice(0, 500);
      if (url && !/^https:\/\//.test(url)) throw new Error('رابط الفيديو لازم يبلّش بـ https://');
      return { title: String(o.title ?? '').trim().slice(0, 120) || 'حلقة', ...(url ? { url } : {}) };
    });
  };
  const shamCode = b.shamCode === undefined ? prev.shamCode : String(b.shamCode).trim().slice(0, 200);
  return {
    open: b.open === undefined ? prev.open : b.open === true,
    shamCode,
    rate: b.rate === undefined ? prev.rate : num(b.rate, prev.rate),
    prices: { l1: num(p.l1, prev.prices.l1), l2: num(p.l2, prev.prices.l2), both: num(p.both, prev.prices.both) },
    retake: { l1: num(r.l1, prev.retake.l1), l2: num(r.l2, prev.retake.l2) },
    episodes: { l1: epList('l1'), l2: epList('l2') },
  };
}

/** كلمة سر سهلة تنقرا عالواتساب (للمتدرب اللي بيعملو المدير) */
export function easyPassword(): string {
  const A = 'abcdefghjkmnpqrstuvwxyz23456789';
  const b = crypto.getRandomValues(new Uint8Array(8));
  return [...b].map((x) => A[x % A.length]).join('');
}
