// استيراد مشتركين الإنترنت من Excel أو CSV (ومنها ملفات التصدير تبع RADIUS: MikroTik User Manager، FreeRADIUS، SAS...).
// الأعمدة بتنعرف بالعربي أو بالإنكليزي (username, profile/group, expiration, framed-ip-address, mac...).
export interface NetSubImportRow {
  name: string;
  phone?: string;
  plan: string;
  /** سعر الشهر بالأرقام متل ما هو بالملف (بيتحوّل لأصغر وحدة وقت الحفظ). */
  price?: string;
  currency?: string;
  months?: number;
  start?: string;
  paidUntil?: string;
  username?: string;
  ip?: string;
  device?: string;
  location?: string;
  notes?: string;
  stopped?: boolean;
}

const norm = (h: string) => h.toLowerCase().replace(/[\s_\-.:/()]+/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const KEYS: Record<keyof NetSubImportRow | 'first' | 'last', string[]> = {
  name: ['الاسم', 'اسمالمشترك', 'المشترك', 'اسمالزبون', 'الزبون', 'name', 'fullname', 'customer', 'customername', 'subscriber', 'comment1'],
  first: ['firstname', 'الاسمالاول'],
  last: ['lastname', 'الكنيه', 'العائله', 'الاسمالاخير', 'اسمالعائله'],
  phone: ['الهاتف', 'الموبايل', 'الجوال', 'رقمالهاتف', 'رقمالموبايل', 'الرقم', 'واتساب', 'phone', 'mobile', 'tel', 'telephone', 'phonenumber', 'cell'],
  username: ['اسمالمستخدم', 'المستخدم', 'اليوزر', 'username', 'user', 'login', 'pppoe', 'pppoeuser', 'account'],
  plan: ['الباقهالحاليه', 'currentprofile', 'الباقه', 'الخطه', 'السرعه', 'profile', 'profilename', 'group', 'groupname', 'plan', 'package', 'service', 'speed', 'actualprofile'],
  price: ['السعر', 'سعرالشهر', 'السعرالشهري', 'الاشتراك', 'price', 'monthly', 'fee', 'amount', 'cost'],
  currency: ['العمله', 'currency'],
  months: ['المده', 'عددالاشهر', 'اشهر', 'months', 'duration'],
  start: ['تاريخالبدايه', 'البدايه', 'تاريخالاشتراك', 'start', 'startdate', 'created', 'createdat', 'activation', 'activationdate', 'since'],
  paidUntil: ['مدفوعلحد', 'مدفوعلغايه', 'ينتهي', 'تاريخالانتهاء', 'الانتهاء', 'صالحلغايه', 'expiration', 'expiry', 'expires', 'expire', 'expiredate', 'expirydate', 'expirationdate', 'enddate', 'end', 'validuntil', 'until', 'paiduntil'],
  ip: ['ip', 'ipaddress', 'framedipaddress', 'framedip', 'staticip', 'العنوانip', 'الايبي'],
  device: ['الجهاز', 'الراوتر', 'mac', 'macaddress', 'callingstationid', 'device', 'router', 'cpe'],
  location: ['العنوان', 'المنطقه', 'البرج', 'الموقع', 'address', 'location', 'tower', 'area', 'nas', 'nasname'],
  notes: ['ملاحظات', 'ملاحظه', 'notes', 'note', 'comment', 'comments'],
  stopped: ['الحاله', 'status', 'state', 'disabled', 'enabled', 'active'],
};
const LOOKUP = new Map<string, string>();
for (const [k, list] of Object.entries(KEYS)) for (const h of list) LOOKUP.set(norm(h), k);
// إذا العنوان مش حرفياً من القائمة («الباقة الحالية»، «سعر الشهر بالدولار»، «الاسم الأخير»...): منفتّش على كلمة جوّاته
const PARTS: [string, string[]][] = [
  ['paidUntil', ['انتهاء', 'ينتهي', 'مدفوعل', 'صالحل', 'expir', 'until']],
  ['start', ['بدايه', 'تاريخالاشتراك', 'start', 'activation']],
  ['username', ['اسمالمستخدم', 'يوزر', 'username', 'login', 'pppoe']],
  ['last', ['اخير', 'كنيه', 'عائله', 'lastname']],
  ['first', ['الاسمالاول', 'firstname']],
  ['plan', ['باقه', 'الخطه', 'سرعه', 'profile', 'package', 'plan', 'speed']],
  ['currency', ['عمله', 'currency']],
  ['price', ['سعر', 'price', 'fee', 'amount']],
  ['phone', ['هاتف', 'موبايل', 'جوال', 'واتس', 'phone', 'mobile']],
  ['ip', ['ipثابت', 'ثابتip', 'عنوانip', 'ايبي', 'ipaddress', 'framedip', 'staticip']],
  ['device', ['جهاز', 'راوتر', 'mac']],
  ['location', ['عنوان', 'منطقه', 'برج', 'موقع', 'address', 'location', 'tower']],
  ['notes', ['ملاحظ', 'note', 'comment']],
  ['stopped', ['حاله', 'status']],
  ['name', ['اسمالمشترك', 'اسمالزبون', 'الاسم', 'name', 'customer', 'subscriber']],
];
// عمود مؤقت («سرعة مؤقتة حتى تاريخ» بملفات SAS) مش الباقة ولا تاريخ الانتهاء
const TEMP = /مؤقت|temp/;

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** تاريخ من خانة Excel (رقم تسلسلي) أو نص: 2027-01-31، 31/01/2027، Jan 31 2027 00:00:00، 2027-01-31T10:00Z */
export function parseImportDate(v: unknown): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v === 'number' && v > 20000 && v < 80000) return iso(new Date(Math.round((v - 25569) * 86400000) + new Date().getTimezoneOffset() * 60000));
  const t = String(v).trim().replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
  if (!t || /^(never|unlimited|دائم|بلا|0)$/i.test(t)) return undefined;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${pad(+m[2]!)}-${pad(+m[3]!)}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(t);
  if (m) return `${m[3]}-${pad(+m[2]!)}-${pad(+m[1]!)}`; // يوم/شهر/سنة (متل سوريا)
  const ms = Date.parse(t);
  return Number.isNaN(ms) ? undefined : iso(new Date(ms));
}

