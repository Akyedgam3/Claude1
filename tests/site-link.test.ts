import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { apiActive, RegistryCore } from '../admin/registry-core';
import { catalogHash, siteLinkHandlers, type SiteLinkConfig, type SiteOrder } from '../src/app/site-link';
import { DEFAULT_CURRENCIES, Ledger, chartFor, defaultTaxes } from '../src/core';
import { parseFeed, publicKeyFromPrivate } from '../src/license/format';
import { buildSiteCatalog, siteOrderDraft } from '../src/renderer/src/components/siteLink';

// «ربط الموقع (API)»: الاشتراك باللوحة، المفاتيح، رفع المواد، وطلبات الموقع ← مسودات

const key = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const pub = publicKeyFromPrivate(key);

describe('registry: ربط الموقع subscription', () => {
  it('opens with a stable link id, extends, reaches the feed, survives reissue, and stops', () => {
    const reg = new RegistryCore({ customers: [], agents: [] }, key);
    const c = reg.add({ name: 'محل', machineId: '1A2B-3C4D-5E6F-7A8B', plan: 'annual' });
    expect(apiActive(c)).toBe(false);
    reg.setApiPlan(c.id, 'monthly');
    expect(apiActive(c)).toBe(true);
    const link = c.apiLink!;
    expect(link).toMatch(/^[a-z0-9]{20}$/);
    const first = new Date(c.apiUntil!).getTime();
    reg.setApiPlan(c.id, 'monthly');
    expect(new Date(c.apiUntil!).getTime() - first).toBeGreaterThan(29 * 86_400_000);
    expect(c.apiLink).toBe(link);
    expect(parseFeed(reg.buildFeed().text, pub)!.entries[c.id]!.api).toBe(true);
    // إعادة الإصدار: نفس الربط (مفتاح الموقع ما بيخرب)
    const n = reg.reissue(c.id);
    expect(n.apiLink).toBe(link);
    expect(apiActive(n)).toBe(true);
    // الإيقاف المؤقت بيوقف الربط كمان
    reg.setStatus(n.id, 'suspended');
    expect(apiActive(n)).toBe(false);
    reg.setStatus(n.id, 'active');
    reg.setApiPlan(n.id, 'lifetime');
    expect(n.apiUntil).toBeNull();
    expect(() => reg.setApiPlan(n.id, 'annual')).toThrow(/دائم/);
    reg.setApiPlan(n.id, 'off');
    expect(apiActive(n)).toBe(false);
    expect(parseFeed(reg.buildFeed().text, pub)!.entries[n.id]!.api).toBeUndefined();
  });
});

describe('site link client', () => {
  const make = (available = true) => {
    let cfg: SiteLinkConfig | null = null;
    const calls: { url: string; method: string; auth?: string; body?: unknown }[] = [];
    const orders: SiteOrder[] = [];
    const h = siteLinkHandlers({
      panel: 'https://panel.test',
      available: () => available,
      licenseKey: () => 'LONG-KEY',
      read: () => cfg,
      write: (c) => (cfg = c),
      fetch: async (url, init) => {
        const body = init?.body ? JSON.parse(init.body) : undefined;
        calls.push({ url, method: init?.method ?? 'GET', auth: init?.headers?.['Authorization'], body });
        const path = url.replace('https://panel.test', '');
        const res = (status: number, data: unknown) => ({ ok: status < 300, status, json: async () => data, text: async () => JSON.stringify(data) });
        if (path === '/api/link/register') return body.key === 'LONG-KEY' ? res(200, { sync: `wzk_abc_${calls.length}`, site: `wzs_abc_${calls.length}`, base: 'https://panel.test/api/v1' }) : res(403, { error: 'no' });
        if (path === '/api/link/catalog') return res(200, { ok: true });
        if (path === '/api/link/orders') return res(200, { orders });
        if (path === '/api/link/ack') return res(200, { acked: body.ids.length });
        return res(404, {});
      },
    });
    return { h, calls, orders, cfg: () => cfg };
  };

  it('needs the add-on, registers once, rotates on request, and hides the sync key', async () => {
    expect(make(false).h['site:auto']()).toBeNull();
    await expect(make(false).h['site:setup'](true)).rejects.toThrow(/غير مفعّلة/);
    const { h, calls, cfg } = make();
    const s = await h['site:setup'](true);
    expect(s.enabled).toBe(true);
    expect(s.config!.site).toBe('wzs_abc_1');
    expect(JSON.stringify(s)).not.toContain('wzk_');
    await h['site:setup'](true);
    expect(calls.length).toBe(1); // ما بيسجّل مرة تانية
    await h['site:setup'](true, true);
    expect(cfg()!.site).toBe('wzs_abc_2');
    await h['site:setup'](false);
    expect(cfg()).toBeNull();
  });

  it('pushes only when the catalog changes, pulls and acks orders with the sync key', async () => {
    const { h, calls, orders } = make();
    await h['site:setup'](true);
    const cat = { shop: { name: 'محل', currency: 'SYP' }, items: [{ id: 'a', code: '1', name: 'رز', unit: 'كيلو', price: 12.5, currency: 'SYP', inStock: true }] };
    expect((await h['site:push'](cat)).pushed).toBe(true);
    expect((await h['site:push'](cat)).pushed).toBe(false);
    expect((await h['site:push']({ ...cat, items: [{ ...cat.items[0]!, price: 13 }] })).pushed).toBe(true);
    expect(calls.filter((c) => c.url.endsWith('/catalog')).every((c) => c.method === 'PUT' && c.auth === 'Bearer wzk_abc_1')).toBe(true);
    expect(catalogHash(cat)).not.toBe(catalogHash({ ...cat, items: [] }));
    orders.push({ id: 'ABCD2345', createdAt: '', status: 'new', customer: { name: 'سامر', phone: '0944 111 222' }, lines: [], totals: {} });
    expect((await h['site:pull']()).map((o) => o.id)).toEqual(['ABCD2345']);
    expect((await h['site:ack'](['ABCD2345'], { ABCD2345: 3 })).acked).toBe(1);
    expect(calls.at(-1)!.body).toEqual({ ids: ['ABCD2345'], drafts: { ABCD2345: 3 } });
  });
});

