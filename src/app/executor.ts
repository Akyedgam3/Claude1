import { can, permissionFor, PERMISSIONS, type Permission } from '../core/permissions';
import type { InvoiceDraft } from '../core/commerce';
import type { Invoice, User } from '../core/types';
import { DEALER_BOX_ID, settleDealerInvoice, unsettleDealerInvoice } from '../core/dealerbox';
import { accountBalance, isCashBox } from '../core/reports';
import type { CompanyStore } from '../storage/company-store';
import { cashAccountFor, SYSTEM_ACCOUNTS } from '../core/chart-templates';

// كل عملية من الواجهة (أو من جهاز على الشبكة) تمر من هنا:
// نتحقق من أن المستخدم فعّال ومن صلاحيته، ثم ننفذ العملية باسمه.

function fail(message: string): never {
  throw new Error(message);
}

function requirePermission(user: User, p: Permission): void {
  if (!can(user, p)) fail(`لا تملك صلاحية: ${PERMISSIONS[p]}`);
}

type Special = (store: CompanyStore, user: User, args: unknown[]) => unknown;

/** عمليات تمس كلمات السر وسلسلة المفاتيح (خارج دفتر الشركة). */
const SPECIAL: Record<string, Special> = {
  createUser(store, user, [data, password]) {
    requirePermission(user, 'users.manage');
    const u = data as User;
    if (typeof password !== 'string') fail('كلمة السر مطلوبة');
    if (store.ledger.state.users[u.id]) fail('المستخدم موجود مسبقاً');
    if (u.role === 'owner' && user.role !== 'owner') fail('فقط المالك يضيف مالكاً');
    if (password.length < 6) fail('كلمة السر يجب أن تكون 6 أحرف على الأقل');
    store.ledger.saveUser(u);
    store.setPassword(u.id, password);
    return u;
  },
  /**
   * «صندوق المورد» للصيدليات بس: إذا انعمل بالغلط بمحل تاني، بيرجع كل شي للصندوق العادي:
   * رصيده بيتحوّل، المستخدمين اللي عليه بيرجعوا للصندوق، وهو بيتأرشف.
   */
  removeDealerBox(store, user) {
    requirePermission(user, 'accounts.manage');
    const l = store.ledger;
    const box = l.state.accounts[DEALER_BOX_ID] ?? fail('صندوق المورد غير موجود');
    const base = l.state.info!.baseCurrency;
    const target = Object.values(l.state.accounts).find((a) => a.id !== box.id && isCashBox(a) && !a.hidden && !a.archived && (!a.currency || a.currency === base)) ?? fail('ما في صندوق عادي');
    const bal = accountBalance(l.state, box.id).balance;
    const date = new Date().toISOString().slice(0, 10);
    if (bal > 0) l.transferBox({ date, from: box.id, to: target.id, amount: bal, memo: 'إلغاء صندوق المورد' });
    if (bal < 0) l.transferBox({ date, from: target.id, to: box.id, amount: -bal, memo: 'إلغاء صندوق المورد' });
    for (const u of Object.values(l.state.users)) {
      if (u.cashAccountId !== box.id) continue;
      l.saveUser({ ...u, cashAccountId: target.id });
      store.syncUser(u.id);
    }
    l.saveAccount({ ...box, archived: true });
    return target.id;
  },
  deleteUser(store, user, [id]) {
    requirePermission(user, 'users.manage');
    store.ledger.deleteUser(String(id));
    store.syncUser(String(id)); // اسمو بينشال من شاشة الدخول كمان
  },
  updateUser(store, user, [data, password]) {
    requirePermission(user, 'users.manage');
    const u = data as User;
    const existing = store.ledger.state.users[u.id] ?? fail('المستخدم غير موجود');
    if ((existing.role === 'owner' || u.role === 'owner') && user.role !== 'owner') fail('فقط المالك يعدّل حساب مالك');
    if (typeof password === 'string' && password && password.length < 6) fail('كلمة السر يجب أن تكون 6 أحرف على الأقل');
    store.ledger.saveUser(u);
    store.syncUser(u.id);
    if (typeof password === 'string' && password) store.setPassword(u.id, password);
    return u;
  },
  changeMyPassword(store, user, [oldPassword, newPassword]) {
    if (typeof newPassword !== 'string' || newPassword.length < 6) fail('كلمة السر الجديدة يجب أن تكون 6 أحرف على الأقل');
    // بعد الدخول برمز الاسترداد لا نطلب كلمة السر القديمة
    if (!store.viaRecovery || store.user.id !== user.id) {
      if (!store.verify(user.username, String(oldPassword ?? ''))) fail('كلمة السر الحالية غير صحيحة');
    }
    store.setPassword(user.id, newPassword);
    return true;
  },
  /** «إظهار الأرقام» بعد إخفائها: كلمة سر الحساب نفسه (بدون أي تغيير). */
  checkMyPassword(store, user, [password]) {
    if (store.viaRecovery && store.user.id === user.id) return true;
    return !!store.verify(user.username, String(password ?? ''));
  },
  rotateRecoveryCode(store, user) {
    if (user.role !== 'owner') fail('فقط المالك يستطيع إصدار رمز استرداد جديد');
    return store.rotateRecoveryCode();
  },
};

