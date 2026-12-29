import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// طلب زبون: «بالتصدير والطباعة بيطلع بس اسم القطعة ورقمها، بدنا نحدد العواميد»
test('choose printed columns for invoices and Excel columns', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'قطع غيار السلام', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'flt', code: 'F-77', name: 'فلتر زيت', kind: 'stock', unit: 'قطعة', price: 5000, priceCurrency: 'SYP', partNumber: 'PN-9911', brand: 'بوش', barcode: '6291041500213' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'flt', qty: 10, unitCost: 3000 }] });
    await call('postInvoice', { kind: 'sale', date: '2026-12-20', lines: [{ itemId: 'flt', qty: 2, price: 5000 }] });

    await nav(page, 'سجل الفواتير');
    await page.locator('table.table tbody tr').first().click();
    const doc = page.locator('.invoice-doc').first();
    await expect(doc.locator('thead')).not.toContainText('الماركة');

    await page.locator('[data-doc-cols]').click();
    const pick = page.locator('[data-columns-pick]');
    await pick.locator('[data-col="code"]').check();
    await pick.locator('[data-col="brand"]').check();
    await pick.locator('[data-col="partNumber"]').check();
    await pick.locator('[data-col="price"]').uncheck();
    await page.getByRole('button', { name: 'تم' }).click();

    await expect(doc.locator('thead')).toContainText('الرمز');
    await expect(doc.locator('thead')).toContainText('الماركة');
    await expect(doc.locator('thead')).toContainText('رقم القطعة');
    await expect(doc.locator('thead')).not.toContainText('السعر');
    await expect(doc.locator('tbody')).toContainText('F-77');
    await expect(doc.locator('tbody')).toContainText('بوش');
    // رقم القطعة صار بعمود، ما بيتكرّر تحت الاسم
    await expect(doc.locator('tbody .doc-sub', { hasText: 'PN-9911' })).toHaveCount(0);

    // Excel: «الأعمدة» جنب الزر بالمواد بيحفظ اللي انشال
    await nav(page, 'المواد');
    await page.locator('[data-export-cols]').first().click();
    await page.locator('[data-columns-pick] [data-col="الماركة"]').uncheck();
    await page.getByRole('button', { name: 'تم' }).click();
    await expect(page.locator('[data-export-cols]').first()).toContainText('−1');
  } finally {
    await close();
  }
});
