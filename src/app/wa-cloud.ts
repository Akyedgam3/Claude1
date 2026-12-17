// المطالبة التلقائية عبر WhatsApp Business Cloud API الرسمي (ميتا): ما في خطر حظر لأنها الطريقة المسموحة.
// رسالة بيبدأها المحل لازم تكون «قالب» (template) موافق عليه بـ WhatsApp Manager، بمتغيرات:
//   {{1}} اسم الزبون، {{2}} المبلغ، {{3}} اسم المحل.
// الإعدادات (ومعها الرمز) محفوظة على الجهاز بس، مش بملفات الشركة. fetch بينحقن (للاختبار وللجوال).

export interface WaCloudConfig {
  /** Phone number ID من WhatsApp Manager (أرقام) */
  phoneId: string;
  /** رمز وصول دائم (System user token) */
  token: string;
  /** اسم القالب */
  template: string;
  /** لغة القالب (ar) */
  lang: string;
}

export type WaCloudPublic = Omit<WaCloudConfig, 'token'> & { hasToken: boolean };

export const WA_GRAPH = 'https://graph.facebook.com/v21.0';

/** نص القالب المقترح ينلصق بـ WhatsApp Manager (فئة Utility، لغة Arabic). */
export const WA_TEMPLATE_TEXT = 'السلام عليكم {{1}}،\nنودّ تذكيركم بأن المبلغ المستحق لـ{{3}} هو: {{2}}.\nشاكرين لكم حسن التعامل.';

export function cleanWaConfig(c: Partial<WaCloudConfig>, old?: WaCloudConfig | null): WaCloudConfig {
  const phoneId = String(c.phoneId ?? '').replace(/\D/g, '');
  const token = String(c.token ?? '').trim() || old?.token || '';
  const template = String(c.template ?? '').trim();
  const lang = String(c.lang ?? 'ar').trim() || 'ar';
  if (!/^\d{6,25}$/.test(phoneId)) throw new Error('Phone number ID لازم يكون أرقام (من WhatsApp Manager)');
  if (token.length < 20 || /\s/.test(token)) throw new Error('رمز الوصول (Access token) غير صالح');
  if (!/^[a-z0-9_]{1,512}$/.test(template)) throw new Error('اسم القالب: حروف إنكليزية صغيرة وأرقام و _ بس');
  if (!/^[a-z]{2,3}(_[A-Z]{2})?$/.test(lang)) throw new Error('رمز اللغة غير صالح (مثلاً ar)');
  return { phoneId, token, template, lang };
}

export function publicWaConfig(c: WaCloudConfig | null): WaCloudPublic | null {
  return c ? { phoneId: c.phoneId, template: c.template, lang: c.lang, hasToken: !!c.token } : null;
}

export type WaSendResult = { ok: true; id: string } | { ok: false; error: string };

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** رسالة قالب لرقم واحد (`to` بصيغة دولية أرقام بس). */
export async function waCloudSend(fetchFn: FetchLike, cfg: WaCloudConfig, to: string, params: string[]): Promise<WaSendResult> {
  if (!/^\d{8,15}$/.test(to)) return { ok: false, error: 'رقم غير صالح' };
  const body = {
    messaging_product: 'whatsapp',
    to,
    type: 'template',
    template: {
      name: cfg.template,
      language: { code: cfg.lang },
      components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text: text.slice(0, 1000) })) }],
    },
  };
  try {
    const r = await fetchFn(`${WA_GRAPH}/${cfg.phoneId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = (await r.json().catch(() => ({}))) as { messages?: { id?: string }[]; error?: { message?: string; code?: number } };
    if (r.ok && j.messages?.[0]?.id) return { ok: true, id: j.messages[0].id };
    return { ok: false, error: waErrorText(j.error?.code, j.error?.message, r.status) };
  } catch (e) {
    return { ok: false, error: `ما في اتصال بالإنترنت (${(e as Error).message})` };
  }
}

function waErrorText(code: number | undefined, message: string | undefined, status: number): string {
  if (code === 190 || status === 401) return 'رمز الوصول منتهي أو غلط: جدّده من إعدادات ميتا';
  if (code === 132001) return 'القالب مش موجود أو لسا ما انقبل بهاللغة';
  if (code === 132000) return 'عدد المتغيرات بالقالب لازم يكون 3 ({{1}} {{2}} {{3}})';
  if (code === 131026 || code === 131030) return 'الرقم ما عليه واتساب أو مش مسموح';
  if (code === 131047) return 'لازم قالب (ما مرق 24 ساعة على آخر رسالة منه)';
  if (code === 80007 || code === 130429 || code === 131048 || code === 131056) return 'وصلنا للحد المسموح من ميتا، كمّل بعدين';
  return message ? `ميتا: ${message}` : `خطأ ${status}`;
}
