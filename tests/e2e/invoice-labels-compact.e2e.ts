import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// طلب صاحب المشروع: «طباعة ملصقات» من قلب فاتورة الشراء (العدد = الكمية)، وسطر قصير لكل مادة بالفاتورة
test('purchase invoice: compact lines and labels from the invoice', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل ملصقات', activity: 'سوبرماركت', demo: true });
    await nav(page, 'فاتورة شراء');
    const add = page.locator('tr.line-new input').first();
    for (const q of ['مسحوق', 'شاي']) {
      await add.click();
      await add.fill(q);
      await page.waitForTimeout(300);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(300);
    }
    const first = page.locator('table.lines tbody tr[data-item]').first();
    await first.locator('td[data-label="الكمية"] input').fill('12');
    // الخصم والمكان مطويين
    await expect(first.locator('[data-disc-open]')).toBeVisible();
    await expect(first.locator('.disc-pair')).toHaveCount(0);
    const h = await first.evaluate((el) => el.getBoundingClientRect().height);
    expect(h).toBeLessThan(76);
    await first.locator('[data-disc-open]').click();
    await expect(first.locator('.disc-pair')).toHaveCount(1);
    await page.screenshot({ path: 'test-results/screens/invoice-compact.png' });
    // الملصقات: عدد المادة الأولى = 12
    await page.locator('[data-editor-labels]').click();
    const counts = page.locator('.modal input[aria-label="عدد الملصقات"]');
    await expect(counts.first()).toHaveValue('12');
    await expect(counts).toHaveCount(2);
    await page.screenshot({ path: 'test-results/screens/invoice-labels.png' });
  } finally {
    await close();
  }
});