describe('catalog and order drafts', () => {
  const shop = () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'محل الخير', activity: 'supermarket', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('supermarket'), defaultTaxes());
    l.loadDemoData();
    return l;
  };

  it('lists sellable priced items with stock, never hidden or not-for-sale ones', () => {
    const l = shop();
    const all = Object.values(l.state.items);
    const [hidden, noSale] = all.filter((i) => i.price > 0);
    l.saveItem({ ...hidden!, hidden: true });
    l.saveItem({ ...noSale!, noSale: true });
    const cat = buildSiteCatalog(l.state, { list: '', showQty: true });
    expect(cat.shop.name).toBe('محل الخير');
    expect(cat.items.length).toBeGreaterThan(5);
    expect(cat.items.some((i) => i.id === hidden!.id || i.id === noSale!.id)).toBe(false);
    const rice = cat.items.find((i) => l.state.stock[i.id]?.totalQty)!;
    expect(rice.qty).toBe(l.state.stock[rice.id]!.totalQty);
    expect(rice.price).toBeGreaterThan(0);
    // بدون الكمية: «متوفر» بس
    expect(buildSiteCatalog(l.state, { list: '' }).items.every((i) => i.qty === undefined)).toBe(true);
  });

  it('turns a website order into a sale draft linked to the customer by phone', () => {
    const l = shop();
    const cat = buildSiteCatalog(l.state, { list: '' });
    const [a, b] = cat.items;
    const party = Object.values(l.state.parties).find((p) => p.kind === 'customer' && p.phone)!;
    const order: SiteOrder = {
      id: 'WEB12345',
      createdAt: new Date().toISOString(),
      status: 'new',
      customer: { name: 'زبون الموقع', phone: '+963 ' + party.phone!.replace(/^0/, ''), address: 'دمشق، المزة' },
      notes: 'بسرعة',
      lines: [
        { id: a!.id, code: a!.code, name: a!.name, qty: 2, price: a!.price, currency: a!.currency, unit: a!.unit },
        { id: b!.id, code: b!.code, name: b!.name, qty: 1, price: b!.price, currency: b!.currency, unit: b!.unit },
      ],
      totals: {},
    };
    const d = l.saveDraft(siteOrderDraft(l.state, order) as never);
    expect(d.kind).toBe('sale');
    expect(d.partyId).toBe(party.id);
    expect(d.notes).toContain('WEB12345');
    expect(d.notes).toContain('المزة');
    expect(d.lines.length).toBe(2);
    expect(d.lines[0]!.qty).toBe(2);
    const minor = (v: number, c: string) => Math.round(v * 10 ** l.state.currencies[c]!.decimals);
    if (a!.currency === b!.currency) expect(d.total).toBe(2 * minor(a!.price, a!.currency) + minor(b!.price, b!.currency));
    // زبون جديد: بدون حساب، والاسم عالمسودة
    const d2 = l.saveDraft(siteOrderDraft(l.state, { ...order, id: 'WEB99999', customer: { name: 'حدا جديد', phone: '0999 000 111' } }) as never);
    expect(d2.partyId).toBeNull();
    expect(d2.title).toBe('حدا جديد');
  });
});
