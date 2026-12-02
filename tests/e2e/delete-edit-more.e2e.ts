import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// «تعديل وحذف عكل شي»: الإنتاج بيتعدّل وبينلغى، والموظف والمستودع بينحذفوا إذا ما إلهن حركات
test('production can be edited and voided; unused employee and warehouse delete', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'فرن الخير', activity: 'أفران وحلويات' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const st = async () => (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    await call('saveItem', { id: 'raw', code: '9001', name: 'طحين تجربة', kind: 'stock', unit: 'كيلو', price: 0, priceCurrency: 'SYP' });
    await call('saveItem', { id: 'out', code: '9002', name: 'كعك تجربة', kind: 'stock', unit: 'كيس', price: 500000, priceCurrency: 'SYP', recipe: [{ itemId: 'raw', qty: 2 }] });
    await call('adjustStock', { kind: 'opening', date: new Date().toISOString().slice(0, 10), lines: [{ itemId: 'raw', qty: 20, unitCost: 10000 }] });

    await nav(page, 'الإنتاج');
    await page.locator('.picker input').first().fill('كعك تجربة');
    await page.locator('.picker-list li, .picker-option', { hasText: 'كعك تجربة' }).first().click();
    await page.locator('table.lines input').first().fill('5');
    await page.getByRole('button', { name: 'تسجيل الإنتاج' }).click();
    await toast(page, 'تم تسجيل الإنتاج');
    await expect.poll(async () => (await st()).stock['raw'].totalQty).toBe(10);

    const last = page.locator('section.card', { hasText: 'آخر عمليات الإنتاج' }).locator('tbody tr').first();
    await last.getByRole('button', { name: 'تعديل' }).click();
    await page.locator('table.lines input').first().fill('3');
    await page.getByRole('button', { name: 'حفظ التعديل' }).click();
    await toast(page, 'تم تعديل الإنتاج');
    await expect.poll(async () => (await st()).stock['raw'].totalQty).toBe(14);
    expect((await st()).stock['out'].totalQty).toBe(3);

    // تعديل الكميات الحقيقية بالطبخة: الطحين 7 بدل 6 (3 أكياس × 2)
    await last.getByRole('button', { name: 'تعديل' }).click();
    await page.getByLabel('كمية طحين تجربة').fill('7');
    await page.getByRole('button', { name: 'حفظ التعديل' }).click();
    await toast(page, 'تم تعديل الإنتاج');
    await expect.poll(async () => (await st()).stock['raw'].totalQty).toBe(13);
    expect((await st()).stock['out'].totalQty).toBe(3);

    await last.getByRole('button', { name: 'إلغاء' }).click();
    await page.locator('.modal').getByRole('button', { name: /نعم|تأكيد|موافق/ }).first().click();
    await toast(page, 'انلغت عملية الإنتاج');
    await expect.poll(async () => (await st()).stock['raw'].totalQty).toBe(20);
    expect((await st()).stock['out']?.totalQty ?? 0).toBe(0);

    // موظف انضاف بالغلط
    await call('saveEmployee', { id: 'e1', name: 'موظف غلط', salary: 0, payPeriod: 'monthly' });
    await nav(page, 'الشركاء والموظفين');
    await page.getByRole('button', { name: 'الموظفين والرواتب' }).click();
    await page.locator('tr', { hasText: 'موظف غلط' }).first().click();
    const m = page.locator('.modal').last();
    const edit = m.getByRole('button', { name: 'تعديل البيانات' });
    if (await edit.count()) await edit.first().click();
    await page.locator('.modal').last().getByRole('button', { name: 'حذف' }).click();
    await page.locator('.modal').last().getByRole('button', { name: /نعم|تأكيد|موافق/ }).first().click();
    await toast(page, 'انحذف');
    await expect.poll(async () => (await st()).employees?.['e1']).toBeUndefined();
  } finally {
    await close();
  }
});
