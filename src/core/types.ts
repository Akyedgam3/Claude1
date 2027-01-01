import type { Currency } from './money';

export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export interface Account {
  id: string; // رمز الحساب، مثلاً "1101"
  name: string;
  type: AccountType;
  parentId: string | null;
  isGroup: boolean; // حساب تجميعي (لا يُرحَّل عليه مباشرة)
  currency: string | null; // عملة ثابتة للحساب، أو null لأي عملة
  archived?: boolean;
  /** حساب خاص (صندوق المورد): ما بيبين إلا للي معه صلاحية «المواد المخفية». */
  hidden?: boolean;
  /** «رصيد الشحن»: المصاري اللي عند موزّعين الرصيد (بيزيد بالشراء وبينقص برأس مال كل شحنة بالمبلغ) */
  topup?: boolean;
}

export type RateKind = 'official' | 'market';

export interface ExchangeRate {
  date: string; // YYYY-MM-DD
  currency: string;
  kind: RateKind;
  rate: number; // كم وحدة من العملة الأساسية تساوي وحدة واحدة
  /** انسجّل لحالو من سعر لوحة الإدارة (مش يدوي). */
  auto?: boolean;
}

export interface Tax {
  id: string;
  name: string;
  percent: number; // النسبة المئوية، مثلاً 5 تعني 5%
  accountId: string; // حساب الضريبة المستحقة
  active: boolean;
}

export interface JournalLine {
  accountId: string;
  currency: string;
  rate: number; // سعر الصرف المستخدم وقت الحركة
  debit: number; // بأصغر وحدة من عملة السطر
  credit: number;
  baseDebit: number; // المقابل بالعملة الأساسية
  baseCredit: number;
  memo?: string;
  costCenter?: string;
  partyId?: string; // العميل/المورد المرتبط بالسطر (لكشوف الحساب والذمم)
}

export interface JournalEntry {
  id: string;
  number: number; // رقم القيد التسلسلي
  date: string;
  memo: string;
  lines: JournalLine[];
  source?: { type: string; id: string }; // المستند الذي ولّد القيد (فاتورة، سند...)
  voidOf?: string; // إن كان قيداً عكسياً لإلغاء قيد آخر
  /** دفعة انقبضت من جوّا فاتورة: بتسدّ قيد هالفاتورة أول (والباقي على الأقدم) */
  appliesTo?: string;
  /** سند بيسدّ كذا فاتورة: لكل فاتورة (قيدها) المبلغ اللي بينسدّ منها (بأصغر وحدة بعملة السند)، والباقي على الأقدم */
  applies?: { entryId: string; amount: number }[];
  createdAt: string;
  createdBy: string;
}

// ───────────── الشركة والإعدادات ─────────────

import type { MoreActivity } from './activity-ids';

/** نوع النشاط يحدد الوحدات الظاهرة في البرنامج وقالب دليل الحسابات. */
/** أنواع مواد الشحن. */
export type TopupKind = 'balance' | 'game' | 'app' | 'crypto';

export type Activity =
  | 'general'
  | 'auto'
  | 'supermarket'
  | 'pharmacy'
  | 'restaurant'
  | 'clothing'
  | 'mobile'
  | 'building'
  | 'butcher'
  | 'bakery'
  | 'sweets'
  | 'wholesale'
  | 'clinic'
  | 'tailor'
  | 'gypsum'
  | 'customs'
  | 'stone'
  | 'poultry'
  | 'printshop'
  | 'pharmacydealers'
  | 'pharmawarehouse'
  | 'weddinghall'
  | 'solar'
  | 'foodstuff'
  | 'electrical'
  | 'perfumes'
  | 'woodmill'
  | 'hauling'
  | 'cafe'
  | 'roastery'
  | 'gold'
  | 'optics'
  | 'books'
  | 'toys'
  | 'baby'
  | 'gym'
  | 'furniture'
  | 'appliances'
  | 'fuel'
  | 'fish'
  | 'flowers'
  | 'hardware'
  | 'paints'
  | 'travel'
  | 'realestate'
  | 'rental'
  | 'bikes'
  | 'pets'
  | 'agri'
  | 'grains'
  | 'dairy'
  | 'catering'
  | 'hotel'
  | 'carwash'
  | 'tobacco'
  | 'exchange'
  | 'cleaning'
  | 'watches'
  | 'cosmetics'
  | 'water'
  | 'school'
  | 'contractor'
  | 'mobile-accessories'
  | MoreActivity;

export type Paper = 'a4' | 'a5' | 'a6' | '80mm' | '58mm';

export interface PrintSettings {
  /** فاتورة الشراء: خصم آخر الفاتورة = ربح («الخصم المكتسب») بدل ما ينزل من كلفة المواد؛ خصم السطر بيضل على المادة */
  purchaseDiscountIncome?: boolean;
  logo?: string; // data URL (صغير)
  /** ما تطبع خيارات الصنف (اللون، الحجم، الوزن...) تحت اسمه بالفاتورة */
  hideAttributes?: boolean;
  header?: string; // سطر إضافي تحت اسم الشركة
  footer?: string; // نص أسفل الفاتورة
  showUsdEquivalent?: boolean; // إظهار المقابل بالدولار
  /** الإيصال الحراري على ورق الطابعة نفسه (بدون طول محسوب): لطابعات تعريفها بيقطّع الإيصال قطع صغيرة فاضية */
  thermalRoll?: boolean;
  /** الإيصال الحراري مباشرة للطابعة (ESC/POS + قص) بلا مقاس ورق بالتعريف: auto = إذا اسم الطابعة طابعة كاشير معروفة */
  thermalDirect?: 'auto' | 'on' | 'off';
  /** درج النقود المشبوك بطابعة الإيصالات: button = زر «فتح الدرج» بنقطة البيع (الافتراضي)، cash = وبيفتح لحالو مع كل بيعة نقدي، off = ما في درج */
  drawer?: 'button' | 'cash' | 'off';
  showAmountInWords?: boolean; // التفقيط
  invoicePaper?: Paper;
  receiptPaper?: Paper;
  copies?: number;
  printers?: Partial<Record<'invoice' | 'receipt' | 'kitchen' | 'label', string>>;
  template?: 'modern' | 'classic' | 'minimal'; // تصميم الفاتورة
  color?: string; // لون الشركة في الفواتير (#rrggbb)
  showQr?: boolean; // رمز QR بملخص الفاتورة (افتراضياً نعم)
  /** بدل ملخص الفاتورة: رابط واتساب/موقع/فيسبوك أو رقم هاتف (بيصير رابط واتساب). */
  qrLink?: string;
  qrCaption?: string; // كلمة تحت الـQR («تواصل معنا عالواتساب»)
  /** رموز QR إضافية (واتساب، شام كاش، رقم محفظة، صفحة...) بتنطبع جنب بعض أسفل الفاتورة والإيصال. */
  extraQrs?: { label?: string; value: string; kind?: 'whatsapp' | 'link' | 'text' }[];
  /** خلي الفاتورة صفحة وحدة: بيصغّر الخط والفراغات شوي إذا كانت رح تفيض لصفحة تانية (افتراضياً نعم) */
  fitOnePage?: boolean;
  showStamp?: boolean; // ختم مدفوعة / آجل / ملغاة (افتراضياً نعم)
  /** فاتورة مضغوطة: أسطر ورأس أصغر لحتى تساع بنود أكتر بالصفحة (افتراضياً تلقائي فوق 14 بند؛ false = أبداً) */
  compactLines?: boolean;
  hideQtyTotal?: boolean; // بدون سطر «مجموع الكمية»
  hideLineDetails?: boolean; // بدون التفاصيل تحت الصنف (الماركة، الدفعة، الملاحظة...)
  showSignatures?: boolean; // خانات التوقيع
  terms?: string; // الشروط والأحكام أسفل الفاتورة
  showPreviousBalance?: boolean;
  /** بدون سطر «سعر الصرف» تحت الفاتورة المطبوعة لما تكون بعملة غير الأساسية */
  hideRate?: boolean; // الحساب السابق والرصيد بعد الفاتورة (افتراضياً نعم)
  /** عمود «سعر المستهلك» بفاتورة المبيع وعرض السعر (للجملة: المحل بيعرف بقديش يبيع) */
  showConsumerPrice?: boolean;
  /** عمود صور المواد بالفاتورة المطبوعة (لازم «صور المواد» مفعّلة بالإعدادات). */
  showItemImages?: boolean;
  /** سعر المادة بفاتورة المبيع = آخر سعر بعناها لهالزبون (إذا في)، بدل سعر بطاقة المادة */
  lastPriceSale?: boolean;
  /** سعر المادة بفاتورة الشراء = آخر سعر اشتريناها من هالمورد (إذا في)، بدل آخر سعر شراء عام */
  lastPricePurchase?: boolean;
  /** بعد حفظ فاتورة مبيع لزبون إلو رقم: بيفتح الواتساب برسالة الفاتورة (الحساب السابق والباقي) */
  autoWhatsApp?: boolean;
  /** ربح المحل على سعر المستهلك (%): المادة بدون سعر مستهلك = سعرها بالفاتورة (بعد الخصم) + هالنسبة. بدونها = سعر المفرق. */
  consumerMarkup?: number;
  /** عنوان فاتورة المبيع المطبوعة بدل «فاتورة مبيع» (شحنة، فاتورة...). */
  saleTitle?: string;
  /** بدون عنوان على فاتورة المبيع (بس الرقم). */
  hideSaleTitle?: boolean;
  showInvoiceProfit?: boolean; // ربح كل فاتورة بسجل الفواتير وعرض الفاتورة، لأصحاب صلاحية التكلفة (افتراضياً نعم)
  profitWhileSelling?: boolean; // مربع الربح وقت كتابة الفاتورة (افتراضياً لا)
  receipt?: ReceiptSettings; // تصميم الإيصال الحراري (80/58mm)
}

