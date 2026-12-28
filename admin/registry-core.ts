import { normalizeRefCode, REF_BONUS_DAYS, REF_FRIEND_DAYS, refCodeOf } from '../src/license/referral';
import { buildPayload, CODE_ALPHABET, SELF_TRIAL_DAYS, SELF_TRIAL_NAME, compareVersions, normalizeShortCode, issueLicense, parseLicense, publicKeyFromPrivate, signFeed, type FeedStatus, type LicenseFeed, type Plan, PLANS, type UpdateInfo } from '../src/license/format';

// سجل العملاء والوكلاء والتراخيص: نفس المنطق للوحة الإدارة على الجهاز (registry.ts) وعلى النت (panel/).
// ما فيه node:fs ولا node:crypto حتى يشتغل بـ Cloudflare Workers كمان.

/** البصمة متل ما بيكتبها البائع: أرقام عربية، مسافات، حرف O بدل صفر، بدون شحطات. */
/** كم مرة الوكيل بيقدر ينقل نفس الرخصة لجهاز جديد بالسنة (المدير بلا حد) */
export const MOVE_LIMIT = 3;
/** نقل الرخصة لجهاز جديد بحساب الدخول (بنفس الزبون، بدون وكيل): كم مرة بكل 30 يوم */
export const ACCOUNT_MOVES = 3;

/** أرقام فريق وزن (بتبيّن بالبرنامج لما تخلص التجربة، جنب أرقام الوكلاء). */
export const SALES_TEAM: { name: string; phone: string; city?: string }[] = [
  { name: 'فريق وزن', phone: '+963 968 037 609', city: 'إدلب' },
];

