import type { Role, User } from './types';

// كل صلاحية تحمي مجموعة عمليات. الفحص يتم في العملية الرئيسية قبل تنفيذ أي عملية،
// والواجهة تستخدم نفس القائمة لإخفاء ما لا يحق للمستخدم.
export const PERMISSIONS = {
  'sales.create': 'إنشاء فواتير المبيع',
  'sales.void': 'إلغاء الفواتير',
  'returns.create': 'المرتجعات',
  'discount.give': 'إعطاء خصم',
  'price.edit': 'تغيير سعر المادة وقت البيع',
  'price.belowCost': 'البيع بأقل من سعر الكلفة',
  'sales.credit': 'البيع بالدين (آجل أو دفعة ناقصة)',
  'invoices.all': 'رؤية فواتير باقي المستخدمين',
  'purchases.create': 'فواتير الشراء',
  'vouchers.create': 'سندات القبض والدفع',
  'cash.manage': 'إدارة الصناديق (تحويل بينها، سحب المالك، تصفير السالب، رؤية كل الصناديق والبنك)',
  'vouchers.void': 'إلغاء السندات',
  'journal.create': 'القيود اليدوية',
  'items.manage': 'إدارة المواد والأسعار',
  'costs.view': 'رؤية سعر الشراء والتكلفة',
  'profits.view': 'رؤية الأرباح',
  'purchases.view': 'رؤية فواتير الشراء وأسعارها',
  'stock.qty': 'رؤية كميات المخزون',
  'balances.view': 'رؤية ديون وأرصدة الزباين والموردين',
  'items.hidden': 'رؤية المواد المخفية',
  'parties.manage': 'إدارة العملاء والموردين',
  'stock.adjust': 'الجرد والتالف والأرصدة الافتتاحية',
  'stock.transfer': 'التحويل بين المستودعات',
  'production.manage': 'الإنتاج والتصنيع',
  'repairs.manage': 'أوامر الصيانة',
  'pos.use': 'شاشة البيع السريع',
  'restaurant.use': 'الطاولات والطلبات',
  'appointments.manage': 'المواعيد',
  'tailoring.manage': 'طلبات التفصيل والقياسات',
  'sitejobs.manage': 'مشاريع التنفيذ والكشوفات',
  'shipments.manage': 'الشحنات والتخليص',
  'printjobs.manage': 'طلبات الطباعة',
  'dealers.manage': 'الموردين المستقلين',
  'bookings.manage': 'حجوزات الصالة',
  'netsubs.manage': 'اشتراكات الإنترنت (المشتركين)',
  'fx.manage': 'الصرافة والحوالات',
  'fx.rates': 'تعديل نشرة أسعار الصرافة',
  'solar.manage': 'منظومات الطاقة الشمسية',
  'reports.financial': 'التقارير المالية',
  'reports.stock': 'تقارير المخزون',
  'alerts.stock': 'تنبيهات المواد (النواقص والصلاحية) بدون تقارير المخزون',
  'accounts.manage': 'دليل الحسابات',
  'rates.manage': 'أسعار الصرف',
  'settings.manage': 'إعدادات الشركة والطباعة',
  'users.manage': 'المستخدمون والصلاحيات',
  'period.close': 'إقفال الفترات والسنة المالية',
  'backup.manage': 'النسخ الاحتياطي والتصدير',
  'partners.manage': 'الشركاء ورأس المال والأرباح',
  'employees.manage': 'الموظفين والرواتب',
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export const ROLE_NAMES: Record<Role, string> = {
  owner: 'المالك',
  manager: 'مدير',
  accountant: 'محاسب',
  cashier: 'كاشير / بائع',
  storekeeper: 'أمين مستودع',
  technician: 'فني',
  viewer: 'اطلاع فقط',
};

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  owner: ALL_PERMISSIONS,
  manager: ALL_PERMISSIONS.filter((p) => p !== 'users.manage' && p !== 'period.close'),
  accountant: [
    'sales.create', 'sales.void', 'returns.create', 'discount.give', 'price.edit', 'sales.credit', 'invoices.all', 'purchases.create', 'purchases.view', 'profits.view', 'stock.qty', 'balances.view', 'vouchers.create', 'vouchers.void',
    'journal.create', 'costs.view', 'parties.manage', 'reports.financial', 'reports.stock', 'accounts.manage', 'rates.manage',
    'stock.adjust', 'backup.manage', 'cash.manage', 'price.belowCost',
  ],
  cashier: ['stock.qty', 'alerts.stock', 'balances.view', 'sales.create', 'price.edit', 'sales.credit', 'invoices.all', 'returns.create', 'pos.use', 'restaurant.use', 'appointments.manage', 'tailoring.manage', 'printjobs.manage', 'dealers.manage', 'bookings.manage', 'solar.manage', 'netsubs.manage', 'fx.manage', 'vouchers.create', 'parties.manage'],
  storekeeper: ['stock.qty', 'purchases.view', 'invoices.all', 'items.manage', 'stock.adjust', 'stock.transfer', 'production.manage', 'purchases.create', 'reports.stock'],
  technician: ['stock.qty', 'balances.view', 'invoices.all', 'repairs.manage', 'appointments.manage', 'tailoring.manage', 'sitejobs.manage', 'shipments.manage', 'printjobs.manage', 'solar.manage', 'parties.manage'],
  viewer: ['reports.stock', 'invoices.all', 'stock.qty'],
};