/** تصميم الإيصال الحراري: كل خانة إلها مفتاح إظهار/إخفاء، والافتراضي إظهار. */
export interface ReceiptSettings {
  logo?: 'none' | 'small' | 'banner'; // بانر = الشعار بعرض الورقة متل المطاعم
  showName?: boolean;
  showContact?: boolean; // العنوان والهاتف
  header?: string; // أسطر تحت الاسم
  title?: string; // بدل «فاتورة مبيع»
  showNumber?: boolean;
  showDate?: boolean;
  showTime?: boolean;
  showTable?: boolean;
  showOrderType?: boolean; // سفري / توصيل
  showCaptain?: boolean;
  showGuests?: boolean;
  showCashier?: boolean;
  showCustomer?: boolean;
  showPrice?: boolean; // عمود سعر الوحدة
  grid?: boolean; // جدول بخطوط متل الإيصالات الكلاسيكية
  fontSize?: 'sm' | 'md' | 'lg';
  /** عرض الطباعة الفعلي بالمليمتر لورق 80mm (أغلب الطابعات بتطبع 72mm بس، والزيادة بتنقص من الطرف) */
  width80?: number;
  /** نفسه لورق 58mm */
  width58?: number;
  contactLabel?: string; // «للتوصيات والاستفسار»
  contactPhone?: string;
  thanks?: string; // «نشكر لكم زيارتكم»
  footer?: string; // نص حر بالآخر
  showQr?: boolean; // افتراضياً لا
  showExtraQrs?: boolean; // رموز QR الإضافية (افتراضياً نعم إذا في)
  displayWelcome?: string; // رسالة شاشة الزبون وقت ما في طلب
  showConsumer?: boolean; // عمود سعر المستهلك (إذا مفعّل من إعدادات الطباعة)
  showLineDiscount?: boolean; // خصم السطر تحت الصنف
  showCode?: boolean; // رمز المادة تحت الاسم (افتراضياً لا)
  showPaid?: boolean; // المقبوض والباقي والحساب السابق
  showWords?: boolean; // المبلغ كتابة (افتراضياً لا)
  align?: 'center' | 'right'; // رأس الإيصال بالنص أو عاليمين
  titleStyle?: 'plain' | 'box' | 'dark'; // شكل عنوان الإيصال والصافي
  /** ترتيب الأصناف: أعمدة، أو الاسم بسطر وتحته الأرقام (أوسع)، أو تلقائي (بسطر لحالو إذا في عمود مستهلك) */
  layout?: 'auto' | 'columns' | 'stacked';
  hideDecimals?: boolean; // 1,130 بدل 1,130.00 (إذا الكسور أصفار)
  showQtyTotal?: boolean; // سطر «مجموع الكمية»
  showHeaderRow?: boolean; // عناوين الأعمدة (الصنف، الكمية...)
  boldNumbers?: boolean; // أرقام الأسطر عريضة (أوضح عالطابعات الضعيفة)
}

/** إعدادات باركود الميزان (مواد الوزن): 2 + رمز المادة + الوزن/السعر + رقم تحقق. */
export interface ScaleSettings {
  prefix: string; // مثلاً "21"
  itemDigits: number; // عدد خانات رمز المادة
  valueDigits: number; // عدد خانات القيمة
  valueType: 'weight' | 'price';
  valueDecimals: number; // 3 للوزن بالغرام ← كيلو
}

export interface CompanyInfo {
  name: string;
  /** نص رسالة تذكير الدين عالواتساب (فيه {الاسم} {المبلغ} {المحل} {الموعد})؛ فاضي = النص الافتراضي */
  reminderText?: string;
  /** المطالبة التلقائية بالديون: أيام الأسبوع (0 = الأحد) والساعة */
  collectPlan?: CollectPlan;
  activity?: Activity;
  baseCurrency: string;
  fiscalYearStart: string; // MM-DD
  /** السجل التجاري (قبل 1.2.76 كانت الخانة «الرقم الضريبي / السجل التجاري») */
  taxNumber?: string;
  /** الرقم الضريبي للمحل: بينطبع على الفواتير */
  vatNumber?: string;
  address?: string;
  phone?: string;
  /** سعر الصرف التلقائي من وزن (افتراضياً نعم). */
  autoRates?: boolean;
  lockedUntil?: string; // لا تُقبل أي حركة بتاريخ أقدم أو يساوي هذا التاريخ (فترة مقفلة)
  allowNegativeStock?: boolean;
  /** أكبر خصم (%) على الفاتورة للموظفين (المالك بلا حد). فاضي = بلا حد */
  maxDiscountPct?: number;
  /** حفظ سعر البيع على المادة لما البائع يكتب سعر لمادة بلا سعر بالفاتورة (الافتراضي: مفعّل). */
  autoPriceFromSale?: boolean;
  /** عمولات المسوّقين القديمة انصحّحت لتصير من ربح الفاتورة (fixCommissionsOnce) */
  commissionsFromProfit?: boolean;
  /** عمولات «من الربح» انصحّحت لتلحق تصحيح التكاليف (syncCommissionsOnce) */
  commissionsCostSynced?: boolean;
  print?: PrintSettings;
  scale?: ScaleSettings;
  customize?: ActivityCustomization;
  /** نسب الربح المقترحة عند إدخال البضاعة: سعر الصيدلية وسعر المورّد من سعر الشراء. */
  pricing?: { retailMargin?: number; dealerMargin?: number };
  /** أسماء الصالات (صالة أفراح). */
  halls?: string[];
  /** صالة أفراح: بلا خانة الزبون بالحجز (قديم، صار ضمن hallHidden). */
  hallNoCustomer?: boolean;
  /** صالة أفراح: خانات الحجز المخفية (بيختارها صاحب الصالة). */
  hallHidden?: string[];
  /** البيع والشراء على النشرات: حسم الشراء والمعلمين وزيادة الزبون العادي %. */
  listPricing?: { buyDiscount: number; masterDiscount: number; retailMarkup: number; brands?: Record<string, number> };
  /** قوائم أسعار المحل (من 1.2.94): «نص جملة» = سعر الشراء + 15%... بتنختار للزبون أو وقت الفاتورة. */
  priceLists?: PriceListDef[];
  /** عرض الليرة السورية بالعملة القديمة (بالأصفار): المبالغ نفسها، بس بتنعرض وبتنكتب ×100 وبدون كسور. الافتراضي: الجديدة. */
  oldLira?: boolean;
  /** المصاريف الثابتة (2.0.1): إيجار، كهربا، رواتب... كل شهر، بتنسجّل بكبسة كسند دفع. */
  recurring?: RecurringExpense[];
  /** صور المواد: لما تتفعّل بتطلع خانة الصورة ببطاقة المادة، والصور بقائمة اختيار المواد ونقطة البيع والمطعم والمواد. */
  itemImages?: boolean;
  /** منع الرصيد السالب للصناديق: البرنامج بيرفض أي عملية بتطلّع من الصندوق كاش أكتر من الموجود (البنك مستثنى). */
  noNegativeCash?: boolean;
}

/** مصروف ثابت بيتكرر كل شهر. الدفع = سند دفع على حساب المصروف (مصدره `rec:<id>:<YYYY-MM>:…`). */
export interface RecurringExpense {
  id: string;
  name: string;
  /** المبلغ المعتاد بأصغر وحدة من العملة */
  amount: number;
  currency: string;
  /** حساب المصروف (من دليل الحسابات) */
  accountId: string;
  /** يوم الاستحقاق بالشهر (1–28) */
  day: number;
  archived?: boolean;
}

/** أساس قائمة الأسعار: سعر الشراء (الكلفة) أو أحد أسعار المادة. */
export type PriceBasis = 'cost' | 'retail' | 'wholesale' | 'bulk' | 'agent';

/** قائمة أسعار باسم بيختاره المحل: السعر = الأساس × (1 + النسبة/100). */
export interface PriceListDef {
  id: string;
  name: string;
  basis: PriceBasis;
  /** النسبة % (بالسالب = حسم من الأساس) */
  percent: number;
  archived?: boolean;
}

/** تخصيص النشاط من قبل المستخدم: تشغيل/إيقاف ميزات، وقوائم خاصة به. */
export interface ActivityCustomization {
  featuresOn?: string[]; // ميزات إضافية فوق ميزات النشاط
  featuresOff?: string[]; // ميزات النشاط التي لا يريدها
  categories?: string[]; // التصنيفات المقترحة (تحل محل قائمة النشاط)
  units?: string[]; // الوحدات المقترحة
  attributes?: string[]; // حقول إضافية للمادة (مقاس، لون، بلد المنشأ...)
  itemLabel?: string; // اسم المادة المفرد (قطعة، صنف، قماش...)
  itemsLabel?: string;
}

// ───────────── المستخدمون والصلاحيات ─────────────

export type Role = 'owner' | 'manager' | 'accountant' | 'cashier' | 'storekeeper' | 'technician' | 'viewer';

