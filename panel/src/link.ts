// «ربط الموقع (API)»: لكل محل Durable Object لحالو فيه نسخة من المواد (بيرفعها البرنامج) وطلبات الموقع.
// موقع المحل بيقرا المواد وبيبعت طلبات بمفتاح الموقع (wzs_…)، والبرنامج بيرفع المواد وبيسحب الطلبات بمفتاح المزامنة (wzk_…).
// اللوحة الرئيسية (RegistryDO) هي اللي بتعطي المفاتيح وبتقول إذا الاشتراك شغّال (/internal/*، ما بيوصلها حدا من برّا).
import { DurableObject } from 'cloudflare:workers';

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha256 = async (t: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(t)));

/** مفتاح الربط: wzs_<link>_<سر> (الموقع) أو wzk_<link>_<سر> (البرنامج). */
export function parseLinkToken(token: string): { kind: 'site' | 'sync'; link: string } | null {
  const m = /^wz([sk])_([a-z0-9]{8,32})_[A-Za-z0-9]{24,64}$/.exec(token.trim());
  return m ? { kind: m[1] === 's' ? 'site' : 'sync', link: m[2]! } : null;
}

export function tokenOf(req: Request): string {
  const h = req.headers.get('Authorization') ?? '';
  const b = /^Bearer\s+(.+)$/i.exec(h)?.[1];
  if (b) return b.trim();
  return req.headers.get('X-Api-Key')?.trim() || new URL(req.url).searchParams.get('key')?.trim() || '';
}

export interface CatalogItem {
  id: string;
  code: string;
  name: string;
  category?: string;
  unit: string;
  barcode?: string;
  price: number;
  currency: string;
  units?: { name: string; factor: number; price: number }[];
  qty?: number;
  inStock: boolean;
}

interface OrderLine {
  id: string;
  code: string;
  name: string;
  qty: number;
  unit?: string;
  price: number;
  currency: string;
}

export interface SiteOrder {
  id: string;
  createdAt: string;
  status: 'new' | 'received';
  customer: { name: string; phone: string; address?: string; email?: string };
  notes?: string;
  ref?: string;
  lines: OrderLine[];
  totals: Record<string, number>;
  draft?: number;
  receivedAt?: string;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Api-Key',
  'Access-Control-Max-Age': '86400',
};

const out = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS } });

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : NaN);
const round = (v: number) => Math.round(v * 1e6) / 1e6;
const ORDER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ITEMS = 50_000;