export function permissionsOf(user: User): Set<Permission> {
  if (!user.active) return new Set();
  const set = new Set<Permission>(ROLE_PERMISSIONS[user.role]);
  for (const p of user.extra ?? []) if (p in PERMISSIONS) set.add(p as Permission);
  // توافق مع المستخدمين القدام (قبل 1.2.90): «التكاليف» كانت تشمل الأرباح، و«فواتير الشراء» بتشمل رؤيتها
  const denied = new Set(user.denied ?? []);
  if (set.has('costs.view') && !denied.has('profits.view')) set.add('profits.view');
  if (set.has('purchases.create') && !denied.has('purchases.view')) set.add('purchases.view');
  // «إدارة الصناديق» انفصلت عن السندات (2.0.12): اللي معه دليل الحسابات بياخدها لحالو
  if (set.has('accounts.manage') && !denied.has('cash.manage')) set.add('cash.manage');
  if (user.role !== 'owner') for (const p of denied) set.delete(p as Permission);
  return set;
}

function kindPermission(kind: string | undefined): Permission {
  if (kind === 'purchase' || kind === 'purchase_return') return 'purchases.create';
  if (kind === 'sale_return') return 'returns.create';
  return 'sales.create';
}

export function can(user: User | null | undefined, permission: Permission): boolean {
  return !!user && permissionsOf(user).has(permission);
}

/** الصلاحية المطلوبة لكل عملية على الدفتر. العمليات غير المذكورة هنا ممنوعة على الواجهة. */
/** سند على حساب من حقوق الملكية (رأس المال، جاري المالك والشركاء) */
const ownerMoney = (v: unknown): boolean => {
  const id = (v as { accountId?: unknown } | null | undefined)?.accountId;
  return typeof id === 'string' && id.startsWith('3');
};