export interface User {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  extra?: string[]; // صلاحيات إضافية فوق الدور
  denied?: string[]; // صلاحيات محجوبة من الدور
  /** شاشات مخفية عن هالمستخدم (مفاتيح NAV)، فوق الصلاحيات: ما بتطلع بالقائمة ولا بالرئيسية وما بتنفتح. */
  hiddenScreens?: string[];
  active: boolean;
  /** صندوق المستخدم: مبيعاته وسنداته بتنزل فيه لحالها (ولغير المالك ما بيقدر يغيّره). */
  cashAccountId?: string;
  /** صناديق تانية بيقدر يقبض عليها الكاشير جنب صندوقه (شام كاش، بنك...)، بيحددها المالك. */
  payBoxes?: string[];
}

// ───────────── التجارة: العملاء والموردون، المواد، المستودعات، الفواتير ─────────────

export type PartyKind = 'customer' | 'supplier' | 'both';
/** نوع الزبون (شريحة السعر): مفرق، جملة، جملة الجملة، وكيل. special = «سعر خاص» القديم. */
export type PriceTier = 'retail' | 'wholesale' | 'bulk' | 'agent' | 'special';

export interface CollectPlan {
  days: number[];
  /** HH:MM بتوقيت الجهاز */
  time: string;
  filter: 'late' | 'all';
  /** ما منرجع نطالب نفس الشخص قبل هالعدد من الأيام */
  gapDays: number;
}

export interface Party {
  id: string;
  kind: PartyKind;
  name: string;
  phone?: string;
  /** رابط مجموعة واتساب (chat.whatsapp.com/…): المطالبة بتروح عالمجموعة بدل الرقم */
  waGroup?: string;
  address?: string;
  /** الرقم الضريبي للزبون أو المورد: بينطبع على فاتورته */
  vatNumber?: string;
  creditLimit?: number; // بأصغر وحدة من العملة الأساسية
  priceTier?: PriceTier;
  /** قائمة الأسعار تبعه (من 1.2.94): 'cost' (سعر الكلفة) أو معرّف قائمة من قوائم المحل؛ إذا موجودة بتغلب على priceTier. */
  priceList?: string;
  /** حسم خاص لهالزبون من سعر النشرة % (كهربائيات). */
  listDiscount?: number;
  notes?: string;
  measurements?: Record<string, string>; // قياسات الزبون (خياطة): اسم القياس ← القيمة
  debtDue?: string; // موعد السداد المتّفق عليه (قسم الديون)
  /** مهلة الدفع بالأيام (3، 7، 15...): كل فاتورة آجلة إلو بياخد تاريخ استحقاق = تاريخها + المهلة. */
  payDays?: number;
  /** مسوّق بيجيب زباين: نسبته % من كل فاتورة مبيع بتنعمل عن طريقه (بتنسجّل مصروف ودين إلو). */
  marketerRate?: number;
  /** قديم (1.2.71): العمولة صارت دايماً من ربح الفاتورة، والحقل بيضل للتوافق بس. */
  marketerBasis?: 'sales' | 'profit';
  /** طريقة عمولة المسوّق (من 1.2.91): % من الربح (الافتراضي)، % من إجمالي الفاتورة، أو مبلغ ثابت على كل فاتورة */
  commissionMode?: 'profit' | 'total' | 'fixed';
  /** المبلغ الثابت على كل فاتورة (بالعملة الأساسية، أصغر وحدة) */
  commissionFixed?: number;
  /** العمولة بس على المقبوض من الفاتورة (بتكبر كل ما الزبون يدفع)، مش على الفاتورة كلها */
  commissionOnPaid?: boolean;
  /** زباين ما بتنحسب عليهم عمولة: معرّف الزبون ← من أي تاريخ (فواتيره من هالتاريخ وبعد بدون عمولة) */
  commissionStops?: Record<string, string>;
  archived?: boolean;
}

/**
 * stock: مادة لها مخزون. service: خدمة بدون مخزون.
 * composite: صنف يُحضَّر عند البيع من مكوّنات (وجبة، مشروب) — يُنقص المكوّنات من المخزون.
 */
export type ItemKind = 'stock' | 'service' | 'composite';

export interface ItemUnit {
  name: string; // كرتونة، علبة، كيس...
  factor: number; // كم وحدة أساسية فيها
  price?: number; // سعر مبيع خاص بهذه الوحدة (بعملة سعر المادة)
  barcode?: string;
}

export interface RecipeLine {
  itemId: string;
  qty: number; // بالوحدة الأساسية للمكوّن، لكل وحدة واحدة من الصنف
}

export interface Item {
  id: string;
  code: string; // رمز داخلي
  name: string;
  kind: ItemKind;
  unit: string; // الوحدة الأساسية: قطعة، كيلو، لتر...
  units?: ItemUnit[]; // وحدات إضافية بمعامل تحويل
  barcode?: string;
  category?: string;
  brand?: string; // الماركة/المنشأ
  partNumber?: string; // رقم القطعة (OEM)
  compat?: string; // السيارات/الأجهزة المتوافقة
  location?: string; // مكان المادة في المحل/المستودع (قديم، لكل المستودعات)
  locations?: Record<string, string>; // مكان المادة (رف/ركن) لكل مستودع: معرّف المستودع ← المكان
  price: number; // سعر المبيع (مفرق) بأصغر وحدة من priceCurrency
  wholesalePrice?: number;
  /** سعر جملة الجملة. */
  bulkPrice?: number;
  /** سعر الوكيل. */
  agentPrice?: number;
  specialPrice?: number;
  /** سعر النشرة من الشركة (كهربائيات)، وحسم الشراء الخاص بالصنف %. */
  listPrice?: number;
  buyDiscount?: number;
  /** سعر المورّد المستقل (صيدلية مع موردين): المورّد بيبيع فيه، والصيدلية بتحاسبه بـ price. */
  dealerPrice?: number;
  /** مادة شحن (قسم «الشحن»): رصيد بالمبلغ، باقة ألعاب، بطاقة تطبيقات، أو عملة رقمية بالكمية. */
  topup?: TopupKind;
  /** سعر المستهلك (المطبوع عالعلبة / المقترح للبيع للناس)، بعملة السعر. بيطلع بالفاتورة إذا تفعّل «إظهار سعر المستهلك». */
  consumerPrice?: number;
  /** المطبعة: الزيادة اللي بتنطبع مع كل قطعة بالطول (سم)، متل 5 سم زوائد للفلكس. بتنضاف على المادة اللي بتنصرف من المخزون مش على حساب الزبون. */
  printExtra?: number;
  /** مادة خاصة بمورّد مستقل (مش من بضاعة الصيدلية): مخزونها وربحها إلو. */
  dealerId?: string;
  priceCurrency: string;
  minStock?: number;
  trackExpiry?: boolean; // دفعات وتواريخ صلاحية (صيدلية، مواد غذائية)
  /** مادة مخفية: ما بتبين إلا للي معه صلاحية «المواد المخفية» (مثلاً بضاعة المورّد عن حساب الصيدلية). */
  hidden?: boolean;
  /** مش للبيع (مواد أولية...): ما بتطلع بفاتورة المبيع ونقطة البيع والمطعم وعروض الأسعار. بتنشرى وبتدخل بالإنتاج عادي. */
  noSale?: boolean;
  /** جهاز مستعمل (قسم «الأجهزة المستعملة»): مادة لكل جهاز، ما بتطلع بالمواد ونقطة البيع وقوائم البيع. */
  used?: boolean;
  /** صورة المادة (data URL مضغوط صغير): بتطلع بقائمة اختيار المواد ونقطة البيع، واختيارياً بالفاتورة المطبوعة. بتتفعّل من الإعدادات. */
  image?: string;
  trackSerial?: boolean; // أرقام تسلسلية / IMEI (موبايلات وإلكترونيات)
  weighed?: boolean; // يُباع بالوزن عبر باركود الميزان
  recipe?: RecipeLine[]; // مكوّنات الصنف المركّب أو وصفة الإنتاج
  /** الوصفة انكتبت لكمية (مثلاً 100 مل أو 50 عبوة): للعرض بس، الكميات بـ recipe دايماً للوحدة الواحدة. */
  recipeYield?: number;
  group?: string; // موديل يجمع المقاسات والألوان (ألبسة)
  attributes?: Record<string, string>; // مقاس، لون، مادة فعالة، شكل صيدلاني...
  warrantyMonths?: number;
  archived?: boolean;
}

export interface Warehouse {
  id: string;
  name: string;
  /** مستودع خارج القطر: اسم البلد (تركيا، لبنان...) */
  country?: string;
  /** «بضاعة بالطريق»: الشحنات اللي طلعت من الخارج وما وصلت */
  transit?: boolean;
}

export interface Batch {
  batch: string;
  expiry?: string; // YYYY-MM-DD
  warehouseId: string;
  qty: number;
}

/** ملف Excel انستورد للمواد: شو المواد الجديدة اللي عملها وعملية «بضاعة أول المدة» تبعو. */
export interface ItemImport {
  id: string;
  /** اسم الملف */
  name: string;
  date: string;
  at: string;
  by?: string;
  /** المواد اللي انعملت جديدة من هالملف (مش اللي تحدّثت) */
  itemIds: string[];
  /** كم مادة تحدّثت أسعارها */
  updated?: number;
  /** عملية «بضاعة أول المدة» اللي سجّلت كميات الملف */
  adjustmentId?: string;
  /** انحذف الملف (الكميات انلغت والمواد انحذفت) */
  undone?: { at: string; by?: string; removed: number; kept: number };
}

/** مواد انضافت دفعة وحدة (استيراد Excel قبل ما ينحفظ اسم الملف): بتنعرف من السجل لحالها. */
export interface ItemBatch {
  itemIds: string[];
  /** «بضاعة أول المدة» اللي إجت مباشرة بعد الدفعة (كميات الملف) */
  adjustmentId?: string;
  open?: boolean;
}