const truthyStopped = (v: string) => /^(disabled|disable|inactive|suspended|blocked|stopped|expired|موقوف|مفصول|معطل|متوقف|منتهي)$/i.test(v.trim().replace(/[\u064B-\u0652\u0640]/g, ''));

/** صفوف الملف ← مشتركين. بيرجّع الصفوف الصالحة، والأعمدة اللي انعرفت، والمشاكل (سطر بسطر). */
export function parseNetSubRows(
  rows: Record<string, string | number>[],
  opts: { planCol?: string; planAll?: string } = {},
): { rows: NetSubImportRow[]; columns: Record<string, string>; problems: string[]; headers: string[] } {
  const columns: Record<string, string> = {};
  const headers = new Set(rows.flatMap((r) => Object.keys(r)));
  // الحرفي أول، وبعدين اللي فيه الكلمة (فعمود «الاسم» ما بياخد مكانه «اسم المستخدم» مثلاً)
  for (const h of headers) {
    const k = LOOKUP.get(norm(h));
    if (k && !Object.values(columns).includes(k)) columns[h] = k;
  }
  // كل حقل بياخد العمود اللي فيه أقوى كلمة إلو («الباقة» قبل «السرعة»)، مش أول عمود بالملف
  for (const [k, words] of PARTS) {
    if (Object.values(columns).includes(k)) continue;
    for (const w of words) {
      const h = [...headers].find((x) => !columns[x] && !TEMP.test(norm(x)) && norm(x).includes(w));
      if (h) {
        columns[h] = k;
        break;
      }
    }
  }
  // الزبون اختار عمود الباقة بإيدو (ما انعرف لحالو)
  if (opts.planCol && headers.has(opts.planCol)) {
    for (const h of Object.keys(columns)) if (columns[h] === 'plan') delete columns[h];
    columns[opts.planCol] = 'plan';
  }
  const out: NetSubImportRow[] = [];
  const problems: string[] = [];
  rows.forEach((r, i) => {
    const get = (k: string): string => {
      const h = Object.keys(columns).find((x) => columns[x] === k);
      const v = h ? r[h] : undefined;
      return v === undefined || v === null ? '' : String(v).trim();
    };
    const raw = (k: string): unknown => {
      const h = Object.keys(columns).find((x) => columns[x] === k);
      return h ? r[h] : undefined;
    };
    const username = get('username');
    // MikroTik وغيره: الاسم غالباً بخانة «comment» إذا ما في عمود اسم
    const noNameCol = !Object.values(columns).some((k) => k === 'name' || k === 'first');
    const commentAsName = noNameCol && !!get('notes');
    const name = get('name') || [get('first'), get('last')].filter(Boolean).join(' ') || (commentAsName ? get('notes') : '') || username;
    if (!name) return;
    const plan = get('plan') || (opts.planAll ?? '').trim();
    if (!plan) {
      problems.push(`السطر ${i + 2} (${name}): ما في باقة`);
      return;
    }
    const status = get('stopped');
    const enabledCol = Object.keys(columns).find((h) => columns[h] === 'stopped');
    // عمود «disabled»: نعم = موقوف؛ «enabled/active»: لا = موقوف؛ «الحالة/status»: كلمات متل موقوف/disabled
    const colName = enabledCol ? norm(enabledCol) : '';
    const yes = /^(yes|true|1|نعم|y)$/i.test(status);
    const no = /^(no|false|0|لا|n)$/i.test(status);
    const stopped = !!status && (colName === 'disabled' ? yes : colName === 'enabled' || colName === 'active' ? no : truthyStopped(status));
    const months = Number(get('months')) || undefined;
    const row: NetSubImportRow = {
      name,
      plan,
      ...(get('phone') ? { phone: get('phone') } : {}),
      ...(get('price') ? { price: get('price').replace(/[,،\s]/g, '').replace('٫', '.') } : {}),
      ...(get('currency') ? { currency: get('currency') } : {}),
      ...(months && months > 0 && months <= 24 ? { months: Math.round(months) } : {}),
      ...(parseImportDate(raw('start')) ? { start: parseImportDate(raw('start')) } : {}),
      ...(parseImportDate(raw('paidUntil')) ? { paidUntil: parseImportDate(raw('paidUntil')) } : {}),
      ...(username ? { username } : {}),
      ...(get('ip') ? { ip: get('ip') } : {}),
      ...(get('device') ? { device: get('device') } : {}),
      ...(get('location') ? { location: get('location') } : {}),
      ...(get('notes') && !commentAsName ? { notes: get('notes') } : {}),
      ...(stopped ? { stopped: true } : {}),
    };
    out.push(row);
  });
  return { rows: out.slice(0, 10_000), columns, problems, headers: [...headers] };
}
