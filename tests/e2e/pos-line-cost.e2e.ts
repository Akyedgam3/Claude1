import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// زبون: «رأس المال» بسطر السلة كان فوق السعر بنفس المكان (ما بينقروا)
test('POS cart line shows price and cost without overlapping', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل رأس المال', activity: 'سوبرماركت' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'q1', code: 'Q1', name: 'نقاصة براندLDNIO', kind: 'stock', unit: 'قطعة', price: 65000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'q1', qty: 10, unitCost: 28800 }] });
    await nav(page, 'نقطة البيع');
    await page.locator('.pos-item', { hasText: 'نقاصة' }).first().click();
    await page.getByRole('button', { name: 'أرني رأس المال' }).click();
    const line = page.locator('.pos-line.cart-line').first();
    const price = line.locator('small').first();
    const cost = line.locator('small.pos-line-cost');
    await expect(cost).toContainText('رأس المال');
    const a = (await price.boundingBox())!;
    const b = (await cost.boundingBox())!;
    expect(b.y).toBeGreaterThanOrEqual(a.y + a.height - 1);
    await line.screenshot({ path: 'test-results/screens/pos-line-cost.png' });
  } finally {
    await close();
  }
});