export interface StockLevel {
  qty: Record<string, number>; // الكمية في كل مستودع (بالوحدة الأساسية)
  totalQty: number;
  value: number; // قيمة المخزون بالعملة الأساسية (للتكلفة الوسطية)
  lastCost: number; // آخر تكلفة للوحدة بالعملة الأساسية
  /** آخر سعر شراء للوحدة الأساسية بعملته الأصلية (حتى ما يتغيّر عالشاشة مع سعر الصرف) */
  lastPrice?: UnitPrice;
  batches?: Record<string, Batch>; // المفتاح: مستودع|دفعة
  serials?: Record<string, string>; // الرقم التسلسلي ← المستودع
}

export type InvoiceKind = 'sale' | 'purchase' | 'sale_return' | 'purchase_return';

/** كمية مسحوبة من دفعة معيّنة (تُحسب عند الترحيل لتُعكس بدقة عند الإلغاء). */
export interface BatchMove {
  batch: string;
  expiry?: string;
  qty: number; // بالوحدة الأساسية
}

export interface ComponentMove {
  itemId: string;
  qty: number; // بالوحدة الأساسية للمكوّن
  cost: number; // بالعملة الأساسية
  batches?: BatchMove[]; // دفعات المكوّن (للمكوّنات ذات الصلاحية)
}

export interface InvoiceLine {
  itemId: string | null; // null = خدمة/أجور بدون مادة
  description: string;
  qty: number; // بالوحدة المختارة
  unit?: string; // اسم الوحدة إن لم تكن الأساسية
  factor?: number; // معامل التحويل للوحدة الأساسية (1 افتراضياً)
  price: number; // سعر الوحدة المختارة بأصغر وحدة من عملة الفاتورة
  /** الخصم انكتب نسبة: بالتعديل بيرجع «5%» وبيتحسب من جديد مع الكمية والسعر */
  discountPct?: number;
  discount: number; // خصم السطر بأصغر وحدة
  cost?: number; // تكلفة السطر بالعملة الأساسية (تُحسب عند الترحيل)
  /** شراء مادة رصيدها بالسالب (انباعت قبل ما تنشرى): فرق تكلفة القطع اللي انباعت قبل، بيروح على تكلفة البضاعة المباعة. */
  shortfall?: number;
  batches?: BatchMove[];
  serials?: string[];
  components?: ComponentMove[]; // للأصناف المركّبة
  note?: string;
  /** خيارات الصنف بهالسطر (اللون، الوزن، الحجم...): بتنطبع تحت اسمه بالفاتورة. */
  attributes?: Record<string, string>;
  /** وزنات على دفعات (قفص قفص): الكمية = مجموع الوزنات − وزن الفارغ. */
  weighing?: Weighing;
  /** تفصيل تكلفة القطعة بفاتورة الشراء (المعمل + الشحن + الضريبة + الجمارك = السعر). */
  costParts?: CostParts;
  /** حصة السطر من التكاليف الإضافية بفاتورة الشراء (بالعملة الأساسية)، وهي ضمن cost */
  extra?: number;
  /**
   * سطر خدمة بالمبيع إلو رأس مال مكتوب باليد (قطعة صيانة من برّا، شحن رصيد بالمبلغ): cost = رأس المال بالعملة الأساسية،
   * وهاد الحساب اللي طلع منه (صندوق، أو «رصيد الشحن») دائن فيه بدل المخزون.
   */
  outFrom?: string;
  /** رأس المال متل ما انكتب بعملة الفاتورة (للتعديل) */
  outCost?: number;
  /** رأس المال على حساب هالمورد (outFrom = الموردين) */
  outParty?: string;
  /** شراء بلا مادة مخزون: الحساب (أصل ثابت أو مصروف)، بدونه «مصاريف متنوعة» */
  accountId?: string;
}

/**
 * تكلفة إضافية على فاتورة شراء (نقل، شحن، جمركة...): بتنوزّع على المواد حسب القيمة أو الكمية
 * وبتدخل بتكلفتها، وبتندفع من صندوق، أو بتصير على المورد نفسه، أو على جهة تانية (شركة شحن، مخلّص).
 */
export interface ExtraCost {
  amount: number; // بأصغر وحدة من عملة الفاتورة
  split: 'value' | 'qty';
  pay: 'cash' | 'supplier' | 'party';
  cashAccountId?: string;
  partyId?: string;
  /** فاتورة المبيع: حساب المصروف (مصاريف نقل...). بالشراء التكلفة بتدخل بالمخزون. */
  accountId?: string;
  memo?: string;
}

export interface CostParts {
  factory: number;
  shipping: number;
  tax: number;
  customs: number;
  /** مصاريف تانية (تنزيل، نقل داخلي، تخليص...) */
  other?: number;
}

/** وزن على دفعات متل ما بيوزن موزع الفروج: كل وزنة لحال، وزن الأقفاص الفاضية بينطرح، وعدد الطيور والنافق. */
export interface Weighing {
  weights: number[];
  tare?: number; // وزن الأقفاص/الصناديق الفاضية (مجموع)
  boxes?: number; // عدد الأقفاص
  count?: number; // عدد الطيور
  dead?: number; // النافق (ما بينحسب)
}

/** تسعيرة يوم: سعر المستهلك والجملة لكل صنف، محفوظة لنشوف تاريخ الأسعار. */
export interface PriceBoard {
  date: string;
  prices: Record<string, { price: number; wholesale?: number }>;
  by: string;
  at: string;
}

export interface Invoice {
  id: string;
  /** فاتورة شراء: خصم آخر الفاتورة راح لهالحساب (إيراد) بدل كلفة المواد */
  discountTo?: string;
  kind: InvoiceKind;
  number: number;
  date: string;
  partyId: string | null; // null = زبون نقدي
  currency: string;
  rate: number;
  warehouseId: string;
  lines: InvoiceLine[];
  discount: number; // خصم على الفاتورة
  taxIds: string[];
  taxLines: { taxId: string; amount: number }[];
  subtotal: number;
  taxTotal: number;
  total: number;
  paid: number; // المدفوع نقداً عند الفاتورة
  cashAccountId: string;
  /** أجزاء من المدفوع من صناديق تانية (شام كاش...)؛ الباقي من cashAccountId */
  split?: { cashAccountId: string; amount: number; boxCurrency?: string; boxAmount?: number; boxRate?: number }[]; // amount بعملة الفاتورة، وboxAmount بعملة الصندوق إذا غير
  salesman?: string;
  /** الرقم الضريبي للزبون/المورد على هالفاتورة (بينكتب بالفاتورة، وبيتعبّى من بطاقته) */
  vatNumber?: string;
  /** المسوّق اللي جاب الزبون (ما بيطلع بالفاتورة المطبوعة). */
  marketerId?: string;
  /** رقم الورقة/الإيصال اليدوي أو رقم فاتورة المورد (مرجع للبحث) */
  ref?: string;
  /** تاريخ الاستحقاق للباقي (من مهلة الزبون/المورد أو مكتوب بالفاتورة). */
  dueDate?: string;
  notes?: string;
  /** تكاليف إضافية (فواتير الشراء) */
  extras?: ExtraCost[];
  source?: { type: string; id: string };
  /** فاتورة معدّلة: رقم (id) الفاتورة الملغاة اللي حلّت محلها (بنفس الرقم). */
  replaces?: string;
  entryId: string;
  voidEntryId?: string;
  /** انحذفت لأنها انعملت بالغلط (إلغاء بتاريخها، وبتختفي من السجل). */
  deleted?: boolean;
  createdAt: string;
  createdBy: string;
}

// ───────────── عمليات المخزون ─────────────

export type AdjustmentKind = 'opening' | 'count' | 'damage' | 'consumption' | 'revalue';

/** سعر وحدة بعملته (بأصغر وحدة، وممكن كسور). */
export interface UnitPrice {
  amount: number;
  currency: string;
}

export interface AdjustmentLine {
  itemId: string;
  qty: number; // فرق الكمية بالوحدة الأساسية (موجب = زيادة)
  cost: number; // فرق القيمة بالعملة الأساسية (بنفس الإشارة)
  shortfall?: number; // إدخال على رصيد سالب: فرق تكلفة اللي انباع قبل (على تكلفة البضاعة المباعة)
  /** «تعديل سعر الشراء» (revalue): سعر الشراء الجديد للوحدة (بيصير آخر سعر شراء، والكمية ما بتتغيّر) */
  unitCost?: number;
  /** نفس سعر الشراء بالعملة اللي انكتب فيها (عملة المادة) */
  unitPrice?: UnitPrice;
  batch?: string;
  expiry?: string;
  serials?: string[];
}

export interface StockAdjustment {
  id: string;
  number: number;
  kind: AdjustmentKind;
  date: string;
  warehouseId: string;
  lines: AdjustmentLine[];
  memo: string;
  entryId?: string;
  createdBy: string;
  /** وقت التسجيل (من 1.2.72): لترتيب الحركات بنفس اليوم */
  createdAt?: string;
  /** هالعملية بتلغي عملية تانية (نفس الكميات والقيمة بالعكس) */
  voidOf?: string;
  /** ترتيبها بين القيود إذا ما إلها قيد (تعديل سعر شراء بدون فرق قيمة) */
  seq?: number;
}

