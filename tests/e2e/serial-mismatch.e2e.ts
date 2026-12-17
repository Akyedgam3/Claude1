import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick, toast } from './helpers';

// زبون: «لما يطلع سيريال مش مطابق ما عم يأشّرلو بأي بند» + «كل ما يضيف مادة لازم يعمل سكرول» + ربح كل زبون بكشف حسابه
test('sale: mismatched serial line turns red with go-to button, add row sticks, statement profit', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'موبايلات', activity: 'موبايلات' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveParty', { id: 'c', kind: 'customer', name: 'أبو علي' });
    await call('saveItem', { id: 'ph', code: '7001', name: 'هاتف A15', kind: 'stock', unit: 'قطعة', price: 0, priceCurrency: 'SYP', trackSerial: true });
    await call('saveItem', { id: 'ph2', code: '7002', name: 'هاتف S20', kind: 'stock', unit: 'قطعة', price: 0, priceCurrency: 'SYP', trackSerial: true });
    for (let i = 0; i < 25; i++) await call('saveItem', { id: `x${i}`, code: `80${i}`, name: `كفر رقم ${i}`, kind: 'stock', unit: 'قطعة', price: 0, priceCurrency: 'SYP' });
    const lines = [
      { itemId: 'ph', qty: 2, price: 1000000, serials: ['IMEI111', 'IMEI222'] },
      { itemId: 'ph2', qty: 1, price: 1000000, serials: ['IMEI999'] },
      ...Array.from({ length: 25 }, (_, i) => ({ itemId: `x${i}`, qty: 10, price: 10000 })),
    ];
    await call('saveParty', { id: 's', kind: 'supplier', name: 'المورد' });
    const r = (await call('postInvoice', { kind: 'purchase', date: new Date().toISOString().slice(0, 10), partyId: 's', paid: 0, lines })) as any;
    expect(r?.error).toBeFalsy();

    await nav(page, 'فاتورة مبيع');
    await pick(page, page.locator('.field', { hasText: 'العميل' }).locator('input').first(), 'أبو علي');
    // فاتورة طويلة: سطر الإضافة بيضل باين تحت الشاشة
    for (let i = 0; i < 14; i++) await pick(page, page.locator('tr.line-new .with-button input').first(), `كفر رقم ${i}`);
    const addRow = page.locator('tr.line-new');
    await expect(addRow).toBeInViewport();
    const vh = page.viewportSize()!.height;
    const box = await addRow.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(vh + 2);
    await page.screenshot({ path: 'test-results/invoice-sticky-add.png' });

    // سيريال مش موجود + سيريال لمادة تانية: السطر أحمر والشريط فيه «روح للبند»
    await pick(page, page.locator('tr.line-new .with-button input').first(), 'هاتف A15');
    const phoneRow = page.locator('table.lines tbody tr', { hasText: 'هاتف A15' });
    await phoneRow.locator('input.num-input').first().fill('2');
    await phoneRow.locator('textarea.line-extra').fill('IMEI111 IMEI999');
    await expect(phoneRow).toHaveClass(/line-bad/);
    await expect(phoneRow.locator('.serials-hint')).toContainText('لمادة تانية: هاتف S20');
    await expect(page.locator('.serial-alert')).toContainText('في بند أرقامه التسلسلية مش مطابقة');
    await phoneRow.locator('textarea.line-extra').fill('IMEI111 IMEI777');
    await expect(phoneRow.locator('.serials-hint')).toContainText('مش موجود بالمستودع: IMEI777');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('.content').evaluate((el) => (el.scrollTop = 0));
    await page.getByRole('button', { name: 'روح للبند' }).click();
    await expect(phoneRow).toBeInViewport();
    await expect(phoneRow.locator('textarea.line-extra')).toBeFocused();
    await page.screenshot({ path: 'test-results/invoice-serial-mismatch.png' });
    // الحفظ بيرفض وبيضل عالبند
    await page.getByRole('button', { name: /حفظ الفاتورة/ }).click();
    await toast(page, 'مش مطابقة');
    // تصحيح الرقم: السطر بيرجع عادي والحفظ بيمشي
    await phoneRow.locator('textarea.line-extra').fill('IMEI111 IMEI222');
    await expect(phoneRow).not.toHaveClass(/line-bad/);
    await expect(page.locator('.serial-alert')).toHaveCount(0);
    await phoneRow.locator('input.num-input').nth(1).fill('1500000');
    await page.getByRole('button', { name: /حفظ الفاتورة/ }).click();
    await toast(page, 'تم حفظ');

    // كشف حساب الزبون: «إظهار ربح الفواتير»
    await nav(page, 'كشف الحساب');
    const picker = page.locator('.field', { hasText: 'الزبون أو المورد' }).locator('input').first();
    if (await picker.count()) await pick(page, picker, 'أبو علي');
    await page.getByLabel('إظهار ربح الفواتير').check();
    await expect(page.locator('table.statement thead')).toContainText('الربح');
    const foot = await page.locator('table.statement tfoot td').last().innerText();
    expect(foot.replace(/[^\d]/g, '')).not.toBe('');
    await page.screenshot({ path: 'test-results/statement-profit.png' });
  } finally {
    await close();
  }
});
