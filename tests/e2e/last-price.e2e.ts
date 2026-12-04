import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// «حاطط راس مالو 8 دولار، هلق صار 7.79»: سعر الشراء بالدولار لازم يضل 8 حتى لو تغيّر سعر الصرف
test('purchase price typed in dollars stays the same after the rate changes', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'ألبسة', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('setRate', { date: '2026-01-01', currency: 'USD', kind: 'market', rate: 1200000 });
    await call('saveItem', { id: 'a', code: '0001', name: 'بنطال', kind: 'stock', unit: 'قطعة', price: 1200, priceCurrency: 'USD' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'a', qty: 5, unitCost: 1000000 }] });
    await nav(page, 'المواد');
    await page.locator('table.table tbody tr').first().click();
    await page.getByRole('tab', { name: 'الأسعار والوحدات' }).or(page.getByRole('button', { name: 'الأسعار والوحدات' })).first().click();
    const buy = page.locator('.field', { hasText: 'سعر الشراء ($)' }).locator('input');
    await buy.fill('8');
    await page.getByRole('button', { name: 'حفظ', exact: true }).click();
    await expect(page.getByText('تم الحفظ')).toBeVisible();
    // سعر الصرف بيتغيّر
    await call('setRate', { date: new Date().toISOString().slice(0, 10), currency: 'USD', kind: 'market', rate: 1232000 });
    await nav(page, 'الرئيسية');
    await nav(page, 'المواد');
    await expect(page.locator('table.table tbody tr').first()).toContainText('8.00');
    await page.locator('table.table tbody tr').first().click();
    await page.getByRole('tab', { name: 'الأسعار والوحدات' }).or(page.getByRole('button', { name: 'الأسعار والوحدات' })).first().click();
    await expect(buy).toHaveValue(/^8(\.0+)?$/);
    await page.screenshot({ path: 'test-results/last-price.png' });
  } finally {
    await close();
  }
});