export interface StockTransfer {
  id: string;
  number: number;
  date: string;
  from: string;
  to: string;
  lines: { itemId: string; qty: number; batches?: BatchMove[]; serials?: string[] }[];
  memo: string;
  createdBy: string;
  /** شحنة بالطريق: المستودع اللي رايحة عليه (لما توصل) */
  dest?: string;
  /** وصول شحنة: معرّف تحويل الشحن */
  arrivalOf?: string;
  /** إلغاء التحويل: البضاعة رجعت للمستودع الأصلي بهالتاريخ، ومين لغاه. */
  voided?: { date: string; by: string };
}

/** تصنيع: تحويل مواد أولية إلى منتج جاهز (مخبز، حلويات). */
/** سجلات بتنحذف نهائياً إذا ما انستعملت بأي حركة */
export type DeletableKind = 'employee' | 'partner' | 'warehouse' | 'vehicle' | 'user' | 'item';

export interface Production {
  id: string;
  number: number;
  date: string;
  warehouseId: string;
  outputs: { itemId: string; qty: number; cost: number; batch?: string; expiry?: string }[];
  inputs: { itemId: string; qty: number; cost: number; batches?: BatchMove[] }[];
  memo: string;
  createdBy: string;
  createdAt?: string;
  /** ترتيبها بين القيود يوم ما انعملت (لتصحيح التكاليف بنفس اليوم) */
  seq?: number;
  /** انلغت (المواد الأولية رجعت والمنتج طلع من المخزون) */
  voided?: { date: string; by: string };
  /** تعديل لعملية قديمة (بتاخد رقمها، والقديمة بتنخفى من القائمة) */
  replaces?: string;
  /** تكاليف غير مخزنية (كهربا، أجار، أجور) بتنضاف لتكلفة المنتج؛ قيدها: مدين المخزون، دائن الحساب. */
  extras?: ProductionExtra[];
  /** قيد التكاليف الإضافية (بينعكس مع إلغاء العملية) */
  entryId?: string;
}

export interface ProductionExtra {
  /** الحساب الدائن: مصروف (بيتحمّل على المنتج) أو صندوق (دفعتها هلق) */
  accountId: string;
  /** بالعملة الأساسية (أصغر وحدة) */
  amount: number;
  memo?: string;
}

// ───────────── الصيانة: السيارات والأجهزة ─────────────

export type AssetKind = 'vehicle' | 'device';

export interface Vehicle {
  id: string;
  partyId: string;
  kind?: AssetKind; // الافتراضي: سيارة
  plate: string; // رقم اللوحة (للسيارات)
  make: string; // الشركة الصانعة / الماركة
  model: string;
  year?: number;
  vin?: string; // رقم الشاسيه أو IMEI/الرقم التسلسلي للجهاز
  engine?: string;
  color?: string;
  notes?: string;
}

export type RepairStatus = 'open' | 'in_progress' | 'done' | 'invoiced' | 'cancelled';

export interface RepairOrder {
  id: string;
  number: number;
  vehicleId: string;
  partyId: string;
  date: string;
  status: RepairStatus;
  odometer?: number; // العدّاد
  complaint: string; // شكوى الزبون
  diagnosis?: string; // التشخيص
  technician?: string;
  currency: string;
  parts: { itemId: string; qty: number; price: number }[];
  /** أجور اليد وقطع من برّا: cost = رأس مال القطعة (بعملة الأمر) بيطلع من الصندوق وقت التسليم، والربح = الأجرة − رأس المال */
  /** cost = رأس مال قطعة من برّا؛ supplierId = أخدناها من هالمورد بالدين (بينزل على حسابو)، وإلا من صندوق الفوترة */
  labor: { description: string; amount: number; cost?: number; supplierId?: string }[];
  invoiceId?: string;
}

// ───────────── المطاعم ─────────────

export interface DiningTable {
  id: string;
  name: string;
  area?: string;
  seats?: number;
  archived?: boolean;
}

export type OrderType = 'dine_in' | 'takeaway' | 'delivery';
export type OrderStatus = 'open' | 'closed' | 'cancelled';

export interface OrderLine {
  id: string;
  itemId: string;
  qty: number;
  price: number;
  note?: string;
  sent?: boolean; // أُرسل للمطبخ
  sentAt?: string; // وقت الإرسال للمطبخ
  ready?: boolean; // جهز بالمطبخ
}

export interface Order {
  id: string;
  number: number;
  type: OrderType;
  tableId: string | null;
  partyId?: string | null;
  status: OrderStatus;
  lines: OrderLine[];
  waiter?: string;
  guests?: number;
  openedAt: string;
  closedAt?: string;
  invoiceId?: string;
  discount?: number; // خصم على الطلب بأصغر وحدة
  servicePercent?: number; // نسبة خدمة الصالة
  deliveryFee?: number; // أجور التوصيل
  customerName?: string; // للسفري والتوصيل بدون حساب
  phone?: string;
  address?: string;
  notes?: string;
}

// ───────────── المواعيد (عيادات، صالونات) ─────────────

export type AppointmentStatus = 'booked' | 'arrived' | 'done' | 'cancelled' | 'no_show';

export interface Appointment {
  id: string;
  partyId: string;
  date: string;
  time: string; // HH:MM
  minutes: number;
  itemId?: string; // الخدمة
  staff?: string;
  status: AppointmentStatus;
  notes?: string;
  invoiceId?: string;
}

// ───────────── الخياطة والتفصيل ─────────────

export type TailorStatus = 'received' | 'cutting' | 'sewing' | 'fitting' | 'ready' | 'delivered' | 'cancelled';

export interface TailorGarment {
  description: string; // ثوب، بدلة، فستان، تقصير بنطال...
  qty: number;
  price: number; // أجرة الخياطة للقطعة بأصغر وحدة من عملة الطلب
  notes?: string; // تفاصيل الموديل
}

export interface TailorOrder {
  id: string;
  number: number;
  partyId: string;
  date: string; // تاريخ الاستلام
  dueDate?: string; // موعد التسليم
  fittingDate?: string; // موعد البروفة
  status: TailorStatus;
  currency: string;
  garments: TailorGarment[];
  fabrics: { itemId: string; qty: number; price: number }[]; // أقمشة ولوازم من المحل تُباع للزبون
  ownFabric?: string; // وصف قماش الزبون إن أحضره معه
  measurements: Record<string, string>; // نسخة القياسات وقت الطلب
  tailor?: string; // الخياط المسؤول
  notes?: string;
  deposits: { entryId: string; amount: number; date: string }[]; // العربون (سندات قبض)
  invoiceId?: string;
}

// ───────────── مشاريع التنفيذ (جبسين وديكور وما شابه): كشف بالمتر عند الزبون ─────────────

/** طريقة القياس: مساحة (طول × عرض)، طول (متر جر)، أو عدد. */
export type MeasureKind = 'area' | 'length' | 'count';

/** بند بالكشف: سقف الصالون، مرد جالس، مرد لف... */
export interface SiteJobLine {
  id: string;
  room: string; // الصالون، غرفة الضيوف، المطبخ...
  name: string; // سقف، مرد جالس، مرد لف، اسرب...
  kind: MeasureKind;
  length: number; // متر (أو العدد إذا kind = count)
  width?: number; // متر (للمساحة بس)
  /** معامل الحساب: المرد الجالس بينحسب نص (0.5)، العادي 1. */
  factor: number;
  /** سعر خاص لهالبند بأصغر وحدة (وإلا سعر المتر العام للمشروع). */
  price?: number;
  note?: string;
}

export type SiteJobStatus = 'survey' | 'quoted' | 'working' | 'done' | 'invoiced' | 'cancelled';

/** شريك / مساهم برأس مال الشركة. حركاته (إيداع وسحب وتوزيع أرباح) قيود محاسبية مصدرها partner. */
export interface Partner {
  id: string;
  name: string;
  phone?: string;
  notes?: string;
  /** نسبة الأرباح المتفق عليها (٪). إذا فاضية بتنحسب من نسبة رأس ماله. */
  profitPercent?: number;
  active: boolean;
  createdAt: string;
}

export interface Employee {
  id: string;
  name: string;
  phone?: string;
  jobTitle?: string; // العمل / الوظيفة
  nationalId?: string; // الرقم الوطني
  address?: string;
  /** الراتب بالعملة الأساسية (أصغر وحدة) لكل فترة. */
  salary: number;
  payPeriod: 'monthly' | 'weekly' | 'daily';
  startDate?: string;
  notes?: string;
  active: boolean;
  createdAt: string;
}

export interface SiteJob {
  id: string;
  number: number;
  partyId: string;
  date: string; // تاريخ الكشف
  title?: string; // اسم المشروع: بيت أبو محمد، محل...
  address?: string; // عنوان الشغل
  status: SiteJobStatus;
  currency: string;
  rate: number; // سعر المتر بأصغر وحدة من عملة المشروع
  lines: SiteJobLine[];
  extras: { description: string; amount: number }[]; // إضافات مقطوعة (إنارة، نقل، فك قديم...)
  discount?: number;
  /** تكاليف المشروع (مواد، عمال، نقل) لحساب الربح بس، ما بتنقيد بالحسابات. */
  costs: { description: string; amount: number }[];
  startDate?: string;
  endDate?: string;
  notes?: string;
  deposits: { entryId: string; amount: number; date: string }[]; // دفعات قبل الفوترة (سندات قبض)
  invoiceId?: string;
}

// ───────────── المطبعة: طلبات طباعة (فلكس بالمتر، تصوير بالصفحة، كروت بالقطعة) ─────────────

