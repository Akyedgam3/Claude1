import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// زبون: «قسم الميزانية كله ثابت ما بقدر أدخل عشي»: كبسة على أي حساب بتفتح كشف حسابو (حركاتو) من أول يوم
test('balance sheet and trial balance: click an account to see its movements', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل الميزانية', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'a', code: 'A1', name: 'زيت', kind: 'stock', unit: 'قطعة', price: 300000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'a', qty: 10, unitCost: 200000 }] });
    await nav(page, 'التقارير');
    await page.getByRole('button', { name: 'الميزانية', exact: true }).click();
    const row = page.locator('tbody tr.clickable').first();
    await expect(row).toBeVisible();
    await row.click();
    // صار كشف حساب لنفس الحساب، من أول حركة (مش من أول الشهر بس)
    await expect(page.locator('select').first()).toBeVisible();
    await expect(page.locator('thead')).toContainText('الرصيد');
    await expect(page.locator('tbody tr.clickable').first()).toContainText('2026');
    await page.screenshot({ path: 'test-results/balance-drill.png' });
    // ميزان المراجعة كمان
    await page.getByRole('button', { name: 'ميزان المراجعة', exact: true }).click();
    await page.locator('tbody tr.clickable').first().click();
    await expect(page.locator('tbody tr.clickable').first()).toContainText('2026');
  } finally {
    await close();
  }
});