export class LinkDO extends DurableObject {
  private sql: SqlStorage;
  private hits = { n: 0, t: 0 };
  private orderHits = new Map<string, { n: number; t: number }>();

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, code TEXT, barcode TEXT, category TEXT, name TEXT, v TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, created INTEGER NOT NULL, status TEXT NOT NULL, v TEXT NOT NULL)`);
  }

  private get(k: string): string | null {
    return this.sql.exec<{ v: string }>(`SELECT v FROM kv WHERE k = ?`, k).toArray()[0]?.v ?? null;
  }
  private set(k: string, v: string | null): void {
    if (v === null) this.sql.exec(`DELETE FROM kv WHERE k = ?`, k);
    else this.sql.exec(`INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`, k, v);
  }

  /** الاشتراك شغّال؟ (اللوحة الرئيسية بتحدّثه، والتاريخ بيتفحص هون كمان) */
  private active(): boolean {
    if (this.get('on') !== '1') return false;
    const until = this.get('until');
    return !until || Date.now() < Number(until);
  }

  override async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    try {
      if (path.startsWith('/internal/')) return await this.internal(path, req);
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      const now = Date.now();
      if (now - this.hits.t > 60_000) this.hits = { n: 0, t: now };
      if (++this.hits.n > 1200) return out({ error: 'too_many_requests', message: 'طلبات كتير، استنى دقيقة' }, 429);
      const token = tokenOf(req);
      const parsed = parseLinkToken(token);
      if (!parsed) return out({ error: 'unauthorized', message: 'مفتاح غير صالح' }, 401);
      const hash = await sha256(token);
      if (hash !== this.get(parsed.kind)) return out({ error: 'unauthorized', message: 'مفتاح غير صالح' }, 401);
      if (!this.active()) return out({ error: 'inactive', message: 'خدمة ربط الموقع غير مفعّلة لهذا المحل' }, 403);
      if (parsed.kind === 'sync') return await this.sync(path, req);
      return await this.site(path, req, url);
    } catch (e) {
      return out({ error: 'bad_request', message: (e as Error).message || 'خطأ' }, 400);
    }
  }

  // ── من اللوحة الرئيسية ──

  private async internal(path: string, req: Request): Promise<Response> {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (path === '/internal/register') {
      this.set('sync', str(body['sync'], 64));
      this.set('site', str(body['site'], 64));
    }
    if (path === '/internal/register' || path === '/internal/state') {
      this.set('on', body['on'] === true ? '1' : '0');
      this.set('until', typeof body['until'] === 'number' ? String(body['until']) : null);
      if (typeof body['name'] === 'string') this.set('name', str(body['name'], 120));
      return out({ ok: true });
    }
    if (path === '/internal/info') {
      const n = (q: string) => this.sql.exec<{ n: number }>(q).toArray()[0]?.n ?? 0;
      return out({ on: this.active(), items: n(`SELECT COUNT(*) AS n FROM items`), orders: n(`SELECT COUNT(*) AS n FROM orders`), pending: n(`SELECT COUNT(*) AS n FROM orders WHERE status = 'new'`), syncedAt: this.get('syncedAt') });
    }
    return out({ error: 'not_found' }, 404);
  }

  // ── البرنامج (مفتاح المزامنة) ──

  private async sync(path: string, req: Request): Promise<Response> {
    if (path === '/api/link/ping') return out({ ok: true, syncedAt: this.get('syncedAt') });
    if (path === '/api/link/catalog' && (req.method === 'PUT' || req.method === 'POST')) {
      const body = (await req.json()) as { shop?: { name?: unknown; currency?: unknown }; items?: unknown };
      if (!Array.isArray(body.items)) throw new Error('items لازم تكون قائمة');
      if (body.items.length > MAX_ITEMS) throw new Error(`أكتر من ${MAX_ITEMS} مادة`);
      const items = body.items.map(cleanItem).filter((x): x is CatalogItem => !!x);
      this.ctx.storage.transactionSync(() => {
        this.sql.exec(`DELETE FROM items`);
        for (const it of items) this.sql.exec(`INSERT OR REPLACE INTO items (id, code, barcode, category, name, v) VALUES (?, ?, ?, ?, ?, ?)`, it.id, it.code, it.barcode ?? '', it.category ?? '', it.name.toLowerCase(), JSON.stringify(it));
        if (body.shop) {
          const name = str(body.shop.name, 120);
          if (name) this.set('shopName', name);
          const cur = str(body.shop.currency, 8);
          if (cur) this.set('currency', cur);
        }
        this.set('syncedAt', new Date().toISOString());
      });
      return out({ ok: true, items: items.length });
    }
    if (path === '/api/link/orders' && req.method === 'GET') {
      const rows = this.sql.exec<{ v: string }>(`SELECT v FROM orders WHERE status = 'new' ORDER BY created LIMIT 50`).toArray();
      return out({ orders: rows.map((r) => JSON.parse(r.v) as SiteOrder) });
    }
    if (path === '/api/link/ack' && req.method === 'POST') {
      const body = (await req.json()) as { ids?: unknown; drafts?: Record<string, unknown> };
      const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 200) : [];
      let n = 0;
      for (const id of ids) {
        const row = this.sql.exec<{ v: string }>(`SELECT v FROM orders WHERE id = ?`, id).toArray()[0];
        if (!row) continue;
        const o = JSON.parse(row.v) as SiteOrder;
        o.status = 'received';
        o.receivedAt = new Date().toISOString();
        const d = num(body.drafts?.[id]);
        if (Number.isInteger(d)) o.draft = d;
        this.sql.exec(`UPDATE orders SET status = 'received', v = ? WHERE id = ?`, JSON.stringify(o), id);
        n++;
      }
      return out({ ok: true, acked: n });
    }
    return out({ error: 'not_found' }, 404);
  }

  // ── موقع المحل (مفتاح الموقع) ──

  private async site(path: string, req: Request, url: URL): Promise<Response> {
    const item = (id: string): CatalogItem | null => {
      const r = this.sql.exec<{ v: string }>(`SELECT v FROM items WHERE id = ? OR code = ? OR (barcode != '' AND barcode = ?) LIMIT 1`, id, id, id).toArray()[0];
      return r ? (JSON.parse(r.v) as CatalogItem) : null;
    };
    if (req.method === 'GET' && path === '/api/v1/shop') {
      const n = this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM items`).toArray()[0]?.n ?? 0;
      return out({ name: this.get('shopName') ?? this.get('name') ?? '', currency: this.get('currency') ?? '', products: n, updatedAt: this.get('syncedAt') });
    }
    if (req.method === 'GET' && path === '/api/v1/categories') {
      const rows = this.sql.exec<{ category: string; n: number }>(`SELECT category, COUNT(*) AS n FROM items WHERE category != '' GROUP BY category ORDER BY category`).toArray();
      return out({ categories: rows.map((r) => ({ name: r.category, products: r.n })) });
    }
    if (req.method === 'GET' && path === '/api/v1/products') {
      const q = str(url.searchParams.get('q'), 80).toLowerCase();
      const cat = str(url.searchParams.get('category'), 80);
      const inStock = url.searchParams.get('in_stock') === '1' || url.searchParams.get('in_stock') === 'true';
      const limit = Math.min(200, Math.max(1, Math.floor(num(url.searchParams.get('limit'))) || 50));
      const page = Math.max(1, Math.floor(num(url.searchParams.get('page'))) || 1);
      const where: string[] = [];
      const args: unknown[] = [];
      if (q) {
        where.push(`(name LIKE ? OR code = ? OR barcode = ?)`);
        args.push(`%${q.replace(/[%_]/g, '')}%`, q, q);
      }
      if (cat) {
        where.push(`category = ?`);
        args.push(cat);
      }
      const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
      let rows = this.sql.exec<{ v: string }>(`SELECT v FROM items ${w} ORDER BY category, name`, ...args).toArray().map((r) => JSON.parse(r.v) as CatalogItem);
      if (inStock) rows = rows.filter((r) => r.inStock);
      return out({ page, limit, total: rows.length, products: rows.slice((page - 1) * limit, page * limit) });
    }
    const mp = /^\/api\/v1\/products\/([^/]+)$/.exec(path);
    if (req.method === 'GET' && mp) {
      const it = item(decodeURIComponent(mp[1]!));
      return it ? out(it) : out({ error: 'not_found', message: 'المادة غير موجودة' }, 404);
    }
    if (req.method === 'POST' && path === '/api/v1/orders') {
      const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
      const now = Date.now();
      const h = this.orderHits.get(ip);
      if (!h || now - h.t > 60_000) this.orderHits.set(ip, { n: 1, t: now });
      else if (++h.n > 30) return out({ error: 'too_many_requests', message: 'طلبات كتير، استنى دقيقة' }, 429);
      if (this.orderHits.size > 2000) this.orderHits.clear();
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body) throw new Error('الطلب لازم يكون JSON');
      const c = (body['customer'] ?? {}) as Record<string, unknown>;
      const customer = { name: str(c['name'], 80), phone: str(c['phone'], 30), ...(str(c['address'], 300) ? { address: str(c['address'], 300) } : {}), ...(str(c['email'], 120) ? { email: str(c['email'], 120) } : {}) };
      if (!customer.name) throw new Error('customer.name مطلوب');
      if (!customer.phone) throw new Error('customer.phone مطلوب');
      const raw = Array.isArray(body['items']) ? body['items'] : Array.isArray(body['lines']) ? body['lines'] : [];
      if (!raw.length) throw new Error('items فاضية');
      if (raw.length > 200) throw new Error('أكتر من 200 سطر');
      const lines: OrderLine[] = [];
      const totals: Record<string, number> = {};
      for (const l of raw as Record<string, unknown>[]) {
        const key = str(l?.['id'], 80) || str(l?.['code'], 80) || str(l?.['barcode'], 80);
        const it = key ? item(key) : null;
        if (!it) return out({ error: 'unknown_product', message: `المادة غير موجودة: ${key}`, product: key }, 422);
        const qty = num(l['qty'] ?? l['quantity']);
        if (!(qty > 0) || qty > 100000) return out({ error: 'bad_qty', message: `كمية غير صالحة: ${it.name}`, product: it.id }, 422);
        const unitName = str(l['unit'], 40);
        const u = unitName && unitName !== it.unit ? it.units?.find((x) => x.name === unitName) : undefined;
        if (unitName && unitName !== it.unit && !u) return out({ error: 'bad_unit', message: `وحدة غير معروفة: ${unitName}`, product: it.id }, 422);
        const price = u ? u.price : it.price;
        lines.push({ id: it.id, code: it.code, name: it.name, qty: round(qty), ...(u ? { unit: u.name } : { unit: it.unit }), price, currency: it.currency });
        totals[it.currency] = round((totals[it.currency] ?? 0) + price * qty);
      }
      let id = '';
      for (let i = 0; i < 5 && (!id || this.sql.exec(`SELECT 1 FROM orders WHERE id = ?`, id).toArray().length); i++) {
        id = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => ORDER_ALPHABET[b % ORDER_ALPHABET.length]).join('');
      }
      const order: SiteOrder = { id, createdAt: new Date().toISOString(), status: 'new', customer, ...(str(body['notes'], 500) ? { notes: str(body['notes'], 500) } : {}), ...(str(body['ref'], 60) ? { ref: str(body['ref'], 60) } : {}), lines, totals };
      this.sql.exec(`INSERT INTO orders (id, created, status, v) VALUES (?, ?, 'new', ?)`, id, now, JSON.stringify(order));
      // الطلبات القديمة (أكتر من 180 يوم ووصلت للبرنامج) بتنمسح
      this.sql.exec(`DELETE FROM orders WHERE status = 'received' AND created < ?`, now - 180 * 86400_000);
      return out(publicOrder(order), 201);
    }
    const mo = /^\/api\/v1\/orders\/([A-Za-z0-9]+)$/.exec(path);
    if (req.method === 'GET' && mo) {
      const r = this.sql.exec<{ v: string }>(`SELECT v FROM orders WHERE id = ?`, mo[1]!.toUpperCase()).toArray()[0];
      return r ? out(publicOrder(JSON.parse(r.v) as SiteOrder)) : out({ error: 'not_found', message: 'الطلب غير موجود' }, 404);
    }
    return out({ error: 'not_found', message: 'المسار غير موجود' }, 404);
  }
}