export type PrintJobStatus = 'new' | 'design' | 'printing' | 'ready' | 'delivered' | 'invoiced' | 'cancelled';
/** area: بالمتر المربع (فلكس، ستيكر)، pages: بالوجه/الصفحة (تصوير، طباعة)، count: بالقطعة (كروت، تجليد، رول أب). */
export type PrintLineKind = 'area' | 'pages' | 'count';

export interface PrintJobLine {
  id: string;
  kind: PrintLineKind;
  name: string;
  width?: number; // متر
  height?: number; // متر
  pages?: number; // عدد الوجوه بالنسخة الوحدة
  qty: number; // عدد القطع / النسخ
  price: number; // سعر المتر المربع / الوجه / القطعة بأصغر وحدة من عملة الطلب
  /** المادة اللي بتنصرف من المخزون (رول فلكس بالمتر المربع، ورق...)، بتنخصم عند الفوترة. */
  material?: { itemId: string; qty: number };
  note?: string;
}

/** طلب طباعة لزبون: البنود والقياسات، العربون، موعد التسليم، والفاتورة. */
export interface PrintJob {
  id: string;
  number: number;
  partyId: string;
  date: string;
  due?: string; // موعد التسليم
  title?: string; // آرمة محل، كروت، مذكرة تخرج...
  status: PrintJobStatus;
  currency: string;
  lines: PrintJobLine[];
  extras: { description: string; amount: number }[]; // تصميم، تركيب، توصيل...
  discount?: number;
  file?: string; // اسم ملف التصميم أو مكانه
  notes?: string;
  deposits: { entryId: string; amount: number; date: string }[];
  /** تسوية صرف المواد من المخزون (بتنعمل مرة وحدة عند أول فوترة). */
  materialsAdjustmentId?: string;
  invoiceId?: string;
}

// ───────────── صالات الأفراح والمناسبات ─────────────

export type HallPeriod = 'morning' | 'evening' | 'full';
export type BookingStatus = 'tentative' | 'confirmed' | 'done' | 'invoiced' | 'cancelled';

/** حجز صالة لمناسبة: التاريخ والفترة، عدد الضيوف، الخدمات (ضيافة بالراس، DJ، تصوير...)، العربون والفاتورة. */
// ───────────── نقل الحمولات بالوزن ─────────────

/**
 * حمولة سيارة (رمل، بحص، حبوب...): بتنشرى من المورد وبتنباع للعميل بنفس الوزن.
 * = فاتورة شراء + فاتورة مبيع لنفس المادة (المخزون بيرجع متل ما كان والربح مظبوط) + أجرة النقل اختيارية.
 * الأسعار وأجرة النقل بعملة الحمولة.
 */
export interface Haul {
  id: string;
  number: number;
  date: string;
  itemId: string;
  /** الصافي بوحدة المادة (طن، كيلو...) */
  qty: number;
  /** القبان بالكيلو: قائم وفارغ (اختياري) */
  gross?: number;
  tare?: number;
  vehicle?: string;
  driver?: string;
  /** رقم بطاقة القبان / الإيصال */
  ticket?: string;
  currency: string;
  supplierId?: string;
  buyPrice: number;
  customerId?: string;
  sellPrice: number;
  purchaseId: string;
  saleId: string;
  freight?: number;
  /** أجرة النقل على حساب سائق/ناقل (وإلا انطلعت من الصندوق) */
  freightPartyId?: string;
  freightEntryId?: string;
  status: 'active' | 'cancelled';
  notes?: string;
  createdAt: string;
}

// ───────────── معمل الحطب والخشب ─────────────

/** حمولة حطب بتنشرى بالقيمة بس (بدون كمية ولا وزن)، بتنفرم وبتنباع بالقطعة أو الشوال أو الطن. */
export interface WoodLot {
  id: string;
  number: number;
  date: string;
  title: string; // نوع الحطب: زيتون، سنديان، حمضيات...
  supplierId?: string;
  cost: number; // قيمة الشراء بالعملة الأساسية
  purchaseEntryId: string;
  paidEntryId?: string; // الدفعة للمورد وقت الشراء
  status: 'open' | 'closed' | 'cancelled';
  closedAt?: string;
  closeEntryId?: string; // قيد نقل قيمة الحمولة لتكلفة المبيعات لما تخلص
  notes?: string;
  createdAt: string;
}

/** مصروف المعمل: أجور عمال، صيانة، مازوت... على حمولة معيّنة أو مصروف عام. */
export interface WoodExpense {
  id: string;
  date: string;
  kind: string;
  description?: string;
  amount: number;
  lotId?: string;
  entryId: string;
}

export interface HallBooking {
  id: string;
  number: number;
  partyId: string;
  hall: string; // اسم الصالة
  date: string;
  period: HallPeriod;
  eventType: string; // عرس، خطوبة، تخرج...
  title?: string; // أسماء العرسان أو اسم المناسبة
  guests?: number;
  extras?: string; // إضافات مكتوبة: جلسة تصوير، زفة، كيك...
  groomPhone?: string; // رقم العريس (غير رقم الزبون) — رسائل الواتساب بتروح عليه
  startTime?: string; // ساعة بداية الحفل HH:MM
  endTime?: string; // ساعة انتهاء الحفل HH:MM
  status: BookingStatus;
  currency: string;
  /** perGuest: بالراس (الكمية = عدد الضيوف). */
  lines: { id: string; name: string; perGuest?: boolean; qty: number; price: number }[];
  discount?: number;
  notes?: string;
  deposits: { entryId: string; amount: number; date: string }[];
  invoiceId?: string;
  createdAt: string;
}

// ───────────── الصرافة والحوالات (2.0.8) ─────────────

/** سعر عملة بالنشرة: كم عملة أساسية بالوحدة. buy = المحل بيشتري من الزبون، sell = المحل بيبيع */
export interface FxBoardRate {
  currency: string;
  buy: number;
  sell: number;
}

export interface FxBoard {
  date: string;
  updatedAt: string;
  rates: FxBoardRate[];
}

/** عملية تصريف: الزبون بيعطي give وبياخد take (المبالغ بأصغر وحدة) */
export interface FxDeal {
  id: string;
  number: number;
  date: string;
  createdAt: string;
  side: 'buy' | 'sell' | 'cross';
  give: { currency: string; amount: number };
  take: { currency: string; amount: number };
  /** ربح فرق السعر بالعملة الأساسية (سالب = خسارة) */
  profit: number;
  partyId?: string;
  customer?: string;
  idNo?: string; // رقم الهوية (للمبالغ الكبيرة)
  entryId: string;
  voided?: boolean;
  createdBy?: string;
}

/** حوالة: صادرة (الزبون بيدفع عنا وبيستلم عند المكتب التاني) أو واردة (منسلّمها نحنا) */
export interface Remittance {
  id: string;
  number: number;
  direction: 'out' | 'in';
  date: string;
  createdAt: string;
  sender: string;
  senderPhone?: string;
  receiver: string;
  receiverPhone?: string;
  receiverIdNo?: string;
  destination?: string; // المدينة / البلد
  correspondentId: string; // المكتب (طرف بالعملاء والموردين)
  amount: number;
  currency: string;
  fee: number; // عمولتنا بنفس العملة
  code: string; // رمز الاستلام
  status: 'pending' | 'delivered' | 'cancelled';
  entryId?: string;
  deliverEntryId?: string;
  deliveredAt?: string;
  notes?: string;
  createdBy?: string;
}

// ───────────── اشتراكات الإنترنت والشبكات (2.0.8) ─────────────

export interface NetSub {
  id: string;
  number: number;
  partyId: string;
  plan: string; // اسم الباقة: 4 ميغا، فضائي 10 ميغا...
  price: number; // سعر الشهر بأصغر وحدة من currency
  currency: string;
  months: number; // مدة التجديد الافتراضية بالشهر
  start: string;
  paidUntil: string; // مدفوع لحد هالتاريخ
  username?: string; // اسم المستخدم بالراوتر/السيرفر
  ip?: string;
  device?: string; // الراوتر أو الجهاز
  location?: string; // العنوان أو البرج
  notes?: string;
  stopped?: boolean; // موقوف (فصل)
  renewals: { date: string; months: number; from: string; to: string; invoiceId: string }[];
  createdAt: string;
}

// ───────────── الطاقة الشمسية: منظومات ─────────────

export type SolarStatus = 'quote' | 'accepted' | 'installed' | 'invoiced' | 'cancelled';
export type SolarPart = 'panel' | 'inverter' | 'battery' | 'other' | 'labor';

/** جهاز بالبيت لحساب الأحمال: الاستطاعة × العدد × ساعات النهار والليل. */
export interface SolarLoad {
  id: string;
  name: string;
  watts: number;
  qty: number;
  dayHours: number;
  nightHours: number;
}

/** بند بالمنظومة: مادة من المخزون (ألواح، انفرتر، بطاريات...) أو أجور تركيب. */
export interface SolarLine {
  id: string;
  part: SolarPart;
  itemId?: string;
  name: string;
  qty: number;
  price: number;
  warrantyMonths?: number;
  serials?: string[];
}

export interface SolarProject {
  id: string;
  number: number;
  partyId: string;
  date: string;
  title?: string;
  address?: string;
  status: SolarStatus;
  currency: string;
  loads: SolarLoad[];
  /** معطيات الحساب: ساعات الشمس، استطاعة اللوح، سعة البطارية الوحدة. */
  design?: { sunHours: number; panelWatts: number; batteryKwh: number };
  lines: SolarLine[];
  discount?: number;
  installDate?: string;
  visits?: { date: string; note: string }[];
  notes?: string;
  deposits: { entryId: string; amount: number; date: string }[];
  invoiceId?: string;
  createdAt: string;
}

