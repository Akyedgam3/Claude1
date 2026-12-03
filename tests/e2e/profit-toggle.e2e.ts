import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// طلب صاحب المشروع: ربح الفاتورة مخفي افتراضياً بكل فاتورة، وزر «إظهار ربح الفاتورة» / «إخفاء»
test('invoice profit is hidden by default and toggles per invoice', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'a', code: '0001', name: 'ماوس', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'a', qty: 10, unitCost: 600 }] });
    await call('postInvoice', { kind: 'sale', date: '2026-11-10', lines: [{ itemId: 'a', qty: 1, price: 1000 }] });
    await call('postInvoice', { kind: 'sale', date: '2026-11-11', lines: [{ itemId: 'a', qty: 2, price: 1000 }] });
    await nav(page, 'سجل الفواتير');
    await page.locator('table.table tbody tr').first().click();
    await expect(page.locator('.profit-box')).toHaveCount(0);
    await page.getByRole('button', { name: 'إظهار ربح الفاتورة' }).click();
    await expect(page.locator('.profit-box')).toContainText('ربح هالفاتورة');
    await page.screenshot({ path: 'test-results/profit-shown.png' });
    await page.locator('.profit-box').getByRole('button', { name: 'إخفاء' }).click();
    await expect(page.locator('.profit-box')).toHaveCount(0);
    // فاتورة تانية: بتفتح مخفية
    await page.getByRole('button', { name: 'إظهار ربح الفاتورة' }).click();
    await nav(page, 'سجل الفواتير');
    await page.locator('table.table tbody tr').nth(1).click();
    await expect(page.locator('.profit-box')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'إظهار ربح الفاتورة' })).toBeVisible();
  } finally {
    await close();
  }
});
