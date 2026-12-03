import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// زبون موبايلات: ما فيه يعدّل اسم التصنيف ولا يلغيه إذا عليه مواد، والترتيب الافتراضي حسب التصنيف ثم الرمز
test('rename and delete a category, default order by category then code', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('updateCompany', { customize: { categories: ['جوالات', 'كسسوارات'] } });
    await call('saveItem', { id: 'a', code: '0003', name: 'شاحن', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP', category: 'كسسوارات' });
    await call('saveItem', { id: 'b', code: '0002', name: 'جوال', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP', category: 'جوالات' });
    await call('saveItem', { id: 'c', code: '0001', name: 'كفر', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP', category: 'كسسوارات' });
    await nav(page, 'الإعدادات');
    await page.getByRole('tab', { name: 'تخصيص النشاط' }).or(page.getByRole('button', { name: 'تخصيص النشاط' })).first().click();
    await page.getByRole('button', { name: 'كسسوارات', exact: true }).click();
    await page.getByLabel('الاسم الجديد').fill('اكسسوارات');
    await page.getByRole('button', { name: 'حفظ الاسم' }).click();
    await expect(page.getByRole('button', { name: 'اكسسوارات', exact: true })).toBeVisible();
    await page.screenshot({ path: 'test-results/categories.png' });
    await nav(page, 'المواد');
    const rows = page.locator('table.table tbody tr');
    await expect(rows.nth(0)).toContainText('جوال');
    await expect(rows.nth(1)).toContainText('كفر');
    await expect(rows.nth(2)).toContainText('شاحن');
    await expect(rows.nth(1)).toContainText('اكسسوارات');
    await nav(page, 'الإعدادات');
    await page.getByRole('tab', { name: 'تخصيص النشاط' }).or(page.getByRole('button', { name: 'تخصيص النشاط' })).first().click();
    await page.getByRole('button', { name: 'حذف اكسسوارات' }).click();
    await page.getByRole('button', { name: /نعم|متأكد|تأكيد|موافق/ }).first().click();
    await expect(page.getByRole('button', { name: 'اكسسوارات', exact: true })).toHaveCount(0);
    await nav(page, 'المواد');
    await expect(page.locator('table.table tbody')).not.toContainText('اكسسوارات');
    await expect(rows).toHaveCount(3);
  } finally {
    await close();
  }
});
