import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// «تعديل بضاعة أول المدة: الأسماء ما عم تبين كاملة»
test('editing opening stock shows long item names in full', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل اللابتوبات', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const d = new Date().toISOString().slice(0, 10);
    const name = 'Lenovo V15 G4 IRU i5-13420H-8GB DDR5-512GB-15.6 FHD';
    await call('saveItems', [{ id: 'l1', code: 'L1', name, kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP' }]);
    await call('postOpeningBalances', { date: d, stock: [{ itemId: 'l1', qty: 2, unitCost: 100 }] });
    await nav(page, 'الجرد وعمليات المخزون');
    await page.getByRole('button', { name: 'السجل', exact: true }).click();
    await page.locator('table.table tbody tr').filter({ hasText: 'بضاعة أول المدة' }).first().click();
    await page.locator('.modal').getByRole('button', { name: 'تعديل', exact: true }).click();
    const input = page.locator('[data-edit-adj] .picker input').first();
    await expect(input).toHaveValue(name);
    await expect(input).toHaveAttribute('title', name);
    const fits = await input.evaluate((el: HTMLInputElement) => el.scrollWidth <= el.clientWidth + 1);
    expect(fits).toBe(true);
    await page.screenshot({ path: 'test-results/edit-adjust-names.png' });
  } finally {
    await close();
  }
});