/** عمليات بتحتاج الجهاز الرئيسي نفسه (كلمات السر): ما بتنعمل عالجوال وهو مطفي. */
export const isSpecialMethod = (method: string): boolean => Object.prototype.hasOwnProperty.call(SPECIAL, method);

export const EXECUTOR_METHODS = new Set(Object.keys(SPECIAL));

/** ينفذ عملية باسم مستخدم. يعيد نتيجة العملية ورقم آخر حدث بعدها. */
export function execute(store: CompanyStore, actor: User, method: string, args: unknown[]): { value: unknown; seq: number } {
  if (typeof method !== 'string' || !Array.isArray(args)) fail('طلب غير صالح');
  const user = store.ledger.state.users[actor.id];
  if (!user || !user.active) fail('هذا المستخدم موقوف أو محذوف');
  store.ledger.actor = user.id;

  const special = Object.prototype.hasOwnProperty.call(SPECIAL, method) ? SPECIAL[method] : undefined;
  if (special) return { value: special(store, user, args), seq: store.lastSeq };
  // البيع بالدين بصلاحية لحالها: أي فاتورة مبيع (من الفاتورة، نقطة البيع، الطاولات، الصيانة...) لازم تندفع كاملة إذا ما معه ياها
  if (!can(user, 'sales.credit')) {
    store.ledger.invoiceCheck = (inv) => {
      if (inv.kind === 'sale' && inv.paid < inv.total) fail(`لا تملك صلاحية: ${PERMISSIONS['sales.credit']}. لازم الفاتورة تندفع كاملة`);
    };
  }
  try {
    return executeChecked(store, user, method, args);
  } finally {
    delete store.ledger.invoiceCheck;
  }
}