export function normMachineId(text: string | undefined): string {
  const t = String(text ?? '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toUpperCase()
    .replace(/O/g, '0')
    .replace(/[^0-9A-Z]/g, '');
  return /^[0-9A-F]{16}$/.test(t) ? t.match(/.{4}/g)!.join('-') : String(text ?? '').trim();
}

export interface Customer {
  id: string; // رقم الترخيص
  name: string;
  phone?: string;
  notes?: string;
  machineId: string;
  plan: Plan;
  devices: number;
  offlineDays: number;
  issuedAt: string;
  expiresAt: string | null;
  status: FeedStatus;
  message?: string;
  key: string;
  history: { at: string; action: string }[];
  /** الوكيل اللي باع الرخصة (إن وجد). */
  agentId?: string;
  /** خدمة الاتصال عن بعد (إضافية). */
  cloud?: boolean;
  /** «وزن المبسّط»: رخصة أرخص بتفتح الشاشات السريعة بس. بتنشال (ترقية للكامل) بزر باللوحة أو بكود كامل. */
  lite?: boolean;
  /** اشتراك «عن بعد» (من 22/11/2026): المدة، وتاريخ الانتهاء (null أو بدونه = دائم، متل القدام). */
  cloudPlan?: Plan;
  cloudUntil?: string | null;
  /** «ربط الموقع (API)»: موقع المحل بيقرا المواد والأسعار وبيبعت طلبات للبرنامج. المدة وتاريخ الانتهاء (null = دائم). */
  apiPlan?: Plan;
  apiUntil?: string | null;
  /** معرّف ثابت لربط الموقع (بيضل نفسو إذا انعاد إصدار الرخصة، فمفتاح الموقع ما بيخرب). */
  apiLink?: string;
  /** «وزن سحابي» (النظام الكامل على السيرفر، بدون جهاز رئيسي): معرّف الشركة بالسيرفر، المدة، وتاريخ الانتهاء. */
  svcCompany?: string;
  svcPlan?: Plan;
  svcUntil?: string | null;
  /** رخصة «كمبيوتر + جوال»: إلها مفتاح جوال مجاني (سجل تاني فيه phoneOf). */
  mobile?: boolean;
  /** هالسجل هو مفتاح الجوال لزبون الكمبيوتر هاد (ما بينخصم من رصيد الوكيل). */
  phoneOf?: string;
  /** الرخصة متفعّلة على جوال (التطبيق بيقول هيك وقت التفعيل بالكود، أو المدير بيعلّمها). للمعلومة بس: «عن بعد» مدفوع متل الكل (من 8/12/2026). */
  onPhone?: boolean;
  /** كود التفعيل القصير (16 حرف): البرنامج بيجيب فيه المفتاح الطويل من لوحة الإدارة على النت. */
  code?: string;
  /** آخر محاولة تفعيل بالكود من جهاز بصمته غير المسجّلة (غالباً البصمة انكتبت غلط باللوحة). */
  tried?: { machineId: string; at: string };
  /** مرات النقل لجهاز جديد (تواريخ): الوكيل إلو حد بالسنة */
  moves?: string[];
  /** حساب دخول (اسم مستخدم وكلمة سر) بدل البصمة والكود: الكلمة مخزّنة مهشّرة (PBKDF2) من اللوحة. */
  account?: { username: string; hash: string; salt: string; at: string };
  /** مدة تجريبية (1–7 أيام) ببلاش: ما بتنخصم من رصيد الوكيل، ومرة وحدة لكل جهاز. */
  trial?: boolean;
  /** التجربة فعّلها الزبون من البرنامج لحالو («جرّب 7 أيام»): المفتاح بيطلع باسم «نسخة تجريبية» حتى البرنامج يعرفها، واللوحة بتعرض اسمه الحقيقي. */
  selfTrial?: boolean;
  /** «امسح وفعّل من جديد»: هالرخصة انلغت وحلّت محلها رخصة جديدة (نفس البصمة، كود تاني). */
  replacedBy?: string;
  /** «جيب جارك»: كم زبون اشترك بكود الدعوة تبع هالرخصة. */
  refs?: number;
  /** «حذف نهائي» لرخصة ملغاة: بتختفي من اللوحة، بس بتضل بالقائمة «ملغاة» (إذا انشالت من القائمة مفتاحها بيرجع يمشي). */
  removed?: boolean;
}

export const TRIAL_MAX_DAYS = 7;

/**
 * «كرت» تفعيل بدون بصمة: الوكيل بيبيع الكود والزبون بيفعّل لحالو، وأول جهاز بيكتبه بياخد الترخيص
 * (ورخصة «+ جوال» بتفعّل جهاز تاني كمان). الرصيد بينخصم لحظة إنشاء الكرت.
 */
export interface Card {
  id: string;
  code: string;
  name: string;
  phone?: string;
  plan: Plan;
  mobile?: boolean;
  devices: number;
  agentId?: string;
  createdAt: string;
  /** الزباين يلي انعملوا من هالكرت (الكمبيوتر، وبعدين الجوال). */
  used: string[];
  void?: boolean;
  /** نسخة الجوال لحالها (الكود ما بيفعّل غير على جوال) أو الكمبيوتر بس (ما بيفعّل على جوال) */
  only?: 'mobile' | 'pc';
  /** اشتراك «الاتصال عن بعد» بينفتح مع التفعيل */
  cloud?: Plan;
  /** «وزن المبسّط»: الرخصة اللي بتنعمل منه مبسّطة */
  lite?: boolean;
  /** طلب المتجر (PayPal) اللي انعمل منه */
  order?: string;
  cloudDone?: boolean;
}

/** وكيل: بيشتري باقات رخص بسعر الوكلاء، وكل تفعيل أو تجديد لزبون بينخصم من رصيده. */
export interface Agent {
  id: string;
  name: string;
  phone?: string;
  city?: string;
  notes?: string;
  active: boolean;
  /** نقطة بيع معتمدة (بتاخد من وزن مباشرة، بدون وكيل): لوحتها نفس لوحة الوكيل، وباقاتها بالدولار. */
  point?: boolean;
  /** نقطة بيع تابعة لوكيل: الوكيل بيعطيها أكواد من رصيده (grantToPoint). */
  parentId?: string;
  createdAt: string;
  /** kind: نوع الرخص (القديمة بدونه = سنوي)، currency: عملة المبلغ (القديمة بدونها = دولار). */
  packages: { at: string; count: number; price: number; kind?: AgentKind; mobile?: boolean; /** «جوال بس»: رخص لتطبيق الجوال لحاله. */ phone?: boolean; currency?: 'SYP' | 'USD'; tier?: string; note?: string }[];
  /** كل رخصة انصرفت من رصيده. */
  uses: { at: string; customerId: string; action: 'issue' | 'renew' | 'upgrade' | 'svc'; kind?: AgentKind; mobile?: boolean; phone?: boolean; /** المدة اللي انفعّلت (من 2.0.20). */ plan?: Plan }[];
  /** رصيد «الاتصال عن بعد» لكل مدة: المدير بيعطيه أي عدد (موجب) أو بينقص (سالب). القديم بدون plan = دائم. */
  cloud?: { at: string; count: number; note?: string; plan?: Plan }[];
  /** كل اشتراك «عن بعد» فتحه أو جدده الوكيل من رصيده. القديم بدون plan = دائم. */
  cloudUses?: { at: string; customerId: string; plan?: Plan; /** المدة اللي انفتحت فعلاً إذا انصرفت من رصيد أطول. */ as?: Plan }[];
  /** رصيد «ربط الموقع (API)» لكل مدة (متل «عن بعد»). */
  api?: SvcEntry[];
  apiUses?: SvcUse[];
  /** رصيد «وزن المبسّط» لكل مدة: كل رخصة مبسّطة (تفعيل أو تجديد) بتنصرف منه بدل رصيد الرخص الكاملة. */
  lite?: SvcEntry[];
  liteUses?: SvcUse[];
}
/** إضافة/إنقاص رصيد خدمة بمدة (عن بعد، ربط الموقع، المبسّط). */
export type SvcEntry = { at: string; count: number; note?: string; plan?: Plan };
/** صرف من رصيد خدمة: plan = الرصيد اللي انصرف منه، as = المدة الفعلية إذا أقصر. customerId = الزبون أو الكرت. */
export type SvcUse = { at: string; customerId: string; plan?: Plan; as?: Plan; action?: 'issue' | 'renew' };
/** أرصدة الخدمات عند الوكيل */
export type AgentSvc = 'cloud' | 'api' | 'lite';
export const SVC_NAME: Record<AgentSvc, string> = { cloud: 'الاتصال عن بعد', api: 'ربط الموقع', lite: 'وزن المبسّط' };

/**
 * الوكيل بيبيع سنوي (بيتجدد كل سنة من رصيده) أو دائم، والرخصة الوحدة بتشتغل على جهازين افتراضياً.
 * flex = رصيد «مرن» (خطة الوكيل المميز): كل رخصة منه بتنصرف شهري أو سنوي أو دائم، حسب ما بيختار الوكيل.
 */
export type AgentKind = 'annual' | 'lifetime' | 'flex';
/** المدد اللي بيفعّلها الوكيل (من 2.0.20): رصيد الدائم بيفعّل أي مدة، والسنوي بيفعّل سنة أو أقل (6 أشهر، 3 أشهر، شهر)، والمرن أي مدة. */
export const AGENT_PLANS: Plan[] = ['monthly', 'quarterly', 'semiannual', 'annual', 'lifetime'];
/** الخطط اللي بيقدر الوكيل يفعّلها من الرصيد المرن. */
export const FLEX_PLANS: Plan[] = AGENT_PLANS;
/** مدة الوكيل: أي مدة معروفة متل ما هي، وغير هيك سنوي. */
export const agentPlan = (p: string | undefined): Plan => (AGENT_PLANS.includes(p as Plan) ? (p as Plan) : 'annual');
export const AGENT_PLAN: Plan = 'annual';
export const AGENT_DEFAULT_DEVICES = 2;
export const PACKAGE_SIZE = 10;

/**
 * خطط الوكلاء بالليرة السورية الجديدة (نفس الجدول بصفحة الوكلاء بالموقع).
 * mobile = «كمبيوتر + جوال»: كل رخصة إلها مفتاحين، واحد للكمبيوتر وواحد لتطبيق الجوال.
 */
export const AGENT_TIERS: { id: string; name: string; kind: AgentKind; mobile: boolean; phone?: boolean; count: number; price: number; cloud?: number }[] = [
  { id: 'a10', name: 'انطلاقة', kind: 'annual', mobile: false, count: 10, price: 12_250 },
  { id: 'a25', name: 'فضي', kind: 'annual', mobile: false, count: 25, price: 28_750 },
  { id: 'a50', name: 'ذهبي', kind: 'annual', mobile: false, count: 50, price: 53_500 },
  { id: 'a100', name: 'ماسي', kind: 'annual', mobile: false, count: 100, price: 98_000 },
  { id: 'a10m', name: 'انطلاقة', kind: 'annual', mobile: true, count: 10, price: 16_500 },
  { id: 'a25m', name: 'فضي', kind: 'annual', mobile: true, count: 25, price: 38_750 },
  { id: 'a50m', name: 'ذهبي', kind: 'annual', mobile: true, count: 50, price: 72_000 },
  { id: 'a100m', name: 'ماسي', kind: 'annual', mobile: true, count: 100, price: 132_000 },
  { id: 'l10', name: 'انطلاقة', kind: 'lifetime', mobile: false, count: 10, price: 15_800 },
  { id: 'l25', name: 'فضي', kind: 'lifetime', mobile: false, count: 25, price: 37_250 },
  { id: 'l50', name: 'ذهبي', kind: 'lifetime', mobile: false, count: 50, price: 69_500 },
  { id: 'l100', name: 'ماسي', kind: 'lifetime', mobile: false, count: 100, price: 128_000 },
  { id: 'l10m', name: 'انطلاقة', kind: 'lifetime', mobile: true, count: 10, price: 21_300 },
  { id: 'l25m', name: 'فضي', kind: 'lifetime', mobile: true, count: 25, price: 50_250 },
  { id: 'l50m', name: 'ذهبي', kind: 'lifetime', mobile: true, count: 50, price: 93_750 },
  { id: 'l100m', name: 'ماسي', kind: 'lifetime', mobile: true, count: 100, price: 172_500 },
  // «جوال بس» (طلب صاحب المشروع 7/12/2026): تطبيق الجوال لحاله، أرخص من الكمبيوتر (السنوي ×0.8، الدائم ×0.78)
  { id: 'a10p', name: 'انطلاقة', kind: 'annual', mobile: false, phone: true, count: 10, price: 9_800 },
  { id: 'a25p', name: 'فضي', kind: 'annual', mobile: false, phone: true, count: 25, price: 23_000 },
  { id: 'a50p', name: 'ذهبي', kind: 'annual', mobile: false, phone: true, count: 50, price: 42_800 },
  { id: 'a100p', name: 'ماسي', kind: 'annual', mobile: false, phone: true, count: 100, price: 78_400 },
  { id: 'l10p', name: 'انطلاقة', kind: 'lifetime', mobile: false, phone: true, count: 10, price: 12_350 },
  { id: 'l25p', name: 'فضي', kind: 'lifetime', mobile: false, phone: true, count: 25, price: 29_150 },
  { id: 'l50p', name: 'ذهبي', kind: 'lifetime', mobile: false, phone: true, count: 50, price: 54_400 },
  { id: 'l100p', name: 'ماسي', kind: 'lifetime', mobile: false, phone: true, count: 100, price: 100_200 },
  // الوكيل المميز: 25 رخصة مرنة (شهري/سنوي/دائم) + 25 تفعيل اتصال عن بعد. السعر 249.99$ بالليرة الجديدة
  { id: 'p25', name: 'الوكيل المميز', kind: 'flex', mobile: false, count: 25, price: 36_500, cloud: 25 },
];

/**
 * باقات نقاط البيع المعتمدة (بالدولار): نفس فكرة باقات الوكلاء بس بأسعار النقطة (كمبيوتر/جوال/عن بعد × سنوي/دائم)،
 * وباقة «عرض 1500$» المختلطة (16 كمبيوتر دائم + 10 جوال دائم + 5 عن بعد دائم).
 * كل خطة = قائمة بنود: رخص (kind + phone؟) أو اشتراكات عن بعد (cloud) مع المبلغ المدفوع.
 */
export interface PointTierItem { cloud?: boolean; kind: 'annual' | 'lifetime'; phone?: boolean; count: number; price: number }
export interface PointTier { id: string; name: string; label: string; price: number; items: PointTierItem[] }
export const POINT_UNIT = { pc: { annual: 41.5, lifetime: 63.5 }, mobile: { annual: 33, lifetime: 49.5 }, remote: { annual: 22, lifetime: 43.5 } } as const;
const POINT_SIZES: [string, string, number, number][] = [['p10', 'انطلاقة', 10, 0], ['p25', 'فضّي', 25, 2], ['p50', 'ذهبي', 50, 5], ['p100', 'ماسي', 100, 12]];
const POINT_TYPES: [keyof typeof POINT_UNIT, string][] = [['pc', 'كمبيوتر'], ['mobile', 'جوال'], ['remote', 'عن بعد']];
const round2 = (n: number): number => Math.round(n * 100) / 100;
export const POINT_TIERS: PointTier[] = [
  {
    id: 'pt-offer1500',
    name: 'عرض 1500$',
    label: 'عرض 1500$ المختلط: 16 كمبيوتر دائم + 10 جوال دائم + 5 عن بعد دائم',
    price: 1500,
    items: ((): PointTierItem[] => {
      const a: PointTierItem = { kind: 'lifetime', count: 16, price: round2((1016 / 1728.5) * 1500) };
      const b: PointTierItem = { kind: 'lifetime', phone: true, count: 10, price: round2((495 / 1728.5) * 1500) };
      const c: PointTierItem = { cloud: true, kind: 'lifetime', count: 5, price: round2(1500 - a.price - b.price) };
      return [a, b, c];
    })(),
  },
  ...POINT_TYPES.flatMap(([ty, tn]) =>
    POINT_SIZES.flatMap(([sid, nm, n, bonus]) =>
      (['annual', 'lifetime'] as const).map((kind): PointTier => {
        const unit = POINT_UNIT[ty][kind];
        const price = round2(n * unit);
        const item: PointTierItem = { kind, count: n + bonus, price, ...(ty === 'mobile' ? { phone: true } : {}), ...(ty === 'remote' ? { cloud: true } : {}) };
        return { id: `pt-${ty}-${sid}-${kind === 'annual' ? 'a' : 'l'}`, name: nm, label: `${nm} ${tn} ${kind === 'annual' ? 'سنوي' : 'دائم'}: ${n}${bonus ? ` + ${bonus} ببلاش` : ''} (${price}$)`, price, items: [item] };
      }),
    ),
  ),
];

type Balance = { total: number; used: number; left: number };
export type Bucket = 'annual' | 'lifetime' | 'annualMobile' | 'lifetimeMobile' | 'annualPhone' | 'lifetimePhone' | 'flex';
/** phone = «جوال بس» (بيغلب على mobile). */
export const bucketOf = (kind: AgentKind, mobile?: boolean, phone?: boolean): Bucket => (kind === 'flex' ? 'flex' : phone ? `${kind}Phone` : mobile ? `${kind}Mobile` : kind) as Bucket;
export function agentBalance(a: Agent): Balance & Record<Bucket, Balance> {
  const of = (b: Bucket): Balance => {
    const total = a.packages.filter((p) => bucketOf(p.kind ?? 'annual', p.mobile, p.phone) === b).reduce((s, p) => s + p.count, 0);
    const used = a.uses.filter((u) => bucketOf(u.kind ?? 'annual', u.mobile, u.phone) === b).length;
    return { total, used, left: total - used };
  };
  const all = { annual: of('annual'), lifetime: of('lifetime'), annualMobile: of('annualMobile'), lifetimeMobile: of('lifetimeMobile'), annualPhone: of('annualPhone'), lifetimePhone: of('lifetimePhone'), flex: of('flex') };
  const sum = (k: keyof Balance) => Object.values(all).reduce((s, x) => s + x[k], 0);
  return { total: sum('total'), used: sum('used'), left: sum('left'), ...all };
}
const BUCKET_NAME: Record<Bucket, string> = { annual: 'السنوي', lifetime: 'الدائم', annualMobile: 'السنوي مع الجوال', lifetimeMobile: 'الدائم مع الجوال', annualPhone: 'السنوي جوال بس', lifetimePhone: 'الدائم جوال بس', flex: 'المرن' };
/** مدد اشتراك «الاتصال عن بعد». */
export const CLOUD_PLANS: Plan[] = ['monthly', 'quarterly', 'semiannual', 'annual', 'lifetime'];
/** رصيد «الاتصال عن بعد» عند الوكيل: المجموع، ولكل مدة لحالها. */
export function agentCloud(a: Agent): Balance & { plans: Record<Plan, Balance> } {
  return svcBalance(a.cloud, a.cloudUses);
}
/** رصيد خدمة بمدة: المجموع، ولكل مدة لحالها (القديم بدون مدة = دائم). */
function svcBalance(entries: SvcEntry[] | undefined, uses: SvcUse[] | undefined): Balance & { plans: Record<Plan, Balance> } {
  const of = (plan: Plan): Balance => {
    const total = (entries ?? []).filter((x) => (x.plan ?? 'lifetime') === plan).reduce((s, x) => s + x.count, 0);
    const used = (uses ?? []).filter((x) => (x.plan ?? 'lifetime') === plan).length;
    return { total, used, left: total - used };
  };
  const plans = Object.fromEntries(CLOUD_PLANS.map((p) => [p, of(p)])) as Record<Plan, Balance>;
  const sum = (k: keyof Balance) => CLOUD_PLANS.reduce((s, p) => s + plans[p][k], 0);
  return { total: sum('total'), used: sum('used'), left: sum('left'), plans };
}
export const agentApi = (a: Agent) => svcBalance(a.api, a.apiUses);
export const agentLite = (a: Agent) => svcBalance(a.lite, a.liteUses);
export const agentSvc = (a: Agent, svc: AgentSvc) => (svc === 'cloud' ? agentCloud(a) : svc === 'api' ? agentApi(a) : agentLite(a));
/** الرصيد الأطول بيغطي الأقصر: من أي مدة بينصرف (أو غلط واضح). */
function svcPick(a: Agent, svc: AgentSvc, plan: Plan): Plan {
  if (!CLOUD_PLANS.includes(plan)) throw new Error('مدة الاشتراك غير معروفة');
  const bal = agentSvc(a, svc).plans;
  const from = CLOUD_PLANS.slice(CLOUD_PLANS.indexOf(plan)).find((p) => bal[p].left > 0);
  if (!from) throw new Error(`رصيد «${SVC_NAME[svc]}» (${PLANS[plan].nameAr} أو أطول) خلص عند ${a.name}. تواصل مع وزن لتزيده.`);
  return from;
}
/** «وزن سحابي» شغّال (مو منتهي)؟ بالانتهاء الشركة بتصير للقراءة بس. */
export function svcActive(c: Customer, now = Date.now()): boolean {
  return !!c.svcCompany && (c.svcUntil == null || new Date(c.svcUntil).getTime() > now);
}
/** «عن بعد» شغّال هلق لهالزبون؟ (مفعّل وما خلصت مدته) */
/** «ربط الموقع (API)» شغّال لهالزبون. */
export function apiActive(c: Customer, now = Date.now()): boolean {
  return !!c.apiPlan && (c.apiUntil == null || new Date(c.apiUntil).getTime() > now) && c.status === 'active';
}

export function cloudActive(c: Customer, now = Date.now()): boolean {
  return !!c.cloud && (c.cloudUntil == null || new Date(c.cloudUntil).getTime() > now);
}
/**
 * من أي رصيد بتنصرف رخصة الوكيل (من 2.0.20): الرصيد الأعلى بيغطي الأقل.
 * - دائم: من رصيد الدائم بس (أو المرن).
 * - سنوي أو أقل (6 أشهر، 3 أشهر، شهري): من السنوي أول، وإذا خلص من الدائم، وإذا خلص من المرن.
 * الجوال (كمبيوتر + جوال) من رصيد «مع الجوال» بنفس الترتيب (المرن للكمبيوتر بس).
 * preferFlex: الوكيل اختار يصرف من المرن. بيرجّع اللي لازم ينكتب بـ uses، أو بيرمي غلط واضح.
 */
/** phoneOnly: «جوال بس» بينصرف من رصيد «جوال بس» أول، وإذا خلص من الرصيد العادي، وبعدين من رصيد «+ جوال». */
function agentCharge(agent: Agent, plan: Plan, mobile: boolean | undefined, preferFlex?: boolean, phoneOnly?: boolean): { kind: AgentKind; mobile?: boolean; phone?: boolean } {
  if (!AGENT_PLANS.includes(plan)) throw new Error('مدة الاشتراك غير معروفة');
  const bal = agentBalance(agent);
  const flexOk = bal.flex.left > 0 && !mobile;
  if (preferFlex && flexOk) return { kind: 'flex' };
  const kinds: ('annual' | 'lifetime')[] = plan === 'lifetime' ? ['lifetime'] : ['annual', 'lifetime'];
  if (phoneOnly && !mobile && !preferFlex) for (const k of kinds) if (bal[bucketOf(k, false, true)].left > 0) return { kind: k, phone: true };
  for (const k of kinds) if (bal[bucketOf(k, mobile)].left > 0) return { kind: k, ...(mobile ? { mobile: true } : {}) };
  if (flexOk) return { kind: 'flex' };
  if (phoneOnly && !mobile) for (const k of kinds) if (bal[bucketOf(k, true)].left > 0) return { kind: k, mobile: true };
  const names = kinds.map((k) => BUCKET_NAME[bucketOf(k, mobile, phoneOnly && !mobile)]).join(' ولا ');
  throw new Error(`رصيد الوكيل ${agent.name} خلص (${PLANS[plan].nameAr} بينصرف من ${names}${mobile ? '' : ' أو المرن'}). ضيفله باقة جديدة أولاً.`);
}

/** سجل النشاط: مين عمل شو (صاحب البرنامج بيشوف كل شي بيعملو الوكلاء). */
/** «جيب جارك»: جهاز جديد كتب كود دعوة زبون قديم (وقت التجربة أو التفعيل بالكود). */
export interface Referral {
  /** صاحب الكود (رقم رخصته). */
  ref: string;
  machineIds: string[];
  at: string;
  /** الزبون الجديد يلي اشترك فعلاً (وقتها صاحب الكود أخد مكافأته). */
  by?: string;
  doneAt?: string;
}

export interface LogEntry {
  at: string;
  by: string;
  action: string;
  customerId?: string;
  agentId?: string;
}

export { normalizeShortCode };

export interface RegistryFile {
  customers: Customer[];
  agents?: Agent[];
  update?: UpdateInfo;
  /** سعر الصرف المنشور للبرامج: كم ليرة سورية جديدة بتساوي وحدة من كل عملة. */
  rates?: { date: string; values: Record<string, number> };
  lastPublished?: string;
  log?: LogEntry[];
  cards?: Card[];
  referrals?: Referral[];
}

const LOG_MAX = 5000;

const DAY = 86_400_000;

export class RegistryCore {
  /** مين عم يعمل العمليات هلق (للسجل): «المدير» أو اسم الوكيل. */
  actor = 'المدير';

  constructor(
    protected data: RegistryFile,
    protected readonly privateKey: string,
    private readonly persist: (data: RegistryFile) => void = () => undefined,
  ) {}

  protected save(): void {
    this.persist(this.data);
  }

  /** بيسجّل العملية بسجل النشاط (آخر LOG_MAX عملية). */
  protected note(action: string, ids: { customerId?: string; agentId?: string } = {}): void {
    const log = (this.data.log ??= []);
    log.push({ at: new Date().toISOString(), by: this.actor, action, ...ids });
    if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX);
  }

  /** عملية من برّا السجل (حسابات الدخول مثلاً) بتنسجل وبتنحفظ. */
  record(action: string, ids: { customerId?: string; agentId?: string } = {}): void {
    this.note(action, ids);
    this.save();
  }

  get cards(): Card[] {
    return (this.data.cards ??= []);
  }

  /** كود قصير جديد ما حدا عندو ياه (80 بت عشوائي). */
  private newCode(): string {
    for (;;) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const code = [...bytes].map((b) => CODE_ALPHABET[b % 32]).join('').match(/.{4}/g)!.join('-');
      if (!this.data.customers.some((c) => c.code === code) && !this.cards.some((c) => c.code === code)) return code;
    }
  }

  /** بيعطي كود قصير لكل زبون ما عندو (الزباين القدام). بيرجع كم واحد انعطى. */
  ensureCodes(): number {
    let n = 0;
    for (const c of this.data.customers) {
      if (!c.code) {
        c.code = this.newCode();
        n++;
      }
    }
    if (n) this.save();
    return n;
  }

  get log(): LogEntry[] {
    return this.data.log ?? [];
  }

  get raw(): RegistryFile {
    return this.data;
  }

  get customers(): Customer[] {
    return this.data.customers;
  }

  get agents(): Agent[] {
    return (this.data.agents ??= []);
  }

  get appUpdate(): UpdateInfo | undefined {
    return this.data.update;
  }

  get rates(): RegistryFile['rates'] {
    return this.data.rates;
  }

  /** سعر الصرف لكل البرامج (بيوصل مع النشر الجاي). null بيوقف النشر (البرامج بتضل عآخر سعر وصلها). */
  setRates(values: Record<string, number | string> | null): RegistryFile['rates'] {
    if (!values) {
      delete this.data.rates;
      this.record('إيقاف نشر سعر الصرف');
      this.save();
      return undefined;
    }
    const clean: Record<string, number> = {};
    for (const [k, raw] of Object.entries(values)) {
      const code = k.trim().toUpperCase();
      const text = String(raw ?? '').trim().replace(/,/g, '');
      if (!text) continue;
      const v = Number(text);
      if (!/^[A-Z][A-Z0-9]{1,7}$/.test(code) || code === 'SYP') throw new Error(`رمز عملة غير صالح: ${k}`);
      if (!(v > 0) || !Number.isFinite(v)) throw new Error(`سعر ${code} لازم يكون رقم أكبر من صفر`);
      clean[code] = v;
    }
    if (!Object.keys(clean).length) throw new Error('حط سعر عملة وحدة عالأقل');
    this.data.rates = { date: new Date().toISOString(), values: clean };
    this.note(`سعر الصرف: ${Object.entries(clean).map(([c, v]) => `${c} = ${v}`).join('، ')}`, {});
    this.save();
    return this.data.rates;
  }

  get lastPublished(): string | undefined {
    return this.data.lastPublished;
  }

  find(id: string): Customer {
    const c = this.data.customers.find((x) => x.id === id);
    if (!c) throw new Error('العميل غير موجود');
    return c;
  }

  private sign(c: Customer): string {
    return issueLicense(
      {
        id: c.id,
        customer: c.trial && c.selfTrial ? SELF_TRIAL_NAME : c.name,
        machineId: c.machineId,
        plan: c.plan,
        devices: c.devices,
        offlineDays: c.offlineDays,
        issuedAt: new Date(),
        expiresAt: c.expiresAt ? new Date(c.expiresAt) : null,
      },
      this.privateKey,
    );
  }

  add(input: { name: string; phone?: string; notes?: string; machineId: string; plan: Plan; devices?: number; offlineDays?: number; agentId?: string; force?: boolean; mobile?: boolean; flex?: boolean; /** نسخة جوال لحالها: بتنصرف من الرصيد العادي وإلا «+ جوال»، وبتتعلّم onPhone */ onPhone?: boolean; /** «وزن المبسّط» (الوكيل: من رصيد المبسّط) */ lite?: boolean }, opts: { prepaid?: boolean; free?: boolean } = {}): Customer {
    if (!input.name?.trim()) throw new Error('اسم العميل مطلوب');
    input = { ...input, machineId: normMachineId(input.machineId) };
    // التجربة بتنتهي لما يشتري: منلغي رخصة التجربة على نفس الجهاز ومنكمّل التفعيل عادي
    const machine = input.machineId?.trim().toUpperCase();
    for (const t of this.data.customers.filter((x) => x.trial && x.machineId === machine && x.status !== 'revoked')) {
      t.status = 'revoked';
      t.history.push({ at: new Date().toISOString(), action: 'انتهت التجربة: صار عنده اشتراك' });
    }
    // نفس البصمة عند زبون تاني: غالباً ويندوز منسوخ من نفس الملف، أو نفس الزبون عم يتسجّل مرتين
    const same = this.data.customers.find((x) => x.machineId.toUpperCase() === input.machineId?.trim().toUpperCase() && x.status !== 'revoked');
    if (same && !input.force && !input.agentId) throw Object.assign(new Error(`هالبصمة مسجّلة أصلاً للزبون «${same.name}». إذا جهاز تاني فعلاً، خلّيه يحدّث وزن لآخر نسخة ويبعتلك البصمة الجديدة.`), { duplicate: same.name });
    const agent = input.agentId ? this.agent(input.agentId) : null;
    let charged: { kind: AgentKind; mobile?: boolean; phone?: boolean } | null = null;
    if (agent) {
      // كرت انباع قبل ما ينوقف الوكيل بيضل شغّال للزبون
      if (!agent.active && !opts.prepaid) throw new Error('هذا الوكيل موقوف');
      // الوكيل بيفعّل أي مدة: الدائم من رصيد الدائم، وسنة أو أقل من السنوي (أو الدائم/المرن إذا خلص)
      const plan: Plan = agentPlan(input.plan);
      // كرت مدفوع سلف: الرصيد انخصم لما انعمل الكرت. free: المدير بيسجّل الزبون للوكيل بدون خصم من رصيده
      if (input.lite && (input.mobile || input.onPhone)) throw new Error('وزن المبسّط بيتفعّل على كمبيوتر (بلا جوال)');
      if (!opts.prepaid && !opts.free) {
        if (input.lite) svcPick(agent, 'lite', plan);
        else charged = agentCharge(agent, plan, input.mobile, input.flex, input.onPhone && !input.mobile);
      }
      input = { ...input, plan, devices: input.devices ?? AGENT_DEFAULT_DEVICES };
    }
    if (!/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/i.test(input.machineId?.trim() ?? '')) throw new Error('بصمة الجهاز غير صحيحة (مثال: 1A2B-3C4D-5E6F-7A8B)');
    if (!(input.plan in PLANS)) throw new Error('نوع الاشتراك غير معروف');
    const payload = buildPayload({
      customer: input.name.trim(),
      machineId: input.machineId,
      plan: input.plan,
      devices: input.devices ?? 1,
      offlineDays: input.offlineDays ?? 7,
    });
    const c: Customer = {
      id: payload.id,
      name: payload.customer,
      ...(input.phone ? { phone: input.phone } : {}),
      ...(input.notes ? { notes: input.notes } : {}),
      machineId: payload.machineId,
      plan: payload.plan,
      devices: payload.devices,
      offlineDays: payload.offlineDays,
      issuedAt: payload.issuedAt,
      expiresAt: payload.expiresAt,
      status: 'active',
      key: '',
      history: [{ at: payload.issuedAt, action: `إصدار ${PLANS[payload.plan].nameAr}` + (agent ? ` عن طريق الوكيل ${agent.name}${opts.free ? ' (بدون خصم من رصيده)' : ''}` : '') }],
      ...(agent ? { agentId: agent.id } : {}),
      ...(input.mobile ? { mobile: true } : {}),
      ...(input.onPhone && !input.mobile ? { onPhone: true } : {}),
      code: this.newCode(),
    };
    if (!input.force && this.data.customers.some((x) => x.machineId === c.machineId && x.status !== 'revoked')) {
      throw new Error('هالجهاز إله ترخيص من قبل. استعمل التمديد بدل إصدار ترخيص جديد.');
    }
    if (input.lite) c.lite = true;
    c.key = this.sign(c);
    this.data.customers.push(c);
    if (agent && charged) agent.uses.push({ at: c.issuedAt, customerId: c.id, action: 'issue', ...charged, plan: input.plan });
    if (agent && input.lite && !opts.prepaid && !opts.free) this.liteCharge(agent, input.plan, c.id, 'issue');
    this.rewardReferral(c);
    this.note(`تفعيل ${c.name} (${PLANS[c.plan].nameAr}${c.mobile ? ' + جوال' : ''})${agent && opts.free ? ` للوكيل ${agent.name} بدون خصم من رصيده` : ''}`, { customerId: c.id, ...(agent ? { agentId: agent.id } : {}) });
    this.save();
    return c;
  }

  /**
   * مدة تجريبية من 1 لـ 7 أيام: ببلاش، ما بتنخصم من رصيد الوكيل، ومرة وحدة بس لكل جهاز.
   * لما الزبون يشتري، التفعيل العادي على نفس البصمة بيلغي التجربة لحالو.
   */
  trial(input: { name: string; phone?: string; machineId: string; days: number; agentId?: string; notes?: string; self?: boolean }): Customer {
    if (!input.name?.trim()) throw new Error('اسم الزبون مطلوب');
    input = { ...input, machineId: normMachineId(input.machineId) };
    const days = Number(input.days);
    if (!Number.isInteger(days) || days < 1 || days > TRIAL_MAX_DAYS) throw new Error(`المدة التجريبية من يوم لـ ${TRIAL_MAX_DAYS} أيام`);
    if (!/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/i.test(input.machineId?.trim() ?? '')) throw new Error('بصمة الجهاز غير صحيحة (مثال: 1A2B-3C4D-5E6F-7A8B)');
    const machine = input.machineId.trim().toUpperCase();
    const agent = input.agentId ? this.agent(input.agentId) : null;
    if (agent && !agent.active) throw new Error('هذا الوكيل موقوف');
    if (this.data.customers.some((x) => x.trial && x.machineId === machine)) throw new Error('هالجهاز أخد تجربة من قبل. التجربة مرة وحدة لكل جهاز.');
    const has = this.data.customers.find((x) => x.machineId === machine && x.status !== 'revoked');
    if (has) throw new Error(`هالجهاز إله ترخيص من قبل (${has.name})، ما بيحتاج تجربة.`);
    const issued = new Date();
    const c: Customer = {
      id: crypto.randomUUID(),
      name: input.name.trim(),
      ...(input.phone ? { phone: input.phone } : {}),
      ...(input.notes ? { notes: input.notes } : {}),
      machineId: machine,
      plan: 'monthly',
      devices: 1,
      offlineDays: Math.min(days, 7),
      issuedAt: issued.toISOString(),
      expiresAt: new Date(issued.getTime() + days * DAY).toISOString(),
      status: 'active',
      key: '',
      history: [{ at: issued.toISOString(), action: `تجربة ${days} ${days === 1 ? 'يوم' : days === 2 ? 'يومين' : 'أيام'}` + (agent ? ` عن طريق الوكيل ${agent.name}` : '') }],
      ...(agent ? { agentId: agent.id } : {}),
      trial: true,
      ...(input.self ? { selfTrial: true } : {}),
      code: this.newCode(),
    };
    c.key = this.sign(c);
    this.data.customers.push(c);
    this.note(`تجربة ${days} أيام لـ ${c.name}`, { customerId: c.id, ...(agent ? { agentId: agent.id } : {}) });
    this.save();
    return c;
  }

  /** مفتاح تطبيق الجوال لزبون رخصته «كمبيوتر + جوال»: نفس الاشتراك والانتهاء، وما بينخصم شي من الرصيد. */
  addPhone(id: string, machineId: string): Customer {
    machineId = normMachineId(machineId);
    const pc = this.find(id);
    if (!pc.mobile) throw new Error('رخصة هالزبون للكمبيوتر بس، ما فيها جوال');
    if (this.data.customers.some((x) => x.phoneOf === pc.id && x.status !== 'revoked')) throw new Error('هالزبون إلو مفتاح جوال من قبل');
    if (!/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/i.test(machineId?.trim() ?? '')) throw new Error('بصمة الجوال غير صحيحة (مثال: 1A2B-3C4D-5E6F-7A8B)');
    if (this.data.customers.some((x) => x.machineId.toUpperCase() === machineId.trim().toUpperCase() && x.status !== 'revoked')) throw new Error('هالجوال إلو ترخيص من قبل');
    const now = new Date().toISOString();
    const c: Customer = {
      id: crypto.randomUUID(),
      name: `${pc.name} — جوال`,
      ...(pc.phone ? { phone: pc.phone } : {}),
      machineId: machineId.trim().toUpperCase(),
      plan: pc.plan,
      devices: pc.devices,
      offlineDays: pc.offlineDays,
      issuedAt: now,
      expiresAt: pc.expiresAt,
      status: 'active',
      key: '',
      history: [{ at: now, action: `مفتاح الجوال لرخصة ${pc.name}` }],
      ...(pc.agentId ? { agentId: pc.agentId } : {}),
      phoneOf: pc.id,
      code: this.newCode(),
    };
    c.key = this.sign(c);
    this.data.customers.push(c);
    this.note(`مفتاح جوال لـ ${pc.name}`, { customerId: c.id, ...(pc.agentId ? { agentId: pc.agentId } : {}) });
    this.save();
    return c;
  }

  /** تمديد الاشتراك (يصل للعميل عبر القائمة، أو بمفتاح جديد إن لم يكن لديه إنترنت). */
  /**
   * تمديد أو تحويل الاشتراك. زبائن الوكلاء: سنة (من الرصيد السنوي) أو تحويل لدائم (من الرصيد الدائم).
   * free: المدير بيمدد بدون ما ينخصم شي من رصيد الوكيل.
   */
  extend(id: string, plan: Plan, opts: { prepaid?: boolean; free?: boolean; flex?: boolean } = {}): Customer {
    const c = this.find(id);
    // كرت مدفوع سلف: الرصيد انخصم لما انعمل الكرت، والمدة من الكرت
    const agent = c.agentId && !opts.prepaid ? this.agents.find((a) => a.id === c.agentId) : undefined;
    if (opts.prepaid && c.phoneOf) throw new Error('مفتاح الجوال بيتجدد مع رخصة الكمبيوتر تبعه');
    const charge = agent && !opts.free ? agent : undefined;
    let charged: { kind: AgentKind; mobile?: boolean; phone?: boolean } | null = null;
    if (agent) {
      if (c.phoneOf) throw new Error('مفتاح الجوال بيتجدد مع رخصة الكمبيوتر تبعه');
      if (c.plan === 'lifetime') throw new Error('هالزبون اشتراكه دائم، ما بيحتاج تجديد');
      if (charge) {
        plan = agentPlan(plan);
        if (c.lite) svcPick(charge, 'lite', plan);
        else charged = agentCharge(charge, plan, c.mobile, opts.flex, !!c.onPhone && !c.mobile);
      }
    }
    const days = PLANS[plan].days;
    if (days === null) {
      c.expiresAt = null;
    } else {
      const from = Math.max(Date.now(), c.expiresAt ? new Date(c.expiresAt).getTime() : Date.now());
      c.expiresAt = new Date(from + days * DAY).toISOString();
    }
    c.plan = plan;
    // التجربة كانت بيوم واحد بدون نت؛ الاشتراك المدفوع بياخد الأيام العادية
    if (c.offlineDays < 7) c.offlineDays = 7;
    const wasTrial = !!c.trial;
    delete c.trial;
    // تجربة من البرنامج صارت اشتراك: ما يضل اسمها «نسخة تجريبية» باللوحة (المدير بيقدر يعدّلو لاسم الزبون)
    if (c.name === SELF_TRIAL_NAME) c.name = 'زبون (كان تجربة)';
    c.status = 'active';
    delete c.message;
    c.key = this.sign(c);
    c.history.push({ at: new Date().toISOString(), action: `تمديد ${PLANS[plan].nameAr} حتى ${c.expiresAt?.slice(0, 10) ?? 'دائم'}` });
    if (wasTrial) this.rewardReferral(c);
    if (charge && charged) charge.uses.push({ at: new Date().toISOString(), customerId: c.id, action: plan === 'lifetime' ? 'upgrade' : 'renew', ...charged, plan });
    if (charge && c.lite) this.liteCharge(charge, plan, c.id, 'renew');
    // مفتاح الجوال بيمشي مع رخصة الكمبيوتر
    for (const ph of this.data.customers.filter((x) => x.phoneOf === c.id && x.status !== 'revoked')) {
      ph.plan = c.plan;
      ph.expiresAt = c.expiresAt;
      ph.status = 'active';
      delete ph.message;
      ph.key = this.sign(ph);
      ph.history.push({ at: new Date().toISOString(), action: `تمديد مع رخصة الكمبيوتر حتى ${c.expiresAt?.slice(0, 10) ?? 'دائم'}` });
    }
    this.note(`${plan === 'lifetime' ? 'تحويل لدائم' : 'تمديد'}: ${c.name} ${PLANS[plan].nameAr} حتى ${c.expiresAt?.slice(0, 10) ?? 'دائم'}${agent && !charge ? ' (بدون خصم من الوكيل)' : ''}`, { customerId: c.id, ...(agent ? { agentId: agent.id } : {}) });
    this.save();
    return c;
  }

  /**
   * «امسح وفعّل من جديد»: الرخصة القديمة بتنلغى (مفتاحها وكودها ما عاد يمشوا)، وبتنعمل رخصة جديدة لنفس البصمة
   * بنفس الاشتراك وتاريخ الانتهاء والخدمات، بكود تفعيل جديد. ما بتنخصم من رصيد حدا. مفتاح الجوال التابع
   * بينلغى كمان، والكود الجديد بيفعّل الجوال من جديد (إذا الرخصة «+ جوال»).
   */
  reissue(id: string, machineId?: string): Customer {
    if (machineId) machineId = normMachineId(machineId);
    const old = this.find(id);
    if (old.phoneOf) throw new Error('هاد مفتاح جوال. اعمل «امسح وفعّل من جديد» على رخصة الكمبيوتر تبعه');
    if (old.replacedBy) throw new Error('هالرخصة انعمل بدالها رخصة جديدة من قبل');
    const machine = (machineId?.trim() || old.machineId).toUpperCase();
    if (!/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/.test(machine)) throw new Error('بصمة الجهاز غير صحيحة (مثال: 1A2B-3C4D-5E6F-7A8B)');
    const other = this.data.customers.find((x) => x.id !== old.id && x.phoneOf !== old.id && x.machineId.toUpperCase() === machine && x.status !== 'revoked');
    if (other) throw new Error(`هالبصمة مسجّلة للزبون «${other.name}»`);
    const now = new Date().toISOString();
    const c: Customer = {
      id: crypto.randomUUID(),
      name: old.name,
      ...(old.phone ? { phone: old.phone } : {}),
      ...(old.notes ? { notes: old.notes } : {}),
      machineId: machine,
      plan: old.plan,
      devices: old.devices,
      offlineDays: old.offlineDays,
      issuedAt: now,
      expiresAt: old.expiresAt,
      status: old.status === 'suspended' ? 'suspended' : 'active',
      ...(old.message && old.status === 'suspended' ? { message: old.message } : {}),
      key: '',
      history: [{ at: now, action: `تفعيل من جديد بكود جديد (بدل الرخصة ${old.id.slice(0, 8)})` }],
      ...(old.agentId ? { agentId: old.agentId } : {}),
      ...(old.cloud ? { cloud: true } : {}),
      ...(old.cloudPlan ? { cloudPlan: old.cloudPlan } : {}),
      ...(old.cloudUntil !== undefined ? { cloudUntil: old.cloudUntil } : {}),
      ...(old.apiPlan ? { apiPlan: old.apiPlan } : {}),
      ...(old.apiUntil !== undefined ? { apiUntil: old.apiUntil } : {}),
      ...(old.apiLink ? { apiLink: old.apiLink } : {}),
      ...(old.mobile ? { mobile: true } : {}),
      ...(old.trial ? { trial: true } : {}),
      code: this.newCode(),
    };
    c.key = this.sign(c);
    for (const x of [old, ...this.data.customers.filter((p) => p.phoneOf === old.id && p.status !== 'revoked')]) {
      x.status = 'revoked';
      delete x.message;
      x.history.push({ at: now, action: 'انمسح وانعمل بداله ترخيص جديد بكود جديد' });
    }
    old.replacedBy = c.id;
    this.data.customers.push(c);
    this.note(`امسح وفعّل من جديد: ${c.name} (كود جديد)`, { customerId: c.id, ...(c.agentId ? { agentId: c.agentId } : {}) });
    this.save();
    return c;
  }

  /** حذف رخصة ملغاة من اللوحة (ومفاتيح جوالها). بتضل بقائمة الحالة «ملغاة» حتى ما يرجع يمشي مفتاحها. */
  removeCustomer(id: string): Customer {
    const c = this.find(id);
    if (c.status !== 'revoked') throw new Error('بس الرخصة الملغاة بتنحذف. ألغيها أول.');
    for (const x of [c, ...this.data.customers.filter((p) => p.phoneOf === c.id)]) {
      if (x.status !== 'revoked') {
        x.status = 'revoked';
        delete x.message;
      }
      x.removed = true;
    }
    this.note(`حذف ${c.name} نهائياً (رخصة ملغاة)`, { customerId: c.id, ...(c.agentId ? { agentId: c.agentId } : {}) });
    this.save();
    return c;
  }

  /**
   * حذف وكيل نهائياً: بينشال من قائمة الوكلاء، وأكواده (الكروت) اللي ما انستعملت بتنلغى.
   * زباينه: revokeCustomers = تراخيصهم بتنلغى (البرنامج بيوقف عندهم)، وإلا بيصيروا زباين مباشرين عند المدير وبيضلوا شغالين.
   */
  deleteAgent(id: string, opts: { revokeCustomers?: boolean } = {}): { cards: number; customers: number; revoked: number } {
    const a = this.agent(id);
    for (const x of this.agents) if (x.parentId === a.id) delete x.parentId;
    const now = new Date().toISOString();
    let cards = 0;
    for (const card of this.cards.filter((c) => c.agentId === a.id)) {
      if (!card.used.length && !card.void) {
        card.void = true;
        cards++;
      }
      delete card.agentId;
    }
    let customers = 0;
    let revoked = 0;
    for (const c of this.data.customers.filter((x) => x.agentId === a.id)) {
      delete c.agentId;
      if (!c.phoneOf) customers++;
      if (opts.revokeCustomers && c.status !== 'revoked') {
        c.status = 'revoked';
        delete c.message;
        if (!c.phoneOf) revoked++;
        c.history.push({ at: now, action: `انلغى مع حذف الوكيل ${a.name}` });
      } else {
        c.history.push({ at: now, action: `صار زبون مباشر (انحذف الوكيل ${a.name})` });
      }
    }
    this.data.agents = this.agents.filter((x) => x.id !== a.id);
    this.note(`حذف الوكيل ${a.name} نهائياً: ${cards} كود انلغى، ${customers} زبون ${opts.revokeCustomers ? `(انلغى منهم ${revoked})` : 'صاروا مباشرين'}`);
    this.save();
    return { cards, customers, revoked };
  }

  /**
   * نقل رخصة لوكيل (أو رجّعها زبون مباشر بـ agentId فاضي): الوكيل بيصير يتحكم فيها من لوحته (تجديد، عن بعد...).
   * المفتاح والكود ما بيتغيّروا، والزبون ما بيحس بشي. charge: بتنخصم رخصة من رصيد الوكيل متل كأنه هو فعّلها.
   * مفاتيح الجوال التابعة بتنتقل معها.
   */
  transfer(id: string, agentId: string | null, opts: { charge?: boolean } = {}): Customer {
    const c = this.find(id);
    if (c.phoneOf) throw new Error('هاد مفتاح جوال. انقل رخصة الكمبيوتر تبعه وبينتقل معها');
    const agent = agentId ? this.agent(agentId) : null;
    if ((c.agentId ?? null) === (agent?.id ?? null)) throw new Error(agent ? `الزبون أصلاً تابع لـ ${agent.name}` : 'الزبون أصلاً مباشر');
    if (agent && !agent.active) throw new Error('هذا الوكيل موقوف');
    const from = c.agentId ? this.agents.find((a) => a.id === c.agentId) : undefined;
    let charged: { kind: AgentKind; mobile?: boolean; phone?: boolean } | null = null;
    if (agent && opts.charge) {
      if (c.trial) throw new Error('ما فيك تخصم على نسخة تجربة');
      charged = agentCharge(agent, agentPlan(c.plan), c.mobile, false, !!c.onPhone && !c.mobile);
    }
    const now = new Date().toISOString();
    const action = agent ? `انتقل للوكيل ${agent.name}${opts.charge ? '' : ' (بدون خصم من رصيده)'}${from ? ` من الوكيل ${from.name}` : ''}` : `صار زبون مباشر${from ? ` (كان عند الوكيل ${from.name})` : ''}`;
    for (const x of [c, ...this.data.customers.filter((p) => p.phoneOf === c.id)]) {
      if (agent) x.agentId = agent.id;
      else delete x.agentId;
      x.history.push({ at: now, action });
    }
    if (agent && charged) agent.uses.push({ at: now, customerId: c.id, action: 'issue', ...charged, plan: c.plan });
    this.note(`نقل ${c.name}: ${action}`, { customerId: c.id, ...(agent ? { agentId: agent.id } : from ? { agentId: from.id } : {}) });
    this.save();
    return c;
  }

  setStatus(id: string, status: FeedStatus, message?: string): Customer {
    const c = this.find(id);
    c.status = status;
    if (message) c.message = message;
    else delete c.message;
    const names: Record<FeedStatus, string> = { active: 'تفعيل', suspended: 'إيقاف مؤقت', revoked: 'إلغاء نهائي' };
    c.history.push({ at: new Date().toISOString(), action: names[status] + (message ? `: ${message}` : '') });
    this.note(`${names[status]} ${c.name}${message ? `: ${message}` : ''}`, { customerId: c.id });
    this.save();
    return c;
  }

  /**
   * استيراد مفاتيح صادرة من مكان تاني (مثلاً Claude وانت مش عاللابتوب) حتى تنحفظ هون وتطلع بكل نشر.
   * النص: JSON ‏{ customers: [{ key, phone?, notes?, agent?, cloud? }] } أو مفاتيح، كل مفتاح بسطر.
   * المفتاح لازم يكون موقّع بمفتاحك. اللي موجود من قبل (نفس الرقم) بيتجاهل.
   */
  importKeys(text: string): { added: string[]; skipped: string[] } {
    const pub = publicKeyFromPrivate(this.privateKey);
    let items: { key: string; phone?: string; notes?: string; agent?: string; cloud?: boolean }[];
    try {
      const j = JSON.parse(text) as { customers?: typeof items } | typeof items;
      items = Array.isArray(j) ? j : (j.customers ?? []);
    } catch {
      items = text.split(/\s+/).filter((x) => x.startsWith('MZN')).map((key) => ({ key }));
    }
    if (!items.length) throw new Error('ما لقيت مفاتيح بالنص');
    const added: string[] = [], skipped: string[] = [];
    for (const it of items) {
      const p = parseLicense(String(it.key ?? '').trim(), pub);
      if (!p) throw new Error('مفتاح غير صالح أو مش موقّع بمفتاحك: ' + String(it.key ?? '').slice(0, 24) + '…');
      if (this.data.customers.some((c) => c.id === p.id)) {
        skipped.push(p.customer);
        continue;
      }
      const agent = it.agent ? this.agents.find((a) => a.name === it.agent) : undefined;
      if (it.agent && !agent) throw new Error(`الوكيل ${it.agent} مش موجود`);
      const c: Customer = {
        id: p.id,
        name: p.customer,
        ...(it.phone ? { phone: it.phone } : {}),
        ...(it.notes ? { notes: it.notes } : {}),
        machineId: p.machineId,
        plan: p.plan,
        devices: p.devices,
        offlineDays: p.offlineDays,
        issuedAt: p.issuedAt,
        expiresAt: p.expiresAt,
        status: 'active',
        key: String(it.key).trim(),
        history: [{ at: new Date().toISOString(), action: `استيراد ${PLANS[p.plan].nameAr}` + (agent ? ` عن طريق الوكيل ${agent.name}` : '') }],
        ...(agent ? { agentId: agent.id } : {}),
        ...(it.cloud ? { cloud: true } : {}),
      };
      this.data.customers.push(c);
      if (agent) agent.uses.push({ at: p.issuedAt, customerId: c.id, action: 'issue', kind: p.plan === 'lifetime' ? 'lifetime' : 'annual' });
      added.push(c.name);
    }
    if (added.length) this.note(`استيراد ${added.length} مفتاح`);
    this.save();
    return { added, skipped };
  }

  /**
   * اشتراك «الاتصال عن بعد» لزبون: شهري/3/6/سنوي (بيتمدد من آخر تاريخ إذا لسا شغّال) أو دائم، أو 'off' بيوقفه.
   * بيوصل للزبون مع القائمة الموقّعة الجاية، ولما تخلص المدة بيوقف لحالو (اللوحة بتعيد النشر كل يوم).
   */
  setCloudPlan(id: string, plan: Plan | 'off'): Customer {
    const c = this.find(id);
    if (c.phoneOf) throw new Error('الاتصال عن بعد بينفتح على رخصة الكمبيوتر');
    const now = Date.now();
    if (plan === 'off') {
      delete c.cloud;
      delete c.cloudPlan;
      delete c.cloudUntil;
      c.history.push({ at: new Date().toISOString(), action: 'إيقاف الاتصال عن بعد' });
      this.note(`إيقاف الاتصال عن بعد لـ ${c.name}`, { customerId: c.id });
      this.save();
      return c;
    }
    if (!CLOUD_PLANS.includes(plan)) throw new Error('مدة الاشتراك غير معروفة');
    if (cloudActive(c, now) && c.cloudUntil == null) throw new Error('الاتصال عن بعد عنده دائم أصلاً');
    const days = PLANS[plan].days;
    if (days === null) c.cloudUntil = null;
    else {
      const from = cloudActive(c, now) && c.cloudUntil ? Math.max(now, new Date(c.cloudUntil).getTime()) : now;
      c.cloudUntil = new Date(from + days * DAY).toISOString();
    }
    c.cloud = true;
    c.cloudPlan = plan;
    const until = c.cloudUntil ? `حتى ${c.cloudUntil.slice(0, 10)}` : 'دائم';
    c.history.push({ at: new Date().toISOString(), action: `الاتصال عن بعد: ${PLANS[plan].nameAr} (${until})` });
    this.note(`الاتصال عن بعد لـ ${c.name}: ${PLANS[plan].nameAr} (${until})`, { customerId: c.id });
    this.save();
    return c;
  }

  /**
   * اشتراك «ربط الموقع (API)» لزبون: نفس مدد «عن بعد» (بيتمدد من آخر تاريخ إذا لسا شغّال) أو 'off'.
   * بيوصل للبرنامج بالقائمة الموقّعة (`api: true`)، واللوحة بتتحقق منه بكل طلب من الموقع.
   */
  setApiPlan(id: string, plan: Plan | 'off'): Customer {
    const c = this.find(id);
    if (c.phoneOf) throw new Error('ربط الموقع بينفتح على رخصة الكمبيوتر');
    const now = Date.now();
    if (plan === 'off') {
      delete c.apiPlan;
      delete c.apiUntil;
      c.history.push({ at: new Date().toISOString(), action: 'إيقاف ربط الموقع (API)' });
      this.note(`إيقاف ربط الموقع لـ ${c.name}`, { customerId: c.id });
      this.save();
      return c;
    }
    if (!CLOUD_PLANS.includes(plan)) throw new Error('مدة الاشتراك غير معروفة');
    const live = !!c.apiPlan && (c.apiUntil == null || new Date(c.apiUntil).getTime() > now);
    if (live && c.apiUntil == null) throw new Error('ربط الموقع عنده دائم أصلاً');
    const days = PLANS[plan].days;
    if (days === null) c.apiUntil = null;
    else {
      const from = live && c.apiUntil ? Math.max(now, new Date(c.apiUntil).getTime()) : now;
      c.apiUntil = new Date(from + days * DAY).toISOString();
    }
    c.apiPlan = plan;
    c.apiLink ??= crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    const until = c.apiUntil ? `حتى ${c.apiUntil.slice(0, 10)}` : 'دائم';
    c.history.push({ at: new Date().toISOString(), action: `ربط الموقع (API): ${PLANS[plan].nameAr} (${until})` });
    this.note(`ربط الموقع لـ ${c.name}: ${PLANS[plan].nameAr} (${until})`, { customerId: c.id });
    this.save();
    return c;
  }

  /**
   * اشتراك «وزن سحابي» لزبون (بيتمدد من آخر تاريخ إذا لسا شغّال). `company` = معرّف شركته بالسيرفر (أول مرة بس).
   * المدير/اللوحة بتزامن الإيقاف مع السيرفر (ما بتنحذف بيانات).
   */
  setSvcPlan(id: string, plan: Plan, company?: string): Customer {
    const c = this.find(id);
    if (c.phoneOf) throw new Error('الوزن السحابي بينفتح على رخصة الكمبيوتر');
    if (!CLOUD_PLANS.includes(plan)) throw new Error('مدة الاشتراك غير معروفة');
    const wasOn = !!c.svcCompany;
    if (!c.svcCompany) {
      if (!company || !/^[a-z0-9][a-z0-9_-]{2,40}$/.test(company)) throw new Error('معرّف الشركة: 3 أحرف أو أكتر، إنكليزي صغير وأرقام وشرطة');
      if (this.data.customers.some((x) => x.svcCompany === company)) throw new Error('معرّف الشركة مستخدم');
      c.svcCompany = company;
    }
    const now = Date.now();
    if (wasOn && svcActive(c, now) && c.svcUntil == null) throw new Error('الوزن السحابي عنده دائم أصلاً');
    const days = PLANS[plan].days;
    if (days === null) c.svcUntil = null;
    else {
      const from = wasOn && svcActive(c, now) && c.svcUntil ? Math.max(now, new Date(c.svcUntil).getTime()) : now;
      c.svcUntil = new Date(from + days * DAY).toISOString();
    }
    c.svcPlan = plan;
    const until = c.svcUntil ? `حتى ${c.svcUntil.slice(0, 10)}` : 'دائم';
    c.history.push({ at: new Date().toISOString(), action: `وزن سحابي: ${PLANS[plan].nameAr} (${until})` });
    this.note(`وزن سحابي لـ ${c.name}: ${PLANS[plan].nameAr} (${until})`, { customerId: c.id });
    this.save();
    return c;
  }

  /**
   * الوكيل بيفتح/بيجدد «وزن سحابي» لزبونو: سنوي بينخصم كود سنوي، ودائم بينخصم كود دائم (من رصيد الكمبيوتر).
   * بيرمي غلط قبل ما ينخصم شي إذا الرصيد خلص.
   */
  agentSetSvc(agentId: string, customerId: string, plan: Plan, company?: string): { customer: Customer; first: boolean } {
    const a = this.agent(agentId);
    if (!a.active) throw new Error('هذا الوكيل موقوف');
    const c = this.find(customerId);
    if (c.agentId !== a.id) throw new Error('هالزبون مش من زباينك');
    if (plan !== 'annual' && plan !== 'lifetime') throw new Error('وزن السحابي للوكيل: سنوي أو دائم');
    const first = !c.svcCompany;
    const charged = agentCharge(a, plan, false);
    const out = this.setSvcPlan(c.id, plan, company);
    a.uses.push({ at: new Date().toISOString(), customerId: c.id, action: 'svc', ...charged, plan });
    this.save();
    return { customer: out, first };
  }

  /** تراجع عن آخر اشتراك سحابي بالوكيل (فشل فتح الشركة بالسيرفر): بيرجّع الكود وبيشيل الاشتراك إذا كان أول مرة. */
  undoAgentSvc(agentId: string, customerId: string, first: boolean): void {
    const a = this.agent(agentId);
    const i = a.uses.map((u) => u.action === 'svc' && u.customerId === customerId).lastIndexOf(true);
    if (i >= 0) a.uses.splice(i, 1);
    if (first) this.clearSvc(customerId);
    else this.save();
  }

  /** تراجع عن اشتراك سحابي ما انفتحت شركتو بالسيرفر. */
  clearSvc(id: string): void {
    const c = this.find(id);
    delete c.svcCompany;
    delete c.svcPlan;
    delete c.svcUntil;
    this.save();
  }

  /** تشغيل/إيقاف خدمة الاتصال عن بعد لزبون (القديم: تشغيل = دائم). */
  setCloud(id: string, on: boolean): Customer {
    const c = this.find(id);
    if (on) {
      c.cloud = true;
      delete c.cloudUntil;
    } else {
      delete c.cloud;
      delete c.cloudPlan;
      delete c.cloudUntil;
    }
    c.history.push({ at: new Date().toISOString(), action: on ? 'تفعيل الاتصال عن بعد' : 'إيقاف الاتصال عن بعد' });
    this.note(`${on ? 'تفعيل' : 'إيقاف'} الاتصال عن بعد لـ ${c.name}`, { customerId: c.id });
    this.save();
    return c;
  }

  update(id: string, patch: { name?: string; phone?: string; notes?: string; devices?: number; offlineDays?: number; machineId?: string }): Customer {
    const c = this.find(id);
    if (patch.machineId) patch = { ...patch, machineId: normMachineId(patch.machineId) };
    if (patch.machineId && !/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/i.test(patch.machineId.trim())) throw new Error('بصمة الجهاز غير صحيحة');
    // بصمة جديدة = نقل لجهاز جديد (الجهاز القديم بيوقف، ونفس الكود)
    const newMachine = patch.machineId && patch.machineId.trim().toUpperCase() !== c.machineId.toUpperCase() ? patch.machineId.trim().toUpperCase() : null;
    if (newMachine) {
      const other = this.data.customers.find((x) => x.id !== c.id && x.phoneOf !== c.id && x.machineId.toUpperCase() === newMachine && x.status !== 'revoked');
      if (other) throw new Error(`هالبصمة مسجّلة للزبون «${other.name}»`);
    }
    const { machineId: _m, ...rest } = patch;
    Object.assign(c, Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined && v !== '')));
    c.key = this.sign(c);
    c.history.push({ at: new Date().toISOString(), action: 'تعديل البيانات وإصدار مفتاح جديد' });
    this.note(`تعديل بيانات ${c.name}`, { customerId: c.id });
    this.save();
    if (newMachine) return this.moveDevice(c.id, newMachine);
    return c;
  }

  /** المدير بيعلّم رخصة إنها على جوال (للي تفعّلوا قبل 2.0.22 أو بالمفتاح الطويل). */
  /** «وزن المبسّط» (on) أو ترقية للكامل (off). بيوصل للبرنامج بالقائمة الموقّعة (`lite: true`)، والجوال التابع بياخدها من الكمبيوتر. */
  setLite(id: string, on: boolean): Customer {
    const c = this.find(id);
    if (c.phoneOf) throw new Error('النسخة المبسّطة بتنحدد على رخصة الكمبيوتر');
    if (!!c.lite === on) return c;
    if (on) c.lite = true;
    else delete c.lite;
    c.history.push({ at: new Date().toISOString(), action: on ? 'وزن المبسّط' : 'ترقية لوزن الكامل' });
    this.note(`${c.name}: ${on ? 'صارت نسخة مبسّطة' : 'ترقية لوزن الكامل'}`, { customerId: c.id, ...(c.agentId ? { agentId: c.agentId } : {}) });
    this.save();
    return c;
  }

  setOnPhone(id: string, on: boolean): Customer {
    const c = this.find(id);
    if (c.phoneOf) throw new Error('هاد مفتاح جوال أصلاً');
    if (on) c.onPhone = true;
    else delete c.onPhone;
    c.history.push({ at: new Date().toISOString(), action: on ? 'نسخة جوال' : 'شيل علامة نسخة الجوال' });
    this.note(`${c.name}: ${on ? 'نسخة جوال' : 'مش نسخة جوال'}`, { customerId: c.id });
    this.save();
    return c;
  }

  /** نقل الرخصة للجهاز اللي حاول يتفعّل بالكود (نفس الكود، والبصمة الجديدة). agentId: الوكيل لزباينه بس. */
  rebind(id: string, agentId?: string): Customer {
    const c = this.find(id);
    if (!c.tried) throw new Error('ما في محاولة تفعيل من جهاز تاني');
    return this.moveDevice(id, c.tried.machineId, agentId ? { agentId } : {});
  }

  /**
   * نقل الرخصة لجهاز جديد (فرمت أو جهاز تاني) بنفس الكود: الرخصة القديمة بتنلغى (الجهاز القديم بيوقف مع قائمة الحالة)
   * وبتنعمل رخصة على البصمة الجديدة بنفس تاريخ الانتهاء والكود. الوكيل لزباينه بس، وبحد MOVE_LIMIT مرات بالسنة.
   */
  moveDevice(id: string, machineId: string, opts: { agentId?: string } = {}): Customer {
    const old = this.find(id);
    if (opts.agentId && old.agentId !== opts.agentId) throw new Error('هالزبون مش إلك');
    if (old.status === 'revoked') throw new Error('هالترخيص ملغى');
    if (old.phoneOf) throw new Error('هاد مفتاح جوال. انقل رخصة الكمبيوتر تبعه، والجوال بيتفعّل بعدها بنفس الكود');
    const machine = normMachineId(machineId);
    if (machine.toUpperCase() === old.machineId.toUpperCase()) throw new Error('هي نفس بصمة الجهاز الحالي');
    const yearAgo = new Date(Date.now() - 365 * 86_400_000).toISOString();
    const moves = (old.moves ?? []).filter((d) => d > yearAgo);
    if (opts.agentId && moves.length >= MOVE_LIMIT) throw new Error(`هالرخصة انتقلت ${MOVE_LIMIT} مرات بآخر سنة. للنقل كمان تواصل مع الإدارة.`);
    const code = old.code;
    const c = this.reissue(id, machine);
    const now = new Date().toISOString();
    // نفس الكود: منشيله عن القديمة (الملغاة) ومنحطه عالجديدة
    if (code) {
      delete old.code;
      c.code = code;
    }
    c.moves = [...(old.moves ?? []), now];
    if (old.account) {
      c.account = old.account;
      delete old.account;
    }
    delete old.tried;
    c.history = [{ at: now, action: `نقل لجهاز جديد (من ${old.machineId} لـ ${machine}) بنفس الكود${opts.agentId ? ' عن طريق الوكيل' : ''}` }];
    old.history.push({ at: now, action: `انتقلت لجهاز جديد ${machine}` });
    this.note(`نقل ${c.name} لجهاز جديد (${machine})`, { customerId: c.id, ...(c.agentId ? { agentId: c.agentId } : {}) });
    this.save();
    return c;
  }

  // ───────────── حساب الدخول (اسم مستخدم وكلمة سر) ─────────────

  /** نظّف اسم المستخدم: حروف إنكليزية صغيرة وأرقام و . _ - (3 لـ 30). */
  static accountName(u: string): string {
    const n = String(u ?? '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(n)) throw new Error('اسم المستخدم 3–30 حرف إنكليزي أو رقم (و . _ -)');
    return n;
  }

  /** عمل أو تغيير حساب دخول لرخصة (الكمبيوتر أو رخصة الجوال المستقلة). agentId: الوكيل لزباينه بس. */
  setAccount(id: string, username: string, hash: string, salt: string, agentId?: string): Customer {
    const c = this.find(id);
    if (agentId && c.agentId !== agentId) throw new Error('هالزبون مش إلك');
    if (c.phoneOf) throw new Error('الحساب بيتعمل لرخصة الكمبيوتر (والجوال التابع إلها بيدخل فيها)');
    if (c.status === 'revoked') throw new Error('هالترخيص ملغى');
    if (c.trial) throw new Error('التجربة ما إلها حساب دخول');
    const u = RegistryCore.accountName(username);
    if (this.data.customers.some((x) => x.id !== c.id && x.status !== 'revoked' && x.account?.username === u)) throw new Error('اسم المستخدم مستعمل، اختار غيره');
    c.account = { username: u, hash, salt, at: new Date().toISOString() };
    c.history.push({ at: c.account.at, action: `حساب دخول: ${u}${agentId ? ' (من الوكيل)' : ''}` });
    this.note(`حساب دخول لـ ${c.name}: ${u}`, { customerId: c.id, ...(c.agentId ? { agentId: c.agentId } : {}) });
    this.save();
    return c;
  }

  removeAccount(id: string, agentId?: string): Customer {
    const c = this.find(id);
    if (agentId && c.agentId !== agentId) throw new Error('هالزبون مش إلك');
    if (!c.account) return c;
    c.history.push({ at: new Date().toISOString(), action: `انحذف حساب الدخول ${c.account.username}` });
    this.note(`انحذف حساب دخول ${c.name}`, { customerId: c.id, ...(c.agentId ? { agentId: c.agentId } : {}) });
    delete c.account;
    this.save();
    return c;
  }

  accountOf(username: string): Customer | undefined {
    const u = String(username ?? '').trim().toLowerCase();
    return u ? this.data.customers.find((x) => x.status !== 'revoked' && x.account?.username === u) : undefined;
  }

  /**
   * دخول بحساب (اللوحة تحققت من كلمة السر قبل): جهاز الحساب نفسه بيرجع مفتاحو، وجهاز جديد بيتنقل إلو الترخيص لحالو
   * (الجهاز القديم بيوقف)، بحد ACCOUNT_MOVES مرات بكل 30 يوم، وجوال تابع لرخصة «+ جوال» بيتفعّل.
   */
  loginAccount(username: string, machineIds: string[], platform?: string): Customer {
    const c = this.accountOf(username);
    if (!c) throw new Error('اسم المستخدم أو كلمة السر غلط');
    const ids = machineIds.map((m) => String(m ?? '').trim().toUpperCase()).filter((m) => /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/.test(m));
    if (!ids.length) throw new Error('بصمة الجهاز غير صحيحة');
    const phone = this.data.customers.find((x) => x.phoneOf === c.id && x.status !== 'revoked');
    const here = [c, phone].find((x) => x && ids.includes(x.machineId.toUpperCase()));
    if (here) return here;
    const mobile = platform === 'mobile';
    const recent = (c.moves ?? []).filter((d) => d > new Date(Date.now() - 30 * 86_400_000).toISOString());
    const prev = this.actor;
    this.actor = 'دخول بحساب';
    try {
      if (mobile && c.mobile) {
        if (phone) {
          if (recent.length >= ACCOUNT_MOVES) throw new Error('انتقلت الرخصة كتير هالشهر. تواصل مع البائع.');
          phone.status = 'revoked';
          phone.history.push({ at: new Date().toISOString(), action: 'انتقل الجوال لجهاز جديد بحساب الدخول' });
          c.moves = [...(c.moves ?? []), new Date().toISOString()];
        }
        return this.addPhone(c.id, ids[0]!);
      }
      if (recent.length >= ACCOUNT_MOVES) throw new Error('انتقلت الرخصة كتير هالشهر. تواصل مع البائع.');
      return this.moveDevice(c.id, ids[0]!);
    } finally {
      this.actor = prev;
    }
  }

  // ───────────── أكواد التفعيل القصيرة ─────────────

  /** كرت تفعيل بدون بصمة. للوكيل بينخصم من رصيده هلق، وبيرجع إذا انلغى قبل ما ينستعمل. */
  createCard(input: { name?: string; phone?: string; plan: Plan; mobile?: boolean; devices?: number; agentId?: string; flex?: boolean; only?: 'mobile' | 'pc'; cloud?: Plan; order?: string; lite?: boolean }): Card {
    const only = input.only === 'mobile' || input.only === 'pc' ? input.only : undefined;
    if (only) input = { ...input, mobile: false };
    const agent = input.agentId ? this.agent(input.agentId) : null;
    let plan = input.plan;
    let charged: { kind: AgentKind; mobile?: boolean; phone?: boolean } | null = null;
    if (agent) {
      if (!agent.active) throw new Error('هذا الوكيل موقوف');
      plan = agentPlan(plan);
      if (input.lite) {
        if (input.mobile || only === 'mobile') throw new Error('وزن المبسّط بيتفعّل على كمبيوتر (بلا جوال)');
        svcPick(agent, 'lite', plan); // بيرمي غلط قبل ما يتسجّل شي إذا الرصيد خلص
      } else charged = agentCharge(agent, plan, input.mobile, input.flex, only === 'mobile');
    }
    if (!(plan in PLANS)) throw new Error('نوع الاشتراك غير معروف');
    const card: Card = {
      id: crypto.randomUUID(),
      code: this.newCode(),
      name: input.name?.trim() || 'زبون',
      ...(input.phone?.trim() ? { phone: input.phone.trim() } : {}),
      plan,
      ...(input.mobile ? { mobile: true } : {}),
      devices: agent ? AGENT_DEFAULT_DEVICES : Math.max(1, Math.min(50, input.devices ?? AGENT_DEFAULT_DEVICES)),
      ...(agent ? { agentId: agent.id } : {}),
      ...(only ? { only } : {}),
      ...(input.cloud ? { cloud: input.cloud } : {}),
      ...(input.lite ? { lite: true } : {}),
      ...(input.order ? { order: input.order } : {}),
      createdAt: new Date().toISOString(),
      used: [],
    };
    this.cards.push(card);
    if (agent && charged) agent.uses.push({ at: card.createdAt, customerId: card.id, action: 'issue', ...charged, plan });
    if (agent && input.lite) this.liteCharge(agent, plan, card.id, 'issue');
    this.note(`كود تفعيل ${card.code} لـ ${card.name} (${PLANS[plan].nameAr}${card.mobile ? ' + جوال' : only === 'mobile' ? '، جوال بس' : only === 'pc' ? '، كمبيوتر بس' : ''}${card.lite ? '، مبسّطة' : ''})`, agent ? { agentId: agent.id } : {});
    this.save();
    return card;
  }

  /**
   * «الاتصال عن بعد» على رخصة موجودة بكود التفعيل (من المتجر). إذا الكود كرت لسا ما انستعمل
   * بينحفظ عليه وبينفتح أول ما يتفعّل.
   */
  cloudByCode(codeText: string, plan: Plan): { code: string; name: string; until?: string | null; pending?: boolean } {
    const code = normalizeShortCode(codeText);
    if (!code) throw new Error(`كود التفعيل ${codeText} غلط`);
    let c = this.data.customers.find((x) => x.code === code && x.status !== 'revoked');
    const card = c ? undefined : this.cards.find((x) => x.code === code && !x.void);
    if (!c && card) {
      if (!card.used.length) {
        if (card.cloud) throw new Error(`الكود ${code} عليه اتصال عن بعد من قبل`);
        card.cloud = plan;
        this.note(`الاتصال عن بعد (${PLANS[plan].nameAr}) على الكود ${code}: بينفتح مع التفعيل`);
        this.save();
        return { code, name: card.name, pending: true };
      }
      c = this.data.customers.find((x) => x.id === card.used[0]);
    }
    if (!c) throw new Error(`كود التفعيل ${code} مش موجود`);
    if (c.phoneOf) c = this.find(c.phoneOf);
    const done = this.setCloudPlan(c.id, plan);
    return { code, name: done.name, until: done.cloudUntil ?? null };
  }

  /** إلغاء كرت ما انستعمل (والرصيد بيرجع للوكيل). */
  voidCard(id: string): Card {
    const card = this.cards.find((c) => c.id === id);
    if (!card) throw new Error('الكود غير موجود');
    if (card.used.length) throw new Error('الكود انستعمل، ما بينلغى. أوقف الزبون بداله.');
    card.void = true;
    const agent = card.agentId ? this.agents.find((a) => a.id === card.agentId) : undefined;
    if (agent) {
      agent.uses = agent.uses.filter((u) => u.customerId !== card.id);
      if (agent.liteUses) agent.liteUses = agent.liteUses.filter((u) => u.customerId !== card.id);
    }
    this.note(`إلغاء الكود ${card.code}`, agent ? { agentId: agent.id } : {});
    this.save();
    return card;
  }

  /**
   * البرنامج بيبعت الكود القصير وبصمات الجهاز، ومنرجعله الترخيص (فيه المفتاح الطويل الموقّع).
   * كود زبون: لنفس جهازه بس. كرت: أول جهاز بياخده، ورخصة «+ جوال» بتاخد جهاز تاني.
   */
  /**
   * «جرّب 7 أيام» من البرنامج نفسه (بدون مدير ولا وكيل): مرة وحدة لكل جهاز.
   * إذا الجهاز أخد تجربة قبل منرجّع نفس التجربة (خلصت أو لأ)، وإذا إلو ترخيص عادي منطلب كوده.
   */
  selfTrial(machineIds: string[], platform?: string, who: { name?: string; phone?: string } = {}): Customer {
    const ids = [...new Set(machineIds.map((m) => normMachineId(m)).filter((m) => /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/.test(m)))];
    if (!ids.length) throw new Error('بصمة الجهاز غير صحيحة');
    const old = this.data.customers.find((x) => x.trial && ids.includes(x.machineId) && x.status !== 'revoked');
    if (old) return old;
    if (this.data.customers.some((x) => x.trial && ids.includes(x.machineId))) throw new Error('التجربة لهالجهاز انتهت. تواصل معنا أو مع أقرب وكيل لتشترك.');
    if (this.data.customers.some((x) => ids.includes(x.machineId) && x.status !== 'revoked')) throw new Error('هالجهاز مفعّل من قبل: اكتب كود التفعيل تبعك.');
    const name = who.name?.trim().slice(0, 80) || SELF_TRIAL_NAME;
    const phone = who.phone?.trim().slice(0, 30);
    return this.trial({ name, ...(phone ? { phone } : {}), machineId: ids[0]!, days: SELF_TRIAL_DAYS, notes: `جرّب 7 أيام من ${platform === 'mobile' ? 'الجوال' : 'الكمبيوتر'}`, self: true });
  }

  /** أرقام البيع اللي بتبيّن بالبرنامج لما تخلص التجربة: فريقنا + الوكلاء الشغّالين اللي إلهن رقم. */
  salesContacts(): { team: { name: string; phone: string; city?: string }[]; agents: { name: string; phone: string; city?: string }[] } {
    return {
      team: SALES_TEAM,
      agents: (this.data.agents ?? [])
        .filter((a) => a.active && a.phone?.trim())
        .sort((a, b) => (a.city ?? '').localeCompare(b.city ?? '', 'ar') || a.name.localeCompare(b.name, 'ar'))
        .map((a) => ({ name: a.name, phone: a.phone!.trim(), ...(a.city?.trim() ? { city: a.city.trim() } : {}) })),
    };
  }

  redeem(codeText: string, machineIds: string[], platform?: string): Customer {
    const pending = this.cards.find((x) => x.code === normalizeShortCode(codeText) && !x.void && !x.used.length);
    if (pending?.only === 'mobile' && platform !== 'mobile') throw new Error('هالكود لنسخة الجوال بس: فعّله من تطبيق وزن عالجوال.');
    if (pending?.only === 'pc' && platform === 'mobile') throw new Error('هالكود لنسخة الكمبيوتر بس: فعّله من برنامج وزن عالكمبيوتر.');
    const fresh = pending ? this.data.customers.length : -1;
    const c = this.redeemInner(codeText, machineIds);
    // «وزن المبسّط»: كرت مبسّط بيعمل رخصة مبسّطة، وكرت كامل على رخصة مبسّطة بيرقّيها
    if (pending && pending.used.includes(c.id)) {
      const pc = c.phoneOf ? this.find(c.phoneOf) : c;
      const created = this.data.customers.length > fresh && pending.used[0] === pc.id;
      if (pending.lite && created && !pc.lite) this.setLite(pc.id, true);
      else if (!pending.lite && pc.lite) this.setLite(pc.id, false);
    }
    // كرت معه «الاتصال عن بعد» (من المتجر): بينفتح أول ما يتفعّل
    if (pending?.cloud && pending.used.includes(c.id) && !pending.cloudDone) {
      pending.cloudDone = true;
      const pc = c.phoneOf ? this.find(c.phoneOf) : c;
      try {
        this.setCloudPlan(pc.id, pending.cloud);
      } catch (e) {
        this.note(`ما انفتح الاتصال عن بعد لـ ${pc.name} من الكود ${pending.code}: ${(e as Error).message}`, { customerId: pc.id });
        this.save();
      }
    }
    // التطبيق قال إنه جوال: منعلّمها (للمعلومة)
    if (platform === 'mobile' && !c.onPhone && !c.phoneOf) {
      c.onPhone = true;
      c.history.push({ at: new Date().toISOString(), action: 'تفعيل على جوال' });
      this.note(`${c.name}: تفعيل على جوال`, { customerId: c.id, ...(c.agentId ? { agentId: c.agentId } : {}) });
      this.save();
    }
    return c;
  }

  private redeemInner(codeText: string, machineIds: string[]): Customer {
    const code = normalizeShortCode(codeText);
    if (!code) throw new Error('الكود غلط. تأكد إنو 16 حرف ورقم.');
    const ids = machineIds.map((m) => String(m ?? '').trim().toUpperCase()).filter((m) => /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/.test(m));
    if (!ids.length) throw new Error('بصمة الجهاز غير صحيحة');
    const own = this.data.customers.find((c) => c.code === code);
    if (own) {
      if (own.status === 'revoked') throw new Error('هالترخيص ملغى. تواصل مع البائع.');
      if (ids.includes(own.machineId)) {
        if (own.tried) {
          delete own.tried;
          this.save();
        }
        return own;
      }
      // كود الكمبيوتر انكتب عالجوال (أو العكس): إذا الرخصة فيها جوال منرجّع الجهاز الصح
      const pc = own.phoneOf ? this.data.customers.find((c) => c.id === own.phoneOf) : own;
      const phone = pc ? this.data.customers.find((c) => c.phoneOf === pc.id && c.status !== 'revoked') : undefined;
      if (pc && ids.includes(pc.machineId) && pc.status !== 'revoked') return pc;
      if (phone && ids.includes(phone.machineId)) return phone;
      // رخصة «+ جوال» لسا ما إلها جوال: نفس الكود بيفعّل الجوال (مرة وحدة)
      if (pc && pc === own && own.mobile && !phone) {
        const prev = this.actor;
        this.actor = 'تفعيل بالكود';
        try {
          return this.addPhone(own.id, ids[0]!);
        } finally {
          this.actor = prev;
        }
      }
      // منسجّل المحاولة: البائع بيشوفها باللوحة وبينقل الرخصة لهالجهاز بكبسة (غالباً البصمة انكتبت غلط)
      own.tried = { machineId: ids[0]!, at: new Date().toISOString() };
      this.note(`محاولة تفعيل ${own.name} بالكود من جهاز تاني (${ids[0]})`, { customerId: own.id, ...(own.agentId ? { agentId: own.agentId } : {}) });
      this.save();
      throw new Error(
        (own.mobile || own.phoneOf
          ? 'هالكود لجهاز تاني، والجوال التابع لهالرخصة متفعّل من قبل.'
          : 'هالكود مسجّل على بصمة غير بصمة هالجهاز (غالباً البصمة انكتبت غلط).') +
          ` بصمة هالجهاز: ${ids[0]}. البائع بيشوف المحاولة باللوحة وبيقدر ينقل الرخصة لهالجهاز بكبسة، وبعدها جرّب الكود مرة تانية.`,
      );
    }
    const card = this.cards.find((c) => c.code === code);
    if (!card || card.void) throw new Error('الكود غلط أو ملغى. تأكد منه أو تواصل مع البائع.');
    const done = this.data.customers.find((c) => card.used.includes(c.id) && ids.includes(c.machineId));
    if (done) return done;
    // الجهاز إلو ترخيص من قبل: الكرت بيجدده (زبون اشترى كود تجديد)
    // (التجربة ما بتتجدد: الكرت بيعمل زبون جديد باسمه ووكيله، و«add» بيلغي التجربة)
    const existing = !card.used.length ? this.data.customers.find((c) => ids.includes(c.machineId) && c.status !== 'revoked' && !c.phoneOf && !c.trial) : undefined;
    if (existing) {
      if (existing.plan === 'lifetime') throw new Error('هالجهاز إلو ترخيص دائم أصلاً، ما بيحتاج كود. تواصل مع البائع ليلغي الكود ويرجعلك ياه.');
      const prev = this.actor;
      this.actor = 'تفعيل بالكود';
      try {
        if (card.mobile) existing.mobile = true;
        const c = this.extend(existing.id, card.plan, { prepaid: true });
        card.used.push(c.id);
        this.note(`تجديد ${c.name} بالكود ${card.code}`, { customerId: c.id, ...(card.agentId ? { agentId: card.agentId } : {}) });
        this.save();
        return c;
      } finally {
        this.actor = prev;
      }
    }
    const prev = this.actor;
    this.actor = 'تفعيل بالكود';
    try {
      let c: Customer;
      if (!card.used.length) {
        c = this.add({ name: card.name, ...(card.phone ? { phone: card.phone } : {}), machineId: ids[0]!, plan: card.plan, devices: card.devices, ...(card.agentId ? { agentId: card.agentId } : {}), ...(card.mobile ? { mobile: true } : {}) }, { prepaid: true });
      } else if (card.used.length === 1 && card.mobile) {
        c = this.addPhone(card.used[0]!, ids[0]!);
      } else {
        throw new Error('هالكود انستعمل من قبل على جهاز تاني.');
      }
      card.used.push(c.id);
      this.save();
      return c;
    } finally {
      this.actor = prev;
    }
  }

  // ───────────── «جيب جارك» ─────────────

  get referrals(): Referral[] {
    return (this.data.referrals ??= []);
  }

  /** صاحب كود الدعوة: رخصة مدفوعة شغّالة (مش تجربة ولا مفتاح جوال تابع). */
  refOwner(codeText: string): Customer | undefined {
    const code = normalizeRefCode(codeText);
    if (!code) return undefined;
    return this.data.customers.find((c) => !c.trial && !c.phoneOf && c.status !== 'revoked' && refCodeOf(c.id) === code);
  }

  /**
   * جهاز جديد كتب كود دعوة (وقت «جرّب 7 أيام» أو التفعيل بالكود). المكافأة ما بتنعطى هلق: بتنعطى لما يشترك فعلاً.
   * بيرجّع اسم صاحب الكود، أو undefined إذا الجهاز مشترك من قبل (ما في مكافأة لزبون قديم).
   */
  addReferral(codeText: string, machineIds: string[]): string | undefined {
    if (!normalizeRefCode(codeText)) throw new Error('كود الدعوة غلط: لازم يكون 6 حروف وأرقام.');
    const owner = this.refOwner(codeText);
    if (!owner) throw new Error('كود الدعوة مش موجود. تأكد منو من صاحبك.');
    const ids = [...new Set(machineIds.map((m) => normMachineId(m)).filter((m) => /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/.test(m)))];
    if (!ids.length) throw new Error('بصمة الجهاز غير صحيحة');
    const ownerMachines = this.data.customers.filter((c) => c.id === owner.id || c.phoneOf === owner.id).map((c) => c.machineId);
    if (ids.some((m) => ownerMachines.includes(m))) throw new Error('هاد كود الدعوة تبعك إنت: لازم تكتب كود صاحبك.');
    if (this.data.customers.some((c) => ids.includes(c.machineId) && !c.trial && c.status !== 'revoked')) return undefined;
    if (this.referrals.some((r) => r.machineIds.some((m) => ids.includes(m)))) return owner.name;
    this.referrals.push({ ref: owner.id, machineIds: ids, at: new Date().toISOString() });
    this.note(`جيب جارك: جهاز جديد كتب كود ${owner.name}`, { customerId: owner.id });
    this.save();
    return owner.name;
  }

  /** بيمدد الرخصة (ومفتاح الجوال التابع) أيام ببلاش. */
  private bumpDays(c: Customer, days: number, why: string): void {
    if (c.expiresAt === null) return;
    const from = Math.max(Date.now(), new Date(c.expiresAt).getTime());
    c.expiresAt = new Date(from + days * DAY).toISOString();
    if (c.status === 'suspended' && !c.message) c.status = 'active';
    c.key = this.sign(c);
    c.history.push({ at: new Date().toISOString(), action: `${why}: ${days} يوم ببلاش (حتى ${c.expiresAt.slice(0, 10)})` });
    for (const ph of this.data.customers.filter((x) => x.phoneOf === c.id && x.status !== 'revoked')) {
      ph.expiresAt = c.expiresAt;
      ph.key = this.sign(ph);
      ph.history.push({ at: new Date().toISOString(), action: `${why}: تمديد مع رخصة الكمبيوتر` });
    }
  }

  /** زبون جديد صار مشترك (مش تجربة): إذا جهازو كتب كود دعوة، صاحب الكود بياخد شهر، والجديد أسبوعين زيادة. */
  private rewardReferral(c: Customer): void {
    if (c.trial || c.phoneOf) return;
    const r = this.referrals.find((x) => !x.by && x.machineIds.includes(c.machineId));
    if (!r) return;
    r.by = c.id;
    r.doneAt = new Date().toISOString();
    const owner = this.data.customers.find((x) => x.id === r.ref);
    if (!owner || owner.id === c.id || owner.status === 'revoked') return;
    if (owner.expiresAt === null) {
      // الدائم ما بيخلص: بياخد شهر «اتصال عن بعد» (إلا إذا عندو دائم أصلاً)
      const now = Date.now();
      if (!(cloudActive(owner, now) && owner.cloudUntil == null)) {
        const from = cloudActive(owner, now) && owner.cloudUntil ? Math.max(now, new Date(owner.cloudUntil).getTime()) : now;
        owner.cloudUntil = new Date(from + REF_BONUS_DAYS * DAY).toISOString();
        owner.cloud = true;
        owner.cloudPlan ??= 'monthly';
        owner.history.push({ at: new Date().toISOString(), action: `جيب جارك (${c.name}): شهر اتصال عن بعد ببلاش (حتى ${owner.cloudUntil.slice(0, 10)})` });
      }
    } else {
      this.bumpDays(owner, REF_BONUS_DAYS, `جيب جارك (${c.name})`);
    }
    owner.refs = (owner.refs ?? 0) + 1;
    this.bumpDays(c, REF_FRIEND_DAYS, `جاي من طرف ${owner.name}`);
    this.note(`جيب جارك: ${c.name} اشترك بكود ${owner.name}، ${owner.name} أخد ${owner.expiresAt === null ? 'شهر عن بعد' : 'شهر'} ببلاش`, { customerId: owner.id });
  }

  // ───────────── الوكلاء ─────────────

  agent(id: string): Agent {
    const a = this.agents.find((x) => x.id === id);
    if (!a) throw new Error('الوكيل غير موجود');
    return a;
  }

  addAgent(input: { name: string; phone?: string; city?: string; notes?: string; packages?: number; point?: boolean; parentId?: string }): Agent {
    const name = input.name?.trim();
    if (!name) throw new Error('اسم الوكيل مطلوب');
    if (this.agents.some((a) => a.name === name)) throw new Error('في وكيل بنفس الاسم');
    if (input.parentId) {
      const par = this.agent(input.parentId);
      if (par.point) throw new Error('نقطة البيع ما بتتبع نقطة بيع');
      if (!input.point) throw new Error('بس نقاط البيع بتتبع وكيل');
    }
    const now = new Date().toISOString();
    const a: Agent = {
      id: crypto.randomUUID(),
      name,
      ...(input.parentId ? { parentId: input.parentId } : {}),
      ...(input.phone?.trim() ? { phone: input.phone.trim() } : {}),
      ...(input.city?.trim() ? { city: input.city.trim() } : {}),
      ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
      ...(input.point ? { point: true } : {}),
      active: true,
      createdAt: now,
      packages: [],
      uses: [],
    };
    const first = AGENT_TIERS[0]!;
    for (let i = 0; i < (input.packages ?? 0); i++) a.packages.push({ at: now, count: first.count, price: first.price, kind: first.kind, currency: 'SYP', tier: first.id });
    this.agents.push(a);
    this.note(`${a.point ? 'نقطة بيع جديدة' : 'وكيل جديد'}: ${a.name}`, { agentId: a.id });
    this.save();
    return a;
  }

  /** باقة رخص جديدة للوكيل: خطة من AGENT_TIERS (افتراضياً «انطلاقة» السنوية)، أو عدد وسعر ونوع بإيدك. */
  addPackage(id: string, input: { tier?: string; count?: number; price?: number; kind?: AgentKind; mobile?: boolean; phone?: boolean; currency?: 'SYP' | 'USD'; note?: string } = {}): Agent {
    const a = this.agent(id);
    const custom = input.count !== undefined || input.price !== undefined;
    const tier = AGENT_TIERS.find((t) => t.id === (input.tier ?? (custom ? '' : AGENT_TIERS[0]!.id)));
    if (input.tier && !tier) throw new Error('خطة غير معروفة');
    const count = input.count ?? tier?.count ?? PACKAGE_SIZE;
    const price = input.price ?? tier?.price ?? 0;
    const kind: AgentKind = input.kind ?? tier?.kind ?? 'annual';
    const phone = (input.phone ?? tier?.phone ?? false) && kind !== 'flex';
    const mobile = !phone && (input.mobile ?? tier?.mobile ?? false);
    if (!Number.isInteger(count) || count <= 0 || count > 10_000) throw new Error('عدد الرخص غير صحيح');
    if (!Number.isFinite(price) || price < 0) throw new Error('السعر غير صحيح');
    if (kind !== 'annual' && kind !== 'lifetime' && kind !== 'flex') throw new Error('نوع الرخص غير معروف');
    const at = new Date().toISOString();
    a.packages.push({ at, count, price, kind, ...(mobile && kind !== 'flex' ? { mobile: true } : {}), ...(phone ? { phone: true } : {}), currency: input.currency ?? 'SYP', ...(tier && !custom ? { tier: tier.id } : {}), ...(input.note?.trim() ? { note: input.note.trim() } : {}) });
    // خطة فيها تفعيلات «عن بعد» (الوكيل المميز)
    if (tier && !custom && tier.cloud) (a.cloud ??= []).push({ at, count: tier.cloud, note: tier.name });
    this.note(`باقة لـ ${a.name}: ${count} رخصة ${kind === 'lifetime' ? 'دائمة' : kind === 'flex' ? 'مرنة (أي مدة)' : 'سنوية'}${mobile && kind !== 'flex' ? ' + جوال' : ''}${phone ? ' (جوال بس)' : ''}${tier && !custom && tier.cloud ? ` + ${tier.cloud} تفعيل عن بعد` : ''}`, { agentId: a.id });
    this.save();
    return a;
  }

  /** باقة نقطة بيع جاهزة (من POINT_TIERS): بنود الرخص بتنضاف كباقات بالدولار، وبنود «عن بعد» لرصيد عن بعد. */
  addPointPackage(id: string, tierId: string): Agent {
    const a = this.agent(id);
    if (!a.point) throw new Error('هاد وكيل مش نقطة بيع');
    const t = POINT_TIERS.find((x) => x.id === tierId);
    if (!t) throw new Error('باقة غير معروفة');
    const at = new Date().toISOString();
    for (const it of t.items) {
      if (it.cloud) (a.cloud ??= []).push({ at, count: it.count, plan: it.kind, note: t.name });
      else a.packages.push({ at, count: it.count, price: it.price, kind: it.kind, ...(it.phone ? { phone: true } : {}), currency: 'USD', tier: t.id, note: t.name });
    }
    this.note(`باقة نقطة بيع لـ ${a.name}: ${t.label}`, { agentId: a.id });
    this.save();
    return a;
  }

  /**
   * الوكيل بيعطي نقطة بيع تابعة إلو أكواد من رصيده هو: بينقص من رصيدو وبيزيد عند النقطة، وما بيزيد عن المتوفر عندو.
   * بيرفع غلط إذا النقطة مش تابعة إلو أو الرصيد ما بيكفي.
   */
  grantToPoint(fromId: string, toId: string, input: { count: number; cloud?: boolean; plan?: Plan; kind?: AgentKind; mobile?: boolean; phone?: boolean; note?: string }): Agent {
    const from = this.agent(fromId);
    const to = this.agent(toId);
    if (from.point) throw new Error('نقطة البيع ما بتعطي نقاط تانية');
    if (!to.point || to.parentId !== from.id) throw new Error('هي النقطة مش تابعة إلك');
    if (!to.active) throw new Error('النقطة موقوفة');
    const count = input.count;
    if (!Number.isInteger(count) || count <= 0 || count > 10_000) throw new Error('العدد غير صحيح');
    const at = new Date().toISOString();
    if (input.cloud) {
      const plan = input.plan ?? 'lifetime';
      if (!CLOUD_PLANS.includes(plan)) throw new Error('مدة الاشتراك غير معروفة');
      const left = agentCloud(from).plans[plan].left;
      if (count > left) throw new Error(`رصيدك عن بعد (${PLANS[plan].nameAr}) ${left} بس`);
      (from.cloud ??= []).push({ at, count: -count, plan, note: `أُعطيت لـ ${to.name}` });
      (to.cloud ??= []).push({ at, count, plan, note: `من ${from.name}` });
      this.note(`${from.name} أعطى ${to.name} ${count} اشتراك عن بعد (${PLANS[plan].nameAr})`, { agentId: from.id });
    } else {
      const kind: AgentKind = input.kind ?? 'annual';
      if (kind !== 'annual' && kind !== 'lifetime' && kind !== 'flex') throw new Error('نوع الرخص غير معروف');
      const phone = !!input.phone && kind !== 'flex';
      const mobile = !phone && !!input.mobile && kind !== 'flex';
      const bucket = bucketOf(kind, mobile, phone);
      const left = agentBalance(from)[bucket].left;
      if (count > left) throw new Error(`رصيدك ${BUCKET_NAME[bucket]} ${left} بس`);
      const flags = { ...(phone ? { phone: true } : {}), ...(mobile ? { mobile: true } : {}) };
      from.packages.push({ at, count: -count, price: 0, kind, ...flags, currency: 'USD', note: `أُعطيت لـ ${to.name}` });
      to.packages.push({ at, count, price: 0, kind, ...flags, currency: 'USD', note: `من ${from.name}` });
      this.note(`${from.name} أعطى ${to.name} ${count} رخصة ${BUCKET_NAME[bucket]}`, { agentId: from.id });
    }
    this.save();
    return to;
  }

  /**
   * إنقاص رصيد الوكيل (غلطة بباقة، أو رجّعنالو مصاري): بتنسجّل كباقة بعدد سالب حتى يضل السجل كامل.
   * ما بينزل تحت اللي استعملو (الرخص المفعّلة بتضل شغالة).
   */
  deductPackage(id: string, input: { kind?: AgentKind; mobile?: boolean; phone?: boolean; count: number; refund?: number; currency?: 'SYP' | 'USD'; note?: string }): Agent {
    const a = this.agent(id);
    const kind: AgentKind = input.kind ?? 'annual';
    if (kind !== 'annual' && kind !== 'lifetime' && kind !== 'flex') throw new Error('نوع الرخص غير معروف');
    const count = input.count;
    if (!Number.isInteger(count) || count <= 0 || count > 10_000) throw new Error('العدد غير صحيح');
    const refund = input.refund ?? 0;
    if (!Number.isFinite(refund) || refund < 0) throw new Error('المبلغ غير صحيح');
    const bucket = bucketOf(kind, input.mobile, input.phone);
    const left = agentBalance(a)[bucket].left;
    if (count > left) throw new Error(`رصيد ${a.name} ${BUCKET_NAME[bucket]} ${left} بس، ما فيك تنقص ${count}`);
    a.packages.push({ at: new Date().toISOString(), count: -count, price: -refund, kind, ...(input.phone ? { phone: true } : input.mobile ? { mobile: true } : {}), currency: input.currency ?? 'SYP', note: input.note?.trim() || 'إنقاص رصيد' });
    this.note(`إنقاص رصيد ${a.name}: ${count} رخصة ${BUCKET_NAME[bucket]}`, { agentId: a.id });
    this.save();
    return a;
  }

  /** المدير بيعطي الوكيل تفعيلات «اتصال عن بعد» (أي عدد)، أو بينقص (عدد سالب، ما بينزل تحت المستعمل). */
  addCloud(id: string, count: number, note?: string, plan: Plan = 'lifetime'): Agent {
    return this.addSvc(id, 'cloud', count, note, plan);
  }

  /** المدير بيعطي الوكيل رصيد خدمة بمدة (عن بعد، ربط الموقع، المبسّط)، أو بينقص (عدد سالب، ما بينزل تحت المستعمل). */
  addSvc(id: string, svc: AgentSvc, count: number, note?: string, plan: Plan = 'lifetime'): Agent {
    const a = this.agent(id);
    if (!(svc in SVC_NAME)) throw new Error('نوع الرصيد غير معروف');
    if (!Number.isInteger(count) || count === 0 || Math.abs(count) > 10_000) throw new Error('العدد غير صحيح');
    if (!CLOUD_PLANS.includes(plan)) throw new Error('مدة الاشتراك غير معروفة');
    const left = agentSvc(a, svc).plans[plan].left;
    if (count < 0 && -count > left) throw new Error(`رصيد ${a.name} من «${SVC_NAME[svc]}» (${PLANS[plan].nameAr}) ${left} بس، ما فيك تنقص ${-count}`);
    (a[svc] ??= []).push({ at: new Date().toISOString(), count, plan, ...(note?.trim() ? { note: note.trim() } : {}) });
    this.note(`${count > 0 ? 'إضافة' : 'إنقاص'} ${Math.abs(count)} ${SVC_NAME[svc]} (${PLANS[plan].nameAr}) ${count > 0 ? 'لـ' : 'من'} ${a.name}`, { agentId: a.id });
    this.save();
    return a;
  }

  /** الوكيل بيفتح «ربط الموقع» لزبون من زباينه من رصيده (الأطول بيغطي الأقصر)، أو بيسكّره. */
  agentSetApi(agentId: string, customerId: string, plan: Plan | 'off'): Customer {
    const a = this.agent(agentId);
    if (!a.active) throw new Error('هذا الوكيل موقوف');
    const c = this.find(customerId);
    if (c.agentId !== a.id) throw new Error('هالزبون مش من زباينك');
    if (c.phoneOf) throw new Error('ربط الموقع بينفتح على رخصة الكمبيوتر');
    if (plan === 'off') return this.setApiPlan(c.id, 'off');
    const from = svcPick(a, 'api', plan);
    const out = this.setApiPlan(c.id, plan);
    (a.apiUses ??= []).push({ at: new Date().toISOString(), customerId: c.id, plan: from, ...(from !== plan ? { as: plan } : {}) });
    this.save();
    return out;
  }

  /** رخصة مبسّطة من الوكيل: بتنصرف من رصيد «المبسّط» (مش من رصيد الرخص الكاملة). */
  private liteCharge(a: Agent, plan: Plan, customerId: string, action: 'issue' | 'renew'): void {
    const from = svcPick(a, 'lite', plan);
    (a.liteUses ??= []).push({ at: new Date().toISOString(), customerId, plan: from, ...(from !== plan ? { as: plan } : {}), action });
  }

  /** الوكيل بيفتح الاتصال عن بعد لزبون من زباينه (بينخصم تفعيل من رصيده)، أو بيسكّره. */
  agentSetCloud(agentId: string, customerId: string, plan: Plan | 'off'): Customer {
    const a = this.agent(agentId);
    if (!a.active) throw new Error('هذا الوكيل موقوف');
    const c = this.find(customerId);
    if (c.agentId !== a.id) throw new Error('هالزبون مش من زباينك');
    if (c.phoneOf) throw new Error('الاتصال عن بعد بينفتح على رخصة الكمبيوتر');
    if (plan === 'off') return this.setCloudPlan(c.id, 'off');
    if (!CLOUD_PLANS.includes(plan)) throw new Error('مدة الاشتراك غير معروفة');
    // الرصيد الأطول بيغطي الأقصر (دائم بيفعّل أي مدة، سنوي بيفعّل سنة أو أقل...): منصرف من أقرب مدة عندو رصيد
    const bal = agentCloud(a).plans;
    const from = CLOUD_PLANS.slice(CLOUD_PLANS.indexOf(plan)).find((p) => bal[p].left > 0);
    if (!from) throw new Error(`رصيدك من «الاتصال عن بعد» (${PLANS[plan].nameAr} أو أطول) خلص. تواصل مع وزن لتزيده.`);
    const out = this.setCloudPlan(c.id, plan); // بيرمي غلط قبل ما ينخصم شي (مثلاً عنده دائم أصلاً)
    (a.cloudUses ??= []).push({ at: new Date().toISOString(), customerId: c.id, plan: from, ...(from !== plan ? { as: plan } : {}) });
    this.save();
    return out;
  }

  updateAgent(id: string, patch: { name?: string; phone?: string; city?: string; notes?: string; active?: boolean; point?: boolean; parentId?: string | null }): Agent {
    const a = this.agent(id);
    if (patch.name !== undefined) {
      const name = patch.name.trim();
      if (!name) throw new Error('اسم الوكيل مطلوب');
      if (this.agents.some((x) => x !== a && x.name === name)) throw new Error('في وكيل بنفس الاسم');
      a.name = name;
    }
    for (const k of ['phone', 'city', 'notes'] as const) {
      const v = patch[k];
      if (v === undefined) continue;
      if (v.trim()) a[k] = v.trim();
      else delete a[k];
    }
    if (patch.active !== undefined) a.active = patch.active;
    if (patch.parentId !== undefined) {
      if (patch.parentId) {
        const par = this.agent(patch.parentId);
        if (par.point || par.id === a.id) throw new Error('الوكيل غير صالح');
        if (!a.point) throw new Error('بس نقاط البيع بتتبع وكيل');
        a.parentId = par.id;
        this.note(`ربط نقطة البيع ${a.name} بالوكيل ${par.name}`, { agentId: a.id });
      } else {
        delete a.parentId;
        this.note(`فك ربط ${a.name} عن وكيلها`, { agentId: a.id });
      }
      this.save();
      return a;
    }
    if (patch.point !== undefined) {
      if (!patch.point) delete a.parentId;
      if (patch.point) a.point = true;
      else delete a.point;
      this.note(patch.point ? `تحويل ${a.name} لنقطة بيع` : `تحويل ${a.name} لوكيل`, { agentId: a.id });
      this.save();
      return a;
    }
    this.note(patch.active === false ? `إيقاف الوكيل ${a.name}` : patch.active === true ? `تفعيل الوكيل ${a.name}` : `تعديل بيانات الوكيل ${a.name}`, { agentId: a.id });
    this.save();
    return a;
  }

  // ───────────── التحديثات ─────────────

  /** إعلان نسخة جديدة (بيوصل لكل البرامج مع النشر الجاي). null بيلغي الإعلان. */
  setUpdate(input: { version: string; url: string; notes?: string[] | string; minVersion?: string; image?: string } | null): UpdateInfo | undefined {
    if (!input) {
      delete this.data.update;
      this.save();
      return undefined;
    }
    const version = input.version?.trim();
    if (!/^\d+(\.\d+){1,3}$/.test(version ?? '')) throw new Error('رقم النسخة غير صحيح (مثال: 0.3.0)');
    const url = input.url?.trim();
    if (!/^https:\/\/\S+$/.test(url ?? '')) throw new Error('رابط التحميل لازم يبلش بـ https://');
    const minVersion = input.minVersion?.trim();
    if (minVersion) {
      if (!/^\d+(\.\d+){1,3}$/.test(minVersion)) throw new Error('الحد الأدنى للنسخة غير صحيح');
      if (compareVersions(minVersion, version!) > 0) throw new Error('الحد الأدنى لازم يكون أصغر من النسخة الجديدة أو مساويها');
    }
    const notes = (Array.isArray(input.notes) ? input.notes : String(input.notes ?? '').split('\n')).map((n) => n.trim()).filter(Boolean);
    // صورة الإعلان: data URL مضغوط صغير (بتنحشر بالقائمة الموقّعة اللي بتتجلب كل ساعة، فلازم تكون صغيرة)
    const image = input.image?.trim();
    if (image) {
      if (!/^data:image\/(png|jpeg|jpg|webp);base64,/.test(image)) throw new Error('صورة الإعلان لازم تكون صورة مضغوطة (JPG/PNG)');
      if (image.length > 200000) throw new Error('صورة الإعلان كبيرة، اختر صورة أصغر (بتنحشر بقائمة الحالة)');
    }
    this.data.update = { version: version!, url: url!, notes, date: new Date().toISOString(), ...(minVersion ? { minVersion } : {}), ...(image ? { image } : {}) };
    this.save();
    return this.data.update;
  }

  /** قائمة الحالة الموقّعة (بتنرفع على الإنترنت وبتقراها البرامج المنصّبة). */
  buildFeed(): { text: string; issuedAt: string } {
    // مفتاح الجوال التابع بياخد «عن بعد» من رخصة الكمبيوتر تبعه (إذا الجوال هو الجهاز الرئيسي)
    const byId = new Map(this.data.customers.map((c) => [c.id, c]));
    const cloudOn = (c: Customer) => cloudActive(c) || (!!c.phoneOf && !!byId.get(c.phoneOf) && cloudActive(byId.get(c.phoneOf)!));
    const liteOn = (c: Customer) => !!(c.phoneOf ? byId.get(c.phoneOf)?.lite : c.lite);
    const feed: LicenseFeed = {
      v: 1,
      issuedAt: new Date().toISOString(),
      entries: Object.fromEntries(
        this.data.customers.map((c) => [
          c.id,
          { status: c.status, expiresAt: c.expiresAt, devices: c.devices, ...(c.message ? { message: c.message } : {}), ...(cloudOn(c) ? { cloud: true } : {}), ...(apiActive(c) ? { api: true } : {}), ...(liteOn(c) ? { lite: true } : {}), ...(c.refs ? { refs: c.refs } : {}) },
        ]),
      ),
      ...(this.data.update ? { update: this.data.update } : {}),
      ...(this.data.rates ? { rates: this.data.rates } : {}),
    };
    const text = signFeed(feed, this.privateKey);
    this.data.lastPublished = feed.issuedAt;
    this.save();
    return { text, issuedAt: feed.issuedAt };
  }
}
