// متجر الموقع (بيع تلقائي بـ PayPal): الأسعار وحساب السلة. السعر بينحسب هون بس (اللوحة)، مش من المتصفح.
import type { Plan } from '../src/license/format';

export type ShopProduct = 'pc' | 'mobile' | 'cloud';
export const SHOP_PLANS: Plan[] = ['monthly', 'quarterly', 'semiannual', 'annual', 'lifetime'];

/** الأسعار بالسنت (دولار). */
export const SHOP_PRICES: Record<ShopProduct, Record<Plan, number>> = {
  pc: { monthly: 1499, quarterly: 3499, semiannual: 5499, annual: 7500, lifetime: 11500 },
  mobile: { monthly: 899, quarterly: 2299, semiannual: 3999, annual: 5999, lifetime: 8999 },
  cloud: { monthly: 499, quarterly: 1299, semiannual: 2299, annual: 3999, lifetime: 7900 },
};

export const SHOP_NAMES: Record<ShopProduct, string> = { pc: 'وزن للكمبيوتر (جهازين)', mobile: 'وزن للجوال', cloud: 'الاتصال عن بعد' };
export const SHOP_NAMES_EN: Record<ShopProduct, string> = { pc: 'Wazn Desktop license (2 devices)', mobile: 'Wazn Mobile license', cloud: 'Wazn Remote access' };
export const PLAN_NAMES: Record<Plan, string> = { monthly: 'شهر', quarterly: '3 أشهر', semiannual: '6 أشهر', annual: 'سنة', lifetime: 'دائم' };
export const PLAN_NAMES_EN: Record<Plan, string> = { monthly: '1 month', quarterly: '3 months', semiannual: '6 months', annual: '1 year', lifetime: 'Lifetime' };

export interface CartItem {
  product: ShopProduct;
  plan: Plan;
  qty: number;
  /** للاتصال عن بعد: كود تفعيل رخصة موجودة، أو فاضي = على رخصة كمبيوتر من نفس السلة */
  forCode?: string;
}

export interface PricedLine extends CartItem {
  unit: number;
  total: number;
  name: string;
  nameEn: string;
}

export interface ShopCatalog {
  currency: 'USD';
  products: { id: ShopProduct; name: string; plans: { plan: Plan; name: string; price: number }[] }[];
}

export function shopCatalog(): ShopCatalog {
  return {
    currency: 'USD',
    products: (Object.keys(SHOP_PRICES) as ShopProduct[]).map((id) => ({ id, name: SHOP_NAMES[id], plans: SHOP_PLANS.map((plan) => ({ plan, name: PLAN_NAMES[plan], price: SHOP_PRICES[id][plan] })) })),
  };
}

const CODE_RE = /^[A-HJ-NP-Z2-9]{4}-?[A-HJ-NP-Z2-9]{4}-?[A-HJ-NP-Z2-9]{4}-?[A-HJ-NP-Z2-9]{4}$/;

