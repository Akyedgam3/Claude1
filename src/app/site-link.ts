// «ربط الموقع (API)»: خدمة إضافية مدفوعة (بتنفتح من لوحة الإدارة متل «عن بعد»).
// البرنامج (الجهاز الرئيسي) بيرفع المواد والأسعار للوحة، وموقع المحل بيقراها بمفتاح الموقع وبيبعت طلبات،
// والبرنامج بيسحب الطلبات وبيحطها مسودات فواتير. اللوحة ما بتشوف غير المواد اللي بتنرفع.
// نفس الكود للكمبيوتر (main) والجوال (host)؛ الشبكة والتخزين بينحقنوا.

export interface SiteCatalogItem {
  id: string;
  code: string;
  name: string;
  category?: string;
  unit: string;
  barcode?: string;
  /** السعر بالعملة (بالوحدة الكبيرة، مش أصغر وحدة) */
  price: number;
  currency: string;
  units?: { name: string; factor: number; price: number }[];
  qty?: number;
  inStock: boolean;
}

export interface SiteCatalog {
  shop: { name: string; currency: string };
  items: SiteCatalogItem[];
}

export interface SiteOrder {
  id: string;
  createdAt: string;
  status: 'new' | 'received';
  customer: { name: string; phone: string; address?: string; email?: string };
  notes?: string;
  ref?: string;
  lines: { id: string; code: string; name: string; qty: number; unit?: string; price: number; currency: string }[];
  totals: Record<string, number>;
}

/** إعدادات الربط لكل شركة (على الجهاز الرئيسي بس). */
export interface SiteLinkConfig {
  /** مفتاح المزامنة (البرنامج) ومفتاح الموقع (بينعطى لمبرمج الموقع) */
  sync: string;
  site: string;
  base: string;
  /** قائمة الأسعار اللي بتنعرض بالموقع ('' = المفرق) */
  list?: string;
  /** الكميات بتطلع بالموقع (وإلا «متوفر/مش متوفر» بس) */
  showQty?: boolean;
  /** بس المواد اللي إلها رصيد */
  inStockOnly?: boolean;
  /** بصمة آخر نسخة انرفعت ووقتها */
  hash?: string;
  syncedAt?: string;
  error?: string;
}

export type SiteLinkPublic = Omit<SiteLinkConfig, 'sync' | 'hash'>;

export interface SiteLinkStatus {
  available: boolean;
  enabled: boolean;
  config: SiteLinkPublic | null;
}

type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

export interface SiteLinkDeps {
  fetch: FetchLike;
  /** عنوان اللوحة (بدون / بالآخر) */
  panel: string;
  available: () => boolean;
  licenseKey: () => string | null;
  read: () => SiteLinkConfig | null;
  write: (c: SiteLinkConfig | null) => void;
}

const publicOf = (c: SiteLinkConfig | null): SiteLinkPublic | null => {
  if (!c) return null;
  const { sync: _s, hash: _h, ...rest } = c;
  return rest;
};

async function call<T>(d: SiteLinkDeps, path: string, init: { method?: string; token?: string; body?: unknown } = {}): Promise<T> {
  let r;
  try {
    r = await d.fetch(`${d.panel}${path}`, {
      method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch {
    throw new Error('ما في اتصال بالإنترنت');
  }
  const data = (await r.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!r.ok) throw new Error(data.message || data.error || `خطأ ${r.status}`);
  return data as T;
}

/** بصمة سريعة للنسخة (حتى ما نرفع نفس الشي كل دقيقة). */
export function catalogHash(c: SiteCatalog): string {
  const s = JSON.stringify(c);
  let h1 = 0x811c9dc5;
  let h2 = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = (h2 * 31 + ch) | 0;
  }
  return `${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}${s.length}`;
}

/** قنوات «ربط الموقع» (site:*) — نفسها بالكمبيوتر والجوال. */
export function siteLinkHandlers(d: SiteLinkDeps) {
  const status = (): SiteLinkStatus => ({ available: d.available(), enabled: !!d.read(), config: publicOf(d.read()) });
  const need = (): SiteLinkConfig => {
    if (!d.available()) throw new Error('خدمة ربط الموقع غير مفعّلة في ترخيصك');
    const c = d.read();
    if (!c) throw new Error('ربط الموقع مش مشغّل على هالشركة');
    return c;
  };
  return {
    'site:status': () => status(),
    /** للمزامنة بالخلفية (بأي مستخدم): إعدادات العرض بس، بدون المفاتيح. */
    'site:auto': () => {
      const c = d.available() ? d.read() : null;
      return c ? { list: c.list ?? '', showQty: !!c.showQty, inStockOnly: !!c.inStockOnly, syncedAt: c.syncedAt ?? '' } : null;
    },
    /** تشغيل (أول مرة بيجيب مفاتيح من اللوحة) أو إيقاف، و`rotate` = مفاتيح جديدة (القديمة بتوقف). */
    'site:setup': async (enable: boolean, rotate?: boolean) => {
      if (!enable) {
        d.write(null);
        return status();
      }
      if (!d.available()) throw new Error('خدمة ربط الموقع غير مفعّلة في ترخيصك. تواصل معنا لتفعيلها.');
      const old = d.read();
      if (old && !rotate) return status();
      const key = d.licenseKey();
      if (!key) throw new Error('البرنامج مش مفعّل');
      const r = await call<{ sync: string; site: string; base: string }>(d, '/api/link/register', { body: { key } });
      d.write({ ...(old ?? {}), sync: r.sync, site: r.site, base: r.base, hash: '', syncedAt: '' } as SiteLinkConfig);
      return status();
    },
    'site:options': (o: { list?: string; showQty?: boolean; inStockOnly?: boolean }) => {
      const c = need();
      d.write({ ...c, list: String(o?.list ?? ''), showQty: !!o?.showQty, inStockOnly: !!o?.inStockOnly, hash: '' });
      return status();
    },
    /** رفع المواد (إذا تغيّرت، أو كل 6 ساعات حتى لو ما تغيّرت). */
    'site:push': async (catalog: SiteCatalog, force?: boolean) => {
      const c = need();
      const hash = catalogHash(catalog);
      const fresh = c.syncedAt && Date.now() - new Date(c.syncedAt).getTime() < 6 * 3600_000;
      if (!force && c.hash === hash && fresh) return { pushed: false, items: catalog.items.length };
      try {
        await call(d, '/api/link/catalog', { method: 'PUT', token: c.sync, body: catalog });
      } catch (e) {
        d.write({ ...c, error: (e as Error).message });
        throw e;
      }
      d.write({ ...need(), hash, syncedAt: new Date().toISOString(), error: '' });
      return { pushed: true, items: catalog.items.length };
    },
    'site:pull': async () => {
      const c = need();
      const r = await call<{ orders: SiteOrder[] }>(d, '/api/link/orders', { token: c.sync });
      return Array.isArray(r.orders) ? r.orders : [];
    },
    'site:ack': async (ids: string[], drafts?: Record<string, number>) => {
      const c = need();
      return call<{ acked: number }>(d, '/api/link/ack', { token: c.sync, body: { ids: (ids ?? []).map(String), drafts: drafts ?? {} } });
    },
  };
}