// ───────────── صيدلية مع موردين مستقلين ─────────────

/** مورّد مستقل بيبيع من أدوية الصيدلية بسعره، وبيتسجّل عليه سعر الصيدلية دين. إلو صندوقه وبضاعته الخاصة. */
export interface Dealer {
  id: string;
  name: string;
  phone?: string;
  partyId: string; // حسابه عند الصيدلية (دين الأدوية)
  active: boolean;
  createdAt: string;
}

export interface DealerSaleLine {
  itemId: string;
  name: string;
  qty: number;
  price: number; // سعر بيع المورّد بالعملة الأساسية
  cost: number; // تكلفته على المورّد للكمية كلها (سعر الصيدلية للأدوية، أو وسطي تكلفة بضاعته)
  own: boolean; // من بضاعة المورّد الخاصة
}

/** بيعة المورّد لزبونه (بدفتر المورّد، مش بأرباح الصيدلية). أدويتها بتنسجّل كفاتورة من الصيدلية للمورّد. */
export interface DealerSale {
  id: string;
  number: number;
  dealerId: string;
  date: string;
  lines: DealerSaleLine[];
  discount: number;
  total: number; // بعد الخصم، بيدخل صندوق المورّد
  customer?: string;
  invoiceId?: string; // فاتورة الصيدلية للمورّد بسعر الصيدلية
  voided?: { date: string; by: string };
  createdAt: string;
  createdBy: string;
}

export type DealerMoveKind = 'purchase' | 'payment' | 'expense' | 'withdraw' | 'deposit';

/** حركة بصندوق المورّد: شراء بضاعته الخاصة، تسديد للصيدلية، مصروف، سحب، إيداع. */
export interface DealerMove {
  id: string;
  dealerId: string;
  date: string;
  kind: DealerMoveKind;
  amount: number; // بالعملة الأساسية
  lines?: { itemId: string; qty: number; cost: number }[]; // للشراء: الكمية وتكلفتها الكلية
  note?: string;
  entryId?: string; // سند القبض عند الصيدلية (للتسديد)
  voided?: { date: string; by: string };
  createdAt: string;
  createdBy: string;
}

// ───────────── النقل والتخليص الجمركي ─────────────

export type ShipmentStatus = 'loading' | 'transit' | 'customs' | 'arrived' | 'delivered' | 'invoiced' | 'cancelled';

/** شحنة (سيارة نقل): السائق والسيارة والوجهة والبضاعة، وبنود الأجور (أجار سيارة، تخليص...) اللي بتنفوتر على الزبون. */
export interface Shipment {
  id: string;
  number: number;
  partyId: string; // صاحب البضاعة (المطلوب من السيد)
  date: string;
  status: ShipmentStatus;
  driver?: string;
  driverPhone?: string;
  plate?: string; // رقم السيارة
  trailer?: string; // رقم البراد / المقطورة
  origin?: string; // التحميل من
  destination?: string; // الوجهة
  border?: string; // المعبر / المنفذ
  goods?: string; // نوع البضاعة
  packages?: number; // عدد الطرود / الكراتين
  weight?: number; // الوزن بالكيلو
  container?: string; // رقم الحاوية
  declaration?: string; // رقم البيان الجمركي
  refrigerated?: boolean;
  temperature?: string; // درجة حرارة البراد
  currency: string;
  /** الأجور على الزبون (أجار سيارة، تخليص، رسوم...) بأصغر وحدة من عملة الشحنة. */
  charges: { description: string; amount: number }[];
  /** مصاريف الشحنة علينا (أجرة السائق، رسوم دفعناها...) لحساب الربح بس، ما بتنقيد بالحسابات. */
  costs: { description: string; amount: number }[];
  notes?: string;
  invoiceId?: string;
}

// ───────────── منشرة الحجر: كتل بالمتر المكعب بتنقص لألواح بالمتر المربع ─────────────

/** كتلة حجر خام: أبعادها بالمتر، وحجمها بينحسب، وبتنقص على دفعات (عمليات إنتاج). */
export interface StoneBlock {
  id: string;
  number: number;
  date: string;
  partyId?: string; // المورد / المقلع
  stone: string; // نوع الحجر: حلبي، كركوكي، بازلت...
  quarry?: string;
  length: number; // متر
  width: number;
  height: number;
  volume: number; // م³ (طول × عرض × ارتفاع، أو حجم بالفاتورة)
  itemId: string; // مادة الكتل الخام بالمخزون (وحدتها م³)
  purchaseInvoiceId?: string;
  cuts: { productionId: string; date: string; volume: number }[];
  closed?: boolean; // خلصت الكتلة (الباقي هدر)
  notes?: string;
}

// ───────────── ورشة الإنتاج (قص وخياطة بالجملة لقماش الزبون) ─────────────

/** وحدة طول القماش: ياردة أو متر. الأطوال مخزنة بأجزاء المئة من الوحدة (أعداد صحيحة). */
export type LengthUnit = 'yd' | 'm';

/** توب قماش يجيبه الزبون للورشة. */
export interface FabricRoll {
  id: string;
  code: string; // رقم التوب المكتوب عليه
  partyId: string; // صاحب القماش
  receiptNo: number; // رقم سند استلام الأقمشة
  date: string; // تاريخ الاستلام
  fabric: string; // نوع القماش
  color?: string;
  unit: LengthUnit;
  length: number; // الطول عند الاستلام × 100
  widthCm?: number;
  notes?: string;
  returns: { date: string; length: number; note?: string }[]; // بواقي مُرجعة للزبون (بنفس وحدة التوب × 100)
}

export type WorkOrderStatus = 'open' | 'done' | 'cancelled';

/** مدّ وقص: كم مدة أعطى كل توب وكم انقص منه، وكم قطعة طلعت من كل نمرة. */
export interface WorkCut {
  id: string;
  date: string;
  rolls: { rollId: string; lays?: number; used: number }[]; // used بوحدة التوب × 100
  pieces: Record<string, number>;
  notes?: string;
}

/** حركة مرحلة: دخل الخياطة، خلص، أو تالف. */
export interface WorkStage {
  id: string;
  date: string;
  stage: 'sewing' | 'done' | 'damaged';
  pieces: Record<string, number>;
  note?: string;
}

/** مصروف على الطلبية (استيك، خيط، بطانة...) — على الزبون أو على الورشة. */
export interface WorkExpense {
  id: string;
  date: string;
  kind: string;
  description?: string;
  amount: number; // بأصغر وحدة من عملة الطلبية
  billTo: 'customer' | 'workshop';
  entryId: string; // سند الدفع
}

/** دفعة تسليم للزبون (قد تُفوتر أجرتها). */
export interface WorkDelivery {
  id: string;
  number: number;
  date: string;
  pieces: Record<string, number>;
  invoiceId?: string;
  notes?: string;
}

/** طلبية إنتاج: موديل بنمر وكميات وأجرة للقطعة ورسمة قص. */
export interface WorkOrder {
  id: string;
  number: number;
  partyId: string;
  date: string;
  dueDate?: string;
  model: string;
  modelCode?: string;
  sizes: string[];
  planned: Record<string, number>;
  unit?: LengthUnit; // وحدة طول الرسمة
  markerLength?: number; // طول الرسمة × 100
  ratio?: Record<string, number>; // كم قطعة من كل نمرة بالمدة الوحدة
  pieceRate: number; // أجرة القطعة بأصغر وحدة من العملة
  currency: string;
  status: WorkOrderStatus;
  notes?: string;
  cuts: WorkCut[];
  stages: WorkStage[];
  expenses: WorkExpense[];
  deliveries: WorkDelivery[];
}

// ───────────── التقسيط ─────────────

export type InstallmentStatus = 'active' | 'done' | 'cancelled';

/** خطة أقساط على زبون: جدول دفعات، وكل قسط مقبوض بسند قبض. */
export interface InstallmentPlan {
  id: string;
  number: number;
  partyId: string;
  date: string;
  currency: string;
  invoiceId?: string; // الفاتورة اللي انقسّطت
  principal: number; // المبلغ المقسّط (بعد الدفعة الأولى)
  markup: number; // زيادة التقسيط
  markupEntryId?: string;
  schedule: { due: string; amount: number }[];
  payments: { entryId: string; date: string; amount: number }[];
  guarantor?: string; // الكفيل
  guarantorPhone?: string;
  notes?: string;
  status: InstallmentStatus;
}

// ───────────── عروض الأسعار ─────────────

export type QuoteStatus = 'open' | 'accepted' | 'rejected' | 'converted';

export interface QuoteLine {
  itemId?: string | null;
  description: string;
  qty: number;
  unit?: string;
  price: number; // بأصغر وحدة من عملة العرض
  discount?: number;
}

/** عرض سعر للزبون: لا يمس الحسابات ولا المخزون حتى يتحول إلى فاتورة. */
export interface Quote {
  id: string;
  number: number;
  date: string;
  validUntil?: string;
  partyId: string | null;
  customerName?: string; // لزبون غير مسجّل
  currency: string;
  lines: QuoteLine[];
  discount: number;
  taxIds: string[];
  notes?: string;
  status: QuoteStatus;
  invoiceId?: string;
  createdBy?: string;
}