/** بيتحقق من السلة وبيحسب السعر. الاتصال عن بعد بدون كود لازم يكون معه رخصة كمبيوتر بنفس السلة. */
export function priceCart(raw: unknown): { lines: PricedLine[]; total: number } {
  if (!Array.isArray(raw) || !raw.length) throw new Error('السلة فاضية');
  if (raw.length > 20) throw new Error('السلة كبيرة كتير');
  const lines = raw.map((x): PricedLine => {
    const it = (x ?? {}) as Record<string, unknown>;
    const product = it.product as ShopProduct;
    const plan = it.plan as Plan;
    if (!(product in SHOP_PRICES)) throw new Error('منتج غير معروف');
    if (!SHOP_PLANS.includes(plan)) throw new Error('مدة غير معروفة');
    const qty = Math.floor(Number(it.qty ?? 1));
    if (!(qty >= 1 && qty <= 20)) throw new Error('الكمية لازم تكون بين 1 و20');
    const forCode = typeof it.forCode === 'string' ? it.forCode.trim().toUpperCase() : '';
    if (product === 'cloud' && forCode && !CODE_RE.test(forCode)) throw new Error('كود التفعيل لازم يكون 16 حرف ورقم');
    const unit = SHOP_PRICES[product][plan];
    return { product, plan, qty, ...(product === 'cloud' && forCode ? { forCode } : {}), unit, total: unit * qty, name: `${SHOP_NAMES[product]} — ${PLAN_NAMES[plan]}`, nameEn: `${SHOP_NAMES_EN[product]} - ${PLAN_NAMES_EN[plan]}` };
  });
  const pcs = lines.filter((l) => l.product === 'pc').reduce((s, l) => s + l.qty, 0);
  const cloudNew = lines.filter((l) => l.product === 'cloud' && !l.forCode).reduce((s, l) => s + l.qty, 0);
  if (cloudNew > pcs) throw new Error('الاتصال عن بعد بينفتح على رخصة كمبيوتر: ضيف رخصة كمبيوتر للسلة، أو اكتب كود التفعيل تبع رخصتك');
  return { lines, total: lines.reduce((s, l) => s + l.total, 0) };
}

export const money = (cents: number): string => (cents / 100).toFixed(2);

export interface Buyer {
  name: string;
  phone?: string;
  email?: string;
}

export interface OrderResult {
  codes: { product: ShopProduct; plan: Plan; code: string; cloud?: Plan }[];
  cloud: { code: string; plan: Plan; name: string; until?: string | null; pending?: boolean; error?: string }[];
}

interface ShopRegistry {
  createCard(input: { name?: string; phone?: string; plan: Plan; devices?: number; only?: 'mobile'; cloud?: Plan; order?: string }): { code: string; cloud?: Plan };
  cloudByCode(code: string, plan: Plan): { code: string; name: string; until?: string | null; pending?: boolean };
}

/** بعد ما ينقبض المبلغ: كروت التفعيل لكل رخصة، والاتصال عن بعد على رخصة من السلة أو على كود موجود. */
export function fulfillOrder(reg: ShopRegistry, lines: PricedLine[], buyer: Buyer, orderId: string): OrderResult {
  const who = { name: buyer.name.trim().slice(0, 80) || 'زبون المتجر', ...(buyer.phone?.trim() ? { phone: buyer.phone.trim().slice(0, 30) } : {}) };
  // الاتصال عن بعد بدون كود: بيركب على رخص الكمبيوتر بالسلة (الأطول مدة أول)
  const attach: Plan[] = lines.filter((l) => l.product === 'cloud' && !l.forCode).flatMap((l) => Array<Plan>(l.qty).fill(l.plan));
  const codes: OrderResult['codes'] = [];
  for (const l of lines.filter((x) => x.product !== 'cloud')) {
    for (let i = 0; i < l.qty; i++) {
      const cloud = l.product === 'pc' ? attach.shift() : undefined;
      const card = reg.createCard({ ...who, plan: l.plan, devices: 2, ...(l.product === 'mobile' ? { only: 'mobile' as const } : {}), ...(cloud ? { cloud } : {}), order: orderId });
      codes.push({ product: l.product, plan: l.plan, code: card.code, ...(cloud ? { cloud } : {}) });
    }
  }
  const cloud: OrderResult['cloud'] = [];
  for (const l of lines.filter((x) => x.product === 'cloud' && x.forCode)) {
    for (let i = 0; i < l.qty; i++) {
      try {
        cloud.push({ plan: l.plan, ...reg.cloudByCode(l.forCode!, l.plan) });
      } catch (e) {
        // المبلغ انقبض: منسجّل الخطأ والمدير بيصلّحه بإيده من اللوحة
        cloud.push({ code: l.forCode!, plan: l.plan, name: '', error: (e as Error).message });
      }
    }
  }
  return { codes, cloud };
}
