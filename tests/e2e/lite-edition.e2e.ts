import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { signFeed } from '../../src/license/license';
import { activate, createCompany, launch, nav } from './helpers';

// «وزن المبسّط»: رخصة `lite` بالقائمة الموقّعة ← الشاشات السريعة بس، والترقية بتفتح الباقي.
const devKey = fs.readFileSync(path.resolve('dev-keys/license-private.dev.pem'), 'utf8');

test('lite edition: only the quick screens, then upgrade opens everything', async () => {
  let lite = true;
  const server = http.createServer((_req, res) =>
    res.end(signFeed({ v: 1, issuedAt: new Date().toISOString(), entries: { 'lic-lite': { status: 'active', ...(lite ? { lite: true } : {}) } } }, devKey)),
  );
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;
  const { page, close } = await launch({ feedUrl: `http://127.0.0.1:${port}/feed.txt` });
  try {
    await activate(page, { id: 'lic-lite' });
    await createCompany(page, { name: 'دكانة أبو علي', activity: 'سوبرماركت' });
    const side = page.locator('aside.sidebar nav');
    await expect(page.locator('[data-lite]')).toBeVisible({ timeout: 20_000 });
    for (const k of ['pos', 'sale', 'debts', 'parties', 'cashbox', 'items']) await expect(side.locator(`[data-nav="${k}"]`)).toBeVisible();
    for (const k of ['journal', 'accounts', 'management', 'stock']) await expect(side.locator(`[data-nav="${k}"]`)).toHaveCount(0);
    // الرئيسية: ما في أزرار لشاشات مقفولة (لوحة الإدارة، عرض سعر)
    await expect(page.locator('.dash-mgmt')).toHaveCount(0);
    await expect(page.locator('.quick-actions button', { hasText: 'عرض سعر' })).toHaveCount(0);
    await expect(page.locator('.quick-actions button', { hasText: 'نقطة البيع' })).toBeVisible();
    await nav(page, 'الديون');
    await page.screenshot({ path: 'test-results/screens/lite-edition.png' });
    // الترقية من اللوحة: القائمة الجديدة بتوصل وبتنفتح الأقسام
    lite = false;
    await page.evaluate(() => window.mizan.invoke('license:refresh').catch(() => undefined));
    await expect(page.locator('[data-lite]')).toHaveCount(0, { timeout: 20_000 });
    await expect(side.locator('[data-nav="journal"]')).toBeVisible();
  } finally {
    await close();
    server.close();
  }
});