export const METHOD_PERMISSIONS: Record<string, Permission | ((args: unknown[]) => Permission)> = {
  updateCompany: 'settings.manage',
  // تغيير العملة الأساسية: المالك بس (المنفّذ بيتأكد)
  changeBaseCurrency: 'settings.manage',
  // قوائم الأسعار: قائمة جديدة من الفاتورة بصلاحية تغيير السعر (تعديل قائمة موجودة بدو items.manage بالمنفّذ)
  savePriceList: 'price.edit',
  deletePriceList: 'items.manage',
  deleteAccount: 'accounts.manage',
  saveAccount: 'accounts.manage',
  setupDealerBox: 'accounts.manage',
  removeDealerBox: 'accounts.manage',
  // تسديد صندوق المورّد (الصيدلية) للصندوق المشترك بيضل بصلاحية السندات؛ باقي التحويلات «إدارة الصناديق»
  transferBox: (args) => ((args[0] as { from?: string } | undefined)?.from === '11019' ? 'vouchers.create' : 'cash.manage'),
  drawFromBox: 'cash.manage',
  zeroBoxes: 'cash.manage',
  fillBox: 'cash.manage',
  shrinkBox: 'cash.manage',
  exchangeBoxes: 'cash.manage',
  recalcCommissions: 'vouchers.create',
  setInvoiceCommission: 'vouchers.create',
  markReminded: 'balances.view',
  markCollectRan: 'balances.view',
  resyncMarketer: 'vouchers.create',
  syncPaidCommissions: 'vouchers.create',
  writeOffMarketerOver: 'vouchers.create',
  undoMarketerWriteOff: 'vouchers.create',
  saveTax: 'settings.manage',
  setRate: 'rates.manage',
  saveCurrency: 'rates.manage',
  postEntry: 'journal.create',
  voidEntry: 'vouchers.void',
  lockPeriod: 'period.close',
  unlockPeriod: 'period.close',
  closeYear: 'period.close',
  saveParty: 'parties.manage',
  mergeParty: 'parties.manage',
  // بالأرصدة = ديون سابقة، فبدها السندات كمان (المنفّذ بيتأكد)
  importParties: 'parties.manage',
  setInvoiceStart: 'settings.manage',
  saveItem: 'items.manage',
  saveItems: 'items.manage',
  renameCategory: 'items.manage',
  deleteItem: 'items.manage',
  purgeUnusedItems: 'items.manage',
  restoreItem: 'items.manage',
  revalueItem: 'items.manage',
  saveWarehouse: 'stock.transfer',
  shipStock: 'stock.transfer',
  receiveShipment: 'stock.transfer',
  postInvoice: (args) => {
    const kind = (args[0] as { kind?: string } | undefined)?.kind;
    if (kind === 'purchase' || kind === 'purchase_return') return 'purchases.create';
    if (kind === 'sale_return') return 'returns.create';
    return 'sales.create';
  },
  // المسودة بصلاحية نوع الفاتورة نفسها (المنفّذ بيتأكد من نوع المسودة المحفوظة بالحذف)
  saveDraft: (args) => kindPermission((args[0] as { kind?: string } | undefined)?.kind),
  deleteDraft: (args) => kindPermission(args[1] as string | undefined),
  voidInvoice: 'sales.void',
  deleteInvoice: 'sales.void',
  replaceInvoice: 'sales.void',
  // سند على حسابات المالك والشركاء (3xxx: رأس المال، الجاري) = سحب أو إيداع مصاري المالك: بدها «إدارة الصناديق»
  // (تقرير 2.0.14: الكاشير كان يسحب لـ«جاري المالك» من يومية الصندوق)
  postVoucher: (args) => (ownerMoney(args[0]) ? 'cash.manage' : 'vouchers.create'),
  postVouchers: (args) => (Array.isArray(args[0]) && (args[0] as unknown[]).some(ownerMoney) ? 'cash.manage' : 'vouchers.create'),
  payRecurring: 'vouchers.create',
  saveRecurring: 'accounts.manage',
  deleteRecurring: 'accounts.manage',
  // التعديل = إلغاء + جديد: بدو صلاحية الإلغاء (والمنفّذ بيطلب صلاحية الإنشاء كمان)
  editVoucher: (args) => (ownerMoney(args[1]) ? 'cash.manage' : 'vouchers.void'),
  editDebt: 'vouchers.void',
  editEntry: 'vouchers.void',
  editAdjustment: 'stock.adjust',
  postDebt: 'vouchers.create',
  transferDebt: 'vouchers.create',
  editDebtTransfer: 'vouchers.void',
  editOpeningParty: 'journal.create',
  settleDebt: 'vouchers.create',
  // أرصدة الحسابات والذمم الافتتاحية قيد مالي؛ أرصدة المخزون وحدها لأمين المستودع
  postOpeningBalances: (args) => {
    const d = args[0] as { accounts?: unknown[]; parties?: unknown[] } | undefined;
    return d?.accounts?.length || d?.parties?.length ? 'journal.create' : 'stock.adjust';
  },
  adjustStock: 'stock.adjust',
  countStock: 'stock.adjust',
  voidAdjustment: 'stock.adjust',
  importItems: (args) => ((args[0] as { stock?: unknown[] } | undefined)?.stock?.length ? 'stock.adjust' : 'items.manage'),
  undoImport: 'items.manage',
  undoOpening: 'items.manage',
  undoItemBatch: 'items.manage',
  transferStock: 'stock.transfer',
  voidTransfer: 'stock.transfer',
  postProduction: 'production.manage',
  voidProduction: 'production.manage',
  editProduction: 'production.manage',
  deleteVehicle: 'repairs.manage',
  deleteWarehouse: 'stock.transfer',
  deletePartner: 'partners.manage',
  deleteEmployee: 'employees.manage',
  deleteUser: 'users.manage',
  saveVehicle: 'repairs.manage',
  saveRepair: 'repairs.manage',
  invoiceRepair: 'sales.create',
  saveTable: 'settings.manage',
  saveOrder: 'restaurant.use',
  closeOrder: 'restaurant.use',
  moveOrder: 'restaurant.use',
  mergeOrders: 'restaurant.use',
  saveAppointment: 'appointments.manage',
  invoiceAppointment: 'sales.create',
  saveQuote: 'sales.create',
  convertQuote: 'sales.create',
  saveTailorOrder: 'tailoring.manage',
  saveSiteJob: 'sitejobs.manage',
  saveShipment: 'shipments.manage',
  invoiceShipment: 'sales.create',
  addStoneBlock: 'purchases.create',
  cutStoneBlock: 'production.manage',
  savePriceBoard: 'items.manage',
  addPoultryCuts: 'items.manage',
  savePartner: 'partners.manage',
  partnerMove: 'partners.manage',
  voidPartnerMove: 'partners.manage',
  saveEmployee: 'employees.manage',
  employeeMove: 'employees.manage',
  accrueSalaries: 'employees.manage',
  voidEmployeeMove: 'employees.manage',
  editEmployeeMove: 'employees.manage',
  addSiteJobDeposit: 'vouchers.create',
  deliverSiteJob: 'sales.create',
  savePrintJob: 'printjobs.manage',
  addPrintDeposit: 'vouchers.create',
  deliverPrintJob: 'sales.create',
  saveFxBoard: 'fx.rates',
  postFx: 'fx.manage',
  voidFx: 'sales.void',
  saveRemittance: 'fx.manage',
  deliverRemittance: 'fx.manage',
  cancelRemittance: 'sales.void',
  saveNetSub: 'netsubs.manage',
  importNetSubs: 'netsubs.manage',
  deleteNetSub: 'netsubs.manage',
  renewNetSub: 'sales.create',
  saveBooking: 'bookings.manage',
  deleteBooking: (args) => ((args[1] as { voidDeposits?: boolean } | undefined)?.voidDeposits ? 'vouchers.void' : 'bookings.manage'),
  addBookingDeposit: 'vouchers.create',
  invoiceBooking: 'sales.create',
  saveSolarProject: 'solar.manage',
  addSolarDeposit: 'vouchers.create',
  invoiceSolarProject: 'sales.create',
  saveDealer: 'dealers.manage',
  deleteDealer: 'dealers.manage',
  postDealerSale: 'dealers.manage',
  voidDealerSale: 'dealers.manage',
  postDealerMove: 'dealers.manage',
  voidDealerMove: 'dealers.manage',
  addTailorDeposit: 'vouchers.create',
  deliverTailorOrder: 'sales.create',
  loadDemoData: 'settings.manage',
  createInstallmentPlan: 'sales.create',
  collectInstallment: 'vouchers.create',
  cancelInstallmentPlan: 'sales.void',
  tradeIn: 'sales.create',
  buyUsedDevice: 'purchases.create',
  receiveRolls: 'tailoring.manage',
  updateRoll: 'tailoring.manage',
  returnRoll: 'tailoring.manage',
  saveWorkOrder: 'tailoring.manage',
  addCut: 'tailoring.manage',
  removeCut: 'tailoring.manage',
  addStage: 'tailoring.manage',
  removeStage: 'tailoring.manage',
  addWorkExpense: 'vouchers.create',
  postHaul: 'purchases.create',
  editHaul: 'purchases.create',
  cancelHaul: 'purchases.create',
  buyWoodLot: 'purchases.create',
  updateWoodLot: 'purchases.create',
  cancelWoodLot: 'purchases.create',
  addWoodExpense: 'vouchers.create',
  removeWoodExpense: 'vouchers.void',
  sellWood: 'sales.create',
  closeWoodLot: 'production.manage',
  reopenWoodLot: 'production.manage',
  removeWorkExpense: 'vouchers.void',
  addWorkAdjustment: 'vouchers.create',
  deliverWork: (args) => ((args[1] as { invoice?: boolean } | undefined)?.invoice ? 'sales.create' : 'tailoring.manage'),
  invoiceDelivery: 'sales.create',
};

export function permissionFor(method: string, args: unknown[]): Permission | null {
  // نقبل فقط الأسماء المعرّفة صراحة (لا constructor ولا toString ولا غيرها من خصائص الكائنات)
  if (!Object.prototype.hasOwnProperty.call(METHOD_PERMISSIONS, method)) return null;
  const p = METHOD_PERMISSIONS[method];
  if (!p) return null;
  return typeof p === 'function' ? p(args) : p;
}