function executeChecked(store: CompanyStore, user: User, method: string, args: unknown[]): { value: unknown; seq: number } {

  const permission = permissionFor(method, args) ?? fail(`عملية غير معروفة: ${method}`);
  requirePermission(user, permission);
  if (method === 'postEntry') {
    // القيود اليدوية لا يمكن أن تنتحل صفة مستند (فاتورة، سند...)
    const src = (args[0] as { source?: { type?: string } } | undefined)?.source;
    if (src && src.type !== 'manual') fail('نوع القيد غير مسموح');
  }
  // الرقم والربط بفاتورة قديمة داخليين (تعديل الفاتورة بس)
  if (method === 'postInvoice') args = args.slice(0, 1);
  if (method === 'replaceInvoice') {
    // التعديل = إلغاء + فاتورة جديدة: بدو صلاحية النوع كمان
    requirePermission(user, permissionFor('postInvoice', [args[1]])!);
    const d = args[1] as Partial<InvoiceDraft> | undefined;
    if (d?.discount || d?.lines?.some((l) => !!l.discount)) requirePermission(user, 'discount.give');
  }
  if (['postInvoice', 'saveQuote', 'closeOrder', 'invoiceRepair', 'deliverTailorOrder', 'deliverSiteJob', 'invoiceAppointment'].includes(method)) {
    const d = args[method === 'postInvoice' || method === 'saveQuote' ? 0 : 1] as Partial<InvoiceDraft> | undefined;
    const discounted = !!d?.discount || !!d?.lines?.some((l) => !!l.discount);
    if (discounted) requirePermission(user, 'discount.give');
  }
  if (method === 'saveSiteJob') {
    // خصم المشروع بيحتاج صلاحية الخصم (إذا تغيّر)
    const j = args[0] as { id?: string; discount?: number } | undefined;
    const before = j?.id ? store.ledger.state.siteJobs[j.id]?.discount : undefined;
    if (j?.discount && j.discount !== before) requirePermission(user, 'discount.give');
  }
  // المواد المخفية: اللي ما معه صلاحيتها ما بيبيعها ولا بيعدّلها (حتى لو بعت طلب يدوي)
  if (!can(user, 'items.hidden')) {
    const hidden = (id: unknown) => typeof id === 'string' && !!store.ledger.state.items[id]?.hidden;
    const lines = (x: unknown) => ((x as { lines?: { itemId?: unknown }[] } | undefined)?.lines ?? []);
    if (method === 'saveItem' && hidden((args[0] as { id?: unknown } | undefined)?.id)) fail('المادة غير موجودة');
    if (method === 'purgeUnusedItems' && (!Array.isArray(args[0]) || args[0].some(hidden))) fail('المادة غير موجودة');
    if (['deleteItem', 'archiveItem', 'restoreItem', 'revalueItem'].includes(method) && hidden(method === 'revalueItem' ? (args[0] as { itemId?: unknown } | undefined)?.itemId : args[0])) fail('المادة غير موجودة');
    if ((method === 'saveItem' && (args[0] as { hidden?: unknown } | undefined)?.hidden) || args.some((a) => lines(a).some((l) => hidden(l.itemId)))) fail('المادة غير موجودة');
  }
  // استيراد Excel: المواد بدها صلاحية المواد، والكميات صلاحية المخزون (الخريطة بتفحص وحدة بس)
  if (method === 'importItems') requirePermission(user, 'items.manage');
  if (method === 'importParties' && Array.isArray(args[0]) && (args[0] as { balance?: number }[]).some((r) => r.balance)) requirePermission(user, 'vouchers.create');
  if (method === 'undoImport' || method === 'undoOpening' || method === 'undoItemBatch') requirePermission(user, 'stock.adjust');
  if (method === 'changeBaseCurrency' && user.role !== 'owner') fail('تغيير العملة الأساسية للمالك بس');
  // فوترة الصيانة: الكاشير بيقسّم الدفع بس على صندوقه أو اللي سمحلو فيها المالك
  if (method === 'invoiceRepair' && user.role !== 'owner') {
    const o = args[1] as { split?: { cashAccountId?: string }[] } | undefined;
    if (o && Array.isArray(o.split) && !o.split.every((x) => x && typeof x.cashAccountId === 'string' && (x.cashAccountId === user.cashAccountId || (user.payBoxes ?? []).includes(x.cashAccountId)))) delete o.split;
  }
  // صندوق المستخدم: مبيعاته وسنداته بتنزل فيه (لغير المالك إجباري، وللمالك افتراضي)
  const box = user.cashAccountId && store.ledger.state.accounts[user.cashAccountId] ? user.cashAccountId : undefined;
  if (box && method === 'postVouchers' && Array.isArray(args[0])) {
    // يومية الصندوق: كل سطر بصندوق المستخدم (لغير المالك)
    for (const v of args[0] as { cashAccountId?: string }[]) if (v && typeof v === 'object' && (user.role !== 'owner' || !v.cashAccountId)) v.cashAccountId = box;
  }
  if (box) {
    const draft = (method === 'postInvoice' || method === 'postVoucher' || method === 'payRecurring' ? args[0] : method === 'replaceInvoice' || method === 'editVoucher' ? args[1] : undefined) as { cashAccountId?: string; kind?: string; accountId?: string } | undefined;
    if (draft && typeof draft === 'object' && (draft.kind !== 'purchase' || user.role !== 'owner')) {
      // المالك: الفاتورة/السند بعملة إلها صندوق خاص (متل صندوق الدولار) بينزل فيه، مش بصندوقه العام
      const cur = (draft as { currency?: string }).currency;
      // (وبعد تغيير العملة الأساسية: صندوقه العام صار بالعملة القديمة، فالعملة الجديدة لصندوقها)
      const boxCur = store.ledger.state.accounts[box]?.currency;
      const own = user.role === 'owner' && cur && (cur !== store.ledger.state.info?.baseCurrency || (boxCur && boxCur !== cur)) ? cashAccountFor(store.ledger.state, cur) : undefined;
      if (user.role !== 'owner' || !draft.cashAccountId) draft.cashAccountId = own && own !== SYSTEM_ACCOUNTS.cash ? own : box;
      // تقسيم الدفع على صندوق تاني: للمالك، وللكاشير بس على الصناديق اللي سمحلو فيها المالك (شام كاش...)
      if (user.role !== 'owner') {
        const sp = (draft as { split?: { cashAccountId?: string }[] }).split;
        if (Array.isArray(sp) && !sp.every((x) => x && typeof x.cashAccountId === 'string' && (user.payBoxes ?? []).includes(x.cashAccountId))) delete (draft as { split?: unknown }).split;
      }
      // رأس مال قطعة/شحنة طالع من صندوق: لغير المالك من صندوقه هو
      const dl = (draft as { lines?: { outFrom?: string }[] }).lines;
      if (user.role !== 'owner' && Array.isArray(dl)) for (const l of dl) if (l && l.outFrom && l.outFrom !== 'topup' && !store.ledger.state.accounts[l.outFrom]?.topup) l.outFrom = box;
    }
    // التكاليف الإضافية المدفوعة من صندوق: لغير المالك من صندوقه هو
    const extras = (draft as { extras?: { pay?: string; cashAccountId?: string }[] } | undefined)?.extras;
    if (Array.isArray(extras) && user.role !== 'owner') for (const x of extras) if (x && x.pay === 'cash') x.cashAccountId = box;
  }
  // الصناديق المخفية (صندوق المورد): اللي ما معه الصلاحية ما بيلمسها
  if (!can(user, 'items.hidden')) {
    const st = store.ledger.state;
    const touches = (x: unknown) => x && typeof x === 'object' && ['cashAccountId', 'from', 'to', 'accountId'].some((k) => { const v = (x as Record<string, unknown>)[k]; return typeof v === 'string' && !!st.accounts[v]?.hidden; });
    if (args.some(touches) || args.some((a) => Array.isArray(a) && a.some(touches))) fail('الصندوق غير موجود');
    if (args.some((a) => a && typeof a === 'object' && Array.isArray((a as { extras?: unknown[] }).extras) && (a as { extras: unknown[] }).extras.some(touches))) fail('الصندوق غير موجود');
    if (method === 'voidEntry' && st.entries.find((e) => e.id === args[0])?.lines.some((l) => st.accounts[l.accountId]?.hidden)) fail('القيد غير موجود');
  }
  // الاستبدال فيه شراء كمان
  if (method === 'tradeIn') requirePermission(user, 'purchases.create');
  // تعديل سند/دين/قيد: كمان صلاحية إنشائه
  if (method === 'editVoucher' || method === 'editDebt') requirePermission(user, 'vouchers.create');
  // تعديل قائمة أسعار موجودة بيغيّر أسعار زباين تانيين: بدو صلاحية إدارة المواد
  if (method === 'savePriceList' && (args[0] as { id?: string } | undefined)?.id) requirePermission(user, 'items.manage');
  if (method === 'editEntry') requirePermission(user, 'journal.create');
  if (method === 'editOpeningParty') requirePermission(user, 'vouchers.void');
  // حذف/تعديل مسودة: الصلاحية حسب نوعها المحفوظ (مش اللي بعته الطلب)
  if (method === 'deleteDraft' || method === 'saveDraft') {
    const id = method === 'deleteDraft' ? args[0] : (args[0] as { id?: unknown } | undefined)?.id;
    const saved = typeof id === 'string' ? store.ledger.state.drafts?.[id] : undefined;
    if (saved) requirePermission(user, permissionFor('saveDraft', [{ kind: saved.kind }])!);
  }
  // تعديل سعر الشراء بيكشف التكلفة
  if (method === 'revalueItem') requirePermission(user, 'costs.view');
  if (method === 'saveOrder') {
    // خصم الطلب بالمطعم بيحتاج نفس صلاحية الخصم (إذا تغيّر)
    const o = args[0] as { id?: string; discount?: number } | undefined;
    const before = o?.id ? store.ledger.state.orders[o.id]?.discount : undefined;
    if (o?.discount && o.discount !== before) requirePermission(user, 'discount.give');
  }
  // المنفّذ يُسجَّل دائماً باسم المستخدم الحالي؛ لا يُقبل createdBy من الواجهة أو الشبكة
  args = args.map((a) => {
    if (!a || typeof a !== 'object' || Array.isArray(a) || !('createdBy' in a)) return a;
    const copy = { ...(a as Record<string, unknown>) };
    delete copy['createdBy'];
    return copy;
  });
  const fn = (store.ledger as unknown as Record<string, (...a: unknown[]) => unknown>)[method];
  if (typeof fn !== 'function') fail(`عملية غير معروفة: ${method}`);
  // كتير أحداث بعملية وحدة: مزامنة وحدة مع القرص بالآخر (الجوال البعيد بيمرّر نسخة بدون batch)
  const run = () => {
    const v = fn.apply(store.ledger, args);
    // عمولة المسوّقين «بس عالمقبوض» بتلحق الدفعات
    try {
      store.ledger.syncPaidCommissions();
    } catch (e) {
      console.warn('syncPaidCommissions', e);
    }
    return v;
  };
  const value = typeof store.batch === 'function' ? store.batch(run) : run();
  // فواتير المورد: إلغاء القديمة بيلغي تحويلها، والجديدة بيتحوّل المقبوض عن أدوية الصيدلية لصندوقها
  if ((method === 'voidInvoice' || method === 'replaceInvoice' || method === 'deleteInvoice') && typeof args[0] === 'string') {
    const d = typeof args[1] === 'string' ? args[1] : ((args[1] as { date?: string } | undefined)?.date ?? new Date().toISOString().slice(0, 10));
    unsettleDealerInvoice(store.ledger, args[0], d);
  }
  if ((method === 'postInvoice' || method === 'replaceInvoice') && value && typeof value === 'object' && 'cashAccountId' in value) settleDealerInvoice(store.ledger, value as Invoice);
  return { value, seq: store.lastSeq };
}
