import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick, toast } from './helpers';

// زبون موبايلات: فاتورة شراء كبيرة قالت «يوجد رقم تسلسلي مكرر» بدون ما تقول وين
test('purchase serials: counter, duplicates shown and removable', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'موبايلات', activity: 'موبايلات' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveParty', { id: 's', kind: 'supplier', name: 'المورد' });
    await call('saveItem', { id: 'tab', code: '9001', name: 'TAP P603', kind: 'stock', unit: 'قطعة', price: 0, priceCurrency: 'SYP', trackSerial: true });
    await nav(page, 'فاتورة شراء');
    await pick(page, page.locator('.field', { hasText: 'المورد' }).locator('input').first(), 'المورد');
    await pick(page, page.getByPlaceholder('ابحث عن مادة...').first(), 'TAP P603');
    const qty = page.locator('input[aria-label="الكمية"], td.qty input').first();
    if (await qty.count()) await qty.fill('3');
    await page.locator('textarea.line-extra').fill('AAA111 BBB222 AAA111');
    await expect(page.locator('.serials-hint')).toContainText('مكرر');
    await expect(page.locator('.serials-hint')).toContainText('AAA111');
    await page.screenshot({ path: 'test-results/serial-dups.png' });
    await page.getByRole('button', { name: 'شيل المكرر' }).click();
    await expect(page.locator('textarea.line-extra')).toHaveValue('AAA111 BBB222');
    await page.screenshot({ path: 'test-results/serial-dups-fixed.png' });
  } finally {
    await close();
  }
});