/** فاتورة مسودة (من 1.2.89): لقطة للطباعة + حالة شاشة الفاتورة لترجع تنفتح متل ما انحفظت. */
export interface SavedDraft {
  id: string;
  number: number;
  kind: InvoiceKind;
  date: string;
  partyId?: string | null;
  title: string; // اسم الزبون/المورد أو «زبون نقدي»
  currency: string;
  lines: { description: string; qty: number; unit?: string; price: number; discount?: number }[];
  subtotal: number;
  discount: number;
  taxes: { name: string; amount: number }[];
  total: number;
  notes?: string;
  /** حالة شاشة الفاتورة (InvoiceEditor بيعرف شكلها) */
  data: unknown;
  createdBy: string;
  createdAt: string;
  updatedBy?: string;
  updatedAt: string;
}

// ───────────── الحالة الكاملة والأحداث ─────────────

export interface CompanyState {
  info: CompanyInfo | null;
  currencies: Record<string, Currency>;
  accounts: Record<string, Account>;
  rates: ExchangeRate[];
  taxes: Record<string, Tax>;
  entries: JournalEntry[];
  voided: Record<string, string>; // معرّف القيد الأصلي ← معرّف القيد العكسي
  users: Record<string, User>;
  parties: Record<string, Party>;
  items: Record<string, Item>;
  warehouses: Record<string, Warehouse>;
  stock: Record<string, StockLevel>;
  invoices: Invoice[];
  adjustments: StockAdjustment[];
  transfers: StockTransfer[];
  productions: Production[];
  vehicles: Record<string, Vehicle>;
  repairs: Record<string, RepairOrder>;
  tables: Record<string, DiningTable>;
  orders: Record<string, Order>;
  appointments: Record<string, Appointment>;
  tailorOrders: Record<string, TailorOrder>;
  siteJobs: Record<string, SiteJob>;
  shipments?: Record<string, Shipment>;
  stoneBlocks?: Record<string, StoneBlock>;
  priceBoards?: Record<string, PriceBoard>;
  printJobs?: Record<string, PrintJob>;
  dealers?: Record<string, Dealer>;
  bookings?: Record<string, HallBooking>;
  netSubs?: Record<string, NetSub>;
  fxBoard?: FxBoard;
  fxDeals?: Record<string, FxDeal>;
  remittances?: Record<string, Remittance>;
  woodLots?: Record<string, WoodLot>;
  hauls?: Record<string, Haul>;
  woodExpenses?: Record<string, WoodExpense>;
  solarProjects?: Record<string, SolarProject>;
  /** صندوق المورد: شقد صار عليه للصيدلية عن كل فاتورة (أدويتها بسعر بيعها). */
  dealerDues?: Record<string, number>;
  dealerSales?: DealerSale[];
  dealerMoves?: DealerMove[];
  partners: Record<string, Partner>;
  employees?: Record<string, Employee>;
  quotes: Record<string, Quote>;
  /** فواتير مسودة: محفوظة ومشتركة بين الأجهزة، بس ما إلها أي أثر عالمخزون والحسابات لحد ما تنعتمد */
  drafts?: Record<string, SavedDraft>;
  /** فواتير مبيع منشال عنها عمولة المسوّق بإيد المستخدم */
  commissionOff?: Record<string, true>;
  /** آخر مطالبة بالدين عالواتساب لكل زبون/مورد (المطالبة الجماعية بقسم الديون) */
  reminded?: Record<string, { at: string; by: string }>;
  /** ملفات Excel اللي انستوردت للمواد (لحذف ملف معيّن مع كمياته وموادو) */
  imports?: Record<string, ItemImport>;
  /** دفعات المواد الجديدة (للاستيراد القديم بلا اسم ملف) */
  itemBatches?: ItemBatch[];
  /** آخر مرة اشتغلت المطالبة المجدولة (ISO) */
  collectRanAt?: string;
  rolls: Record<string, FabricRoll>;
  workOrders: Record<string, WorkOrder>;
  installments: Record<string, InstallmentPlan>;
  counters: Record<string, number>; // آخر رقم لكل نوع مستند
}

// كل تغيير على بيانات الشركة يُسجَّل كحدث في سجل لا يُعدَّل (append-only).
export type CompanyEvent =
  | { type: 'company.created'; info: CompanyInfo; currencies: Currency[] }
  /** استرجاع بيانات محل كاملة (من آخر نسخة بالسحابة لما يضيع الجهاز الرئيسي): بيحل محل الحالة كلها. بس بشركة جديدة فاضية. */
  | { type: 'company.imported'; state: CompanyState }
  | { type: 'company.updated'; info: Partial<CompanyInfo> }
  /** تغيير العملة الأساسية: كل المبالغ بالأساسية بتتحوّل بسعر يوم كل مستند (rebase.ts). rate = سعر الجديدة بالقديمة اليوم */
  | { type: 'company.rebased'; to: string; rate: number; date: string; by?: string }
  | { type: 'currency.saved'; currency: Currency }
  | { type: 'account.saved'; account: Account }
  | { type: 'account.deleted'; accountId: string }
  | { type: 'record.deleted'; kind: DeletableKind; id: string }
  | { type: 'rate.set'; rate: ExchangeRate }
  | { type: 'tax.saved'; tax: Tax }
  | { type: 'entry.posted'; entry: JournalEntry }
  | { type: 'period.locked'; until: string; entry?: JournalEntry }
  | { type: 'user.saved'; user: User }
  | { type: 'party.saved'; party: Party }
  /** الرقم الجاي لنوع فاتورة: العدّاد = value (الفاتورة الجاية value + 1) */
  | { type: 'counter.set'; key: string; value: number }
  | { type: 'item.saved'; item: Item; /** الرمز والباركود انفحصوا مرة وحدة للدفعة كلها (saveItems) */ checked?: boolean }
  | { type: 'warehouse.saved'; warehouse: Warehouse }
  | { type: 'invoice.posted'; invoice: Invoice; entry: JournalEntry }
  | { type: 'invoice.voided'; invoiceId: string; entry: JournalEntry; deleted?: boolean }
  /** تعديل سعر فاتورة شراء بدون ما تتحرك البضاعة (ولو انباع منها أو انتقلت): القيد القديم بينعكس والجديد بينسجّل، وفرق التكلفة على المخزون والمباع. */
  | { type: 'invoice.repriced'; invoiceId: string; voidEntry: JournalEntry; invoice: Invoice; entry: JournalEntry; adjust: { itemId: string; warehouseId: string; value: number }[]; cogsEntry?: JournalEntry }
  | { type: 'stock.adjusted'; adjustment: StockAdjustment; entry?: JournalEntry }
  /** تصحيح التكاليف التلقائي (recost.ts): تكلفة سطور بيع/تالف، وقيود الفرق بتاريخ مستنداتها، وفرق قيمة المخزون. */
  | {
      type: 'costs.corrected';
      lines: { doc: 'invoice' | 'adjustment'; id: string; line: number; component?: number; cost: number; clearShortfall?: boolean }[];
      entries: JournalEntry[];
      stock: { itemId: string; warehouseId: string; value: number }[];
    }
  | { type: 'stock.transferred'; transfer: StockTransfer }
  | { type: 'transfer.voided'; transferId: string; date: string; by: string }
  | { type: 'production.posted'; production: Production }
  | { type: 'production.voided'; productionId: string; date: string; by: string }
  | { type: 'vehicle.saved'; vehicle: Vehicle }
  | { type: 'repair.saved'; repair: RepairOrder }
  | { type: 'table.saved'; table: DiningTable }
  | { type: 'order.saved'; order: Order }
  | { type: 'appointment.saved'; appointment: Appointment }
  | { type: 'tailor.saved'; order: TailorOrder }
  | { type: 'sitejob.saved'; job: SiteJob }
  | { type: 'shipment.saved'; shipment: Shipment }
  | { type: 'stoneblock.saved'; block: StoneBlock }
  | { type: 'priceboard.saved'; board: PriceBoard }
  | { type: 'printjob.saved'; job: PrintJob }
  | { type: 'solar.saved'; project: SolarProject }
  | { type: 'dealerdue.set'; invoiceId: string; amount: number }
  | { type: 'dealer.saved'; dealer: Dealer }
  | { type: 'dealer.deleted'; dealerId: string }
  | { type: 'booking.saved'; booking: HallBooking }
  | { type: 'woodlot.saved'; lot: WoodLot }
  | { type: 'haul.saved'; haul: Haul }
  | { type: 'woodexpense.saved'; expense: WoodExpense }
  | { type: 'booking.deleted'; bookingId: string }
  | { type: 'netsub.saved'; sub: NetSub }
  | { type: 'fxboard.saved'; board: FxBoard }
  | { type: 'fxdeal.saved'; deal: FxDeal }
  | { type: 'remit.saved'; remit: Remittance }
  | { type: 'netsub.deleted'; subId: string }
  | { type: 'dealersale.posted'; sale: DealerSale }
  | { type: 'dealersale.voided'; saleId: string; date: string; by: string }
  | { type: 'dealermove.posted'; move: DealerMove }
  | { type: 'dealermove.voided'; moveId: string; date: string; by: string }
  | { type: 'partner.saved'; partner: Partner }
  | { type: 'employee.saved'; employee: Employee }
  | { type: 'quote.saved'; quote: Quote }
  | { type: 'draft.saved'; draft: SavedDraft }
  | { type: 'draft.deleted'; id: string; invoiceId?: string }
  | { type: 'commission.toggled'; invoiceId: string; off: boolean }
  | { type: 'party.reminded'; partyId: string; at: string; by: string }
  | { type: 'import.saved'; imp: ItemImport }
  | { type: 'collect.ran'; at: string }
  | { type: 'rolls.saved'; rolls: FabricRoll[] }
  | { type: 'workorder.saved'; order: WorkOrder }
  | { type: 'installment.saved'; plan: InstallmentPlan };