function publicOrder(o: SiteOrder) {
  return { id: o.id, status: o.status, createdAt: o.createdAt, ...(o.receivedAt ? { receivedAt: o.receivedAt } : {}), ...(o.ref ? { ref: o.ref } : {}), lines: o.lines, totals: o.totals };
}

function cleanItem(v: unknown): CatalogItem | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const id = str(o['id'], 80);
  const name = str(o['name'], 200);
  const price = num(o['price']);
  if (!id || !name || !Number.isFinite(price)) return null;
  const units = Array.isArray(o['units'])
    ? (o['units'] as Record<string, unknown>[])
        .map((u) => ({ name: str(u?.['name'], 40), factor: num(u?.['factor']), price: num(u?.['price']) }))
        .filter((u) => u.name && u.factor > 0 && Number.isFinite(u.price))
        .slice(0, 10)
    : [];
  const qty = num(o['qty']);
  return {
    id,
    code: str(o['code'], 80),
    name,
    ...(str(o['category'], 80) ? { category: str(o['category'], 80) } : {}),
    unit: str(o['unit'], 40),
    ...(str(o['barcode'], 80) ? { barcode: str(o['barcode'], 80) } : {}),
    price: round(price),
    currency: str(o['currency'], 8),
    ...(units.length ? { units } : {}),
    ...(Number.isFinite(qty) ? { qty: round(qty) } : {}),
    inStock: o['inStock'] !== false,
  };
}
