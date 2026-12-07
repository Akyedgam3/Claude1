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
    // المكرر: نقطة حمرا مكانه بالخانة نفسها، وما في شي بيتحرّك لحالو. والعلامات اللي بتلزق من القارئ («؛ʼ» «و») بتنشال
    await page.locator('textarea.line-extra').fill('AAA111 BBB222؛ʼ AAA111');
    await expect(page.locator('.serials-hint')).toContainText('الأرقام: 3 من');
    await expect(page.locator('.serials-hint')).toContainText('مكرر: رقم واحد');
    await expect(page.locator('.serials-back mark.dup')).toHaveCount(2);
    await expect(page.locator('.serials-back mark.dup').first()).toHaveText('AAA111');
    // النقطة فوق الرقم نفسه بالخانة
    const box = await page.locator('.serials-back mark.dup').first().boundingBox();
    const ta = await page.locator('textarea.line-extra').boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(ta!.y - 1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(ta!.x + ta!.width + 1);
    await page.locator('textarea.line-extra').screenshot({ path: 'test-results/serial-dups.png' });
    await page.getByRole('button', { name: 'شيل المكرر' }).click();
    await expect(page.locator('textarea.line-extra')).toHaveValue('AAA111 BBB222');
    await expect(page.locator('.serials-back')).toHaveCount(0);
    // الحفظ بياخد الأرقام نضيفة
    await page.locator('table.lines tbody tr').first().locator('input.num-input').first().fill('3');
    await page.locator('table.lines tbody tr').first().locator('input.num-input').nth(1).fill('100');
    await page.locator('textarea.line-extra').fill('AAA111 BBB222؛ʼ CCC333و');
    await page.getByRole('button', { name: /حفظ الفاتورة/ }).click();
    await toast(page, 'تم حفظ');
    const st = await page.evaluate(() => (window as any).mizan.invoke('company:state'));
    expect(Object.keys(st.state.stock.tab.serials).sort()).toEqual(['AAA111', 'BBB222', 'CCC333']);
  } finally {
    await close();
  }
});
