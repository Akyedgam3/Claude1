import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick, toast } from './helpers';

// نشاط «صيانة محولات ولف محركات»: بطاقة المحول بالقدرة والجهد، وأمر صيانة عليه
test('transformer workshop: transformer card with power and a repair order', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'ورشة النور', activity: 'صيانة محولات' });

    await nav(page, 'العملاء والموردون');
    const m = page.locator('.modal');
    await page.getByRole('button', { name: 'إضافة', exact: true }).click();
    await m.locator('.field', { hasText: 'الاسم' }).locator('input').fill('معمل البلاستيك');
    await m.getByRole('button', { name: 'حفظ' }).click();
    await toast(page, 'تم الحفظ');

    await nav(page, 'السيارات والأجهزة');
    await expect(page.locator('.page-header')).toContainText('المحولات والمحركات');
    await page.getByRole('button', { name: /محول جديد/ }).click();
    await expect(m.locator('.field', { hasText: 'صاحب المحول' })).toBeVisible();
    await pick(page, m.locator('.picker input').first(), 'البلاستيك');
    await m.locator('.field', { hasText: 'الماركة' }).locator('input').fill('ABB');
    await m.locator('.field', { hasText: 'الطراز' }).locator('input').fill('زيتي');
    await m.locator('[data-power]').fill('400 kVA');
    await m.getByRole('button', { name: 'حفظ' }).click();
    await toast(page, 'تم الحفظ');
    await expect(page.locator('table')).toContainText('400 kVA');

    await nav(page, 'أوامر الصيانة');
    await page.getByRole('button', { name: /أمر إصلاح جديد|أمر صيانة جديد/ }).click();
    await pick(page, page.locator('.field', { hasText: 'المحول' }).locator('.picker input'), 'ABB');
    await page.locator('.field', { hasText: 'شكوى الزبون' }).locator('textarea').fill('حرارة زايدة');
    await page.getByRole('button', { name: /حفظ/ }).first().click();
    await toast(page, 'تم');
  } finally {
    await close();
  }
});
