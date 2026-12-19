import { expect, test } from '@playwright/test';
import { createCompany, launch, nav, toast } from './helpers';

// «ربط الموقع (API)» من أول لآخر: المدير بيفتح الخدمة ← البرنامج بيرفع المواد ← «الموقع» بيبعت طلب ← بيوصل مسودة.
// بيحتاج اللوحة شغالة محلياً بمفتاح التطوير (متل redeem.e2e.ts):
// cd panel && npx wrangler dev --port 8789 (حساب owner / StrongPass123 ومفتاح التطوير مرفوع)، ثم PANEL_URL=http://127.0.0.1:8789
const PANEL = process.env['PANEL_URL'];

async function owner(): Promise<(path: string, body?: unknown) => Promise<any>> {
  const login = await fetch(`${PANEL}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Wazn': '1' }, body: JSON.stringify({ username: 'owner', password: 'StrongPass123' }) });
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0]!;
  return async (path, body) => {
    const r = await fetch(`${PANEL}${path}`, body === undefined ? { headers: { Cookie: cookie } } : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Wazn': '1', Cookie: cookie }, body: JSON.stringify(body) });
    return r.json();
  };
}

test('website orders arrive as sale drafts', async () => {
  test.skip(!PANEL, 'needs the panel running locally (PANEL_URL)');
  test.setTimeout(240_000);
  process.env['MIZAN_REDEEM_URL'] = `${PANEL}/api/redeem`;
  process.env['WAZN_PANEL_URL'] = PANEL!;
  const admin = await owner();
  const card = await admin('/api/cards', { name: 'متجر أونلاين', plan: 'annual', devices: 2 });
  const a = await launch({ feedUrl: `${PANEL}/feed.txt` });
  try {
    const p = a.page;
    await p.locator('textarea').fill(card.code ?? card.card.code);
    await p.getByRole('button', { name: 'تفعيل', exact: true }).click();
    await expect(p.getByText('شركة جديدة')).toBeVisible({ timeout: 20000 });

    // المدير بيفتح «ربط الموقع» لهالزبون وبينشر القائمة
    const st = await admin('/api/state');
    const c = st.customers.find((x: { name: string; removed?: boolean }) => x.name === 'متجر أونلاين' && !x.removed);
    await admin(`/api/customers/${c.id}/api`, { plan: 'monthly' });
    await admin('/api/publish', {});
    await p.evaluate(() => (window as unknown as { mizan: { invoke: (c: string) => Promise<unknown> } }).mizan.invoke('license:refresh'));

    await createCompany(p, { name: 'متجر أونلاين', activity: 'سوبرماركت', demo: true });
    await nav(p, 'الإعدادات');
    await p.getByRole('button', { name: 'ربط الموقع (API)' }).click();
    await p.locator('label.check', { hasText: 'تشغيل ربط الموقع' }).locator('input').click();
    await toast(p, 'ربط الموقع اشتغل');
    const key = (await p.locator('.site-link .kv', { hasText: 'مفتاح الموقع' }).locator('strong').innerText()).trim();
    expect(key).toMatch(/^wzs_/);
    const site = (path: string, body?: unknown) =>
      fetch(`${PANEL}${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }).then((r) => r.json() as Promise<any>);

    // المواد وصلت للموقع
    await expect.poll(async () => (await site('/api/v1/shop')).products ?? 0, { timeout: 30000 }).toBeGreaterThan(5);
    expect((await site('/api/v1/shop')).name).toBe('متجر أونلاين');
    const { products } = await site('/api/v1/products?in_stock=1&limit=5');
    const [x, y] = products;
    expect(x.price).toBeGreaterThan(0);
    await expect(p.locator('.site-link .kv', { hasText: 'آخر تحديث' })).not.toContainText('لسا');

    // زبون من الموقع بيطلب
    const order = await site('/api/v1/orders', { customer: { name: 'زبون الموقع', phone: '0999 123 456', address: 'حمص' }, notes: 'التوصيل المسا', items: [{ id: x.id, qty: 2 }, { code: y.code, qty: 1 }] });
    expect(order.status).toBe('new');
    await p.evaluate(() => window.dispatchEvent(new Event('wazn:site-changed')));
    await toast(p, 'وصل طلب جديد من الموقع');
    await expect.poll(async () => (await site(`/api/v1/orders/${order.id}`)).status, { timeout: 20000 }).toBe('received');

    // المسودة بسجل الفواتير، وبتنفتح بالفاتورة بالمواد
    await nav(p, 'سجل الفواتير');
    await p.getByRole('button', { name: /المسودات \(1\)/ }).click();
    const row = p.locator('.drafts-table tbody tr', { hasText: 'زبون الموقع' });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /فتح واعتماد/ }).click();
    await expect(p.locator('.draft-banner')).toContainText('المسودة رقم');
    await expect(p.locator('table.lines tbody tr').first().locator('.qty-cell input').first()).toHaveValue('2');
    await p.getByRole('button', { name: /اعتماد المسودة كفاتورة/ }).click();
    await toast(p, /انعتمدت المسودة/);
  } finally {
    delete process.env['MIZAN_REDEEM_URL'];
    delete process.env['WAZN_PANEL_URL'];
    await a.close();
  }
});
