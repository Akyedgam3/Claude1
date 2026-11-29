import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// زبون اشتكى (فيديو 29/11): من كشف الحساب أو لوحة الزبون بالديون بيفتح فاتورة، ولما يرجع بيلاقي الشاشة فاضية ولازم يدوّر من جديد.
// هلق الرجوع بيرجّع نفس الزبون ونفس اللوحة.
test('back from an invoice keeps the statement customer and the debts panel', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل', activity: 'سوبرماركت', demo: true });
    // زبون عليه دين بالبيانات التجريبية
    await nav(page, 'الديون');
    const first = page.locator('.content table tbody tr.clickable').first();
    const name = (await first.locator('td').first().innerText()).split('\n')[0]!.trim();
    await first.click();
    const panel = page.locator('.drawer, .side-panel, .modal').filter({ hasText: name }).first();
    await expect(panel).toBeVisible();
    await panel.locator('tr.clickable').first().click();
    await expect(page.locator('.page-header h2').first()).toContainText(/فاتورة/);
    await page.keyboard.press('Alt+ArrowLeft');
    await expect(page.locator('.drawer, .side-panel, .modal').filter({ hasText: name }).first()).toBeVisible();
    // من القائمة: الديون بتنفتح نظيفة (بدون لوحة)
    await page.locator('.modal button[aria-label="إغلاق"]').first().click();
    await nav(page, 'الصندوق');
    await nav(page, 'الديون');
    await expect(page.locator('.drawer, .side-panel, .modal').filter({ hasText: name })).toHaveCount(0);

    // كشف الحساب
    await nav(page, 'كشف الحساب');
    await page.locator('.content input[placeholder="اكتب الاسم..."]').first().fill(name.slice(0, 4));
    await page.locator('.picker-list li, .picker-options button, [role=option]').filter({ hasText: name }).first().click();
    const row = page.locator('.content table tbody tr.clickable').first();
    await row.click();
    await page.keyboard.press('Alt+ArrowLeft');
    await expect(page.locator('.page-header h2').first()).toContainText('كشف الحساب');
    await expect(page.locator('.content')).toContainText(name);
    await expect(page.locator('.content table tbody tr').first()).toBeVisible();
  } finally {
    await close();
  }
});
