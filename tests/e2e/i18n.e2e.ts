import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// الواجهة التركية: زر اللغة بيقلب الاتجاه وبيترجم القائمة، والرجوع للعربي بيرجّع كل شي
test('Turkish UI: language switch, direction, translated menu', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await expect(page.locator('.auth-lang')).toBeVisible();
    await createCompany(page, { name: 'Market', activity: 'سوبرماركت', demo: true });
    await nav(page, 'الإعدادات');
    await page.locator('.lang-switch button', { hasText: 'Türkçe' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
    await expect(page.locator('.sidebar')).toContainText('Satış faturası');
    const shots = process.env.SHOT;
    if (shots) await page.screenshot({ path: `${shots}/settings.png` });
    for (const [label, file] of (shots ? [['Ana sayfa', 'dash'], ['Satış faturası', 'invoice'], ['Ürünler', 'items'], ['Satış noktası (POS)', 'pos'], ['Kasa', 'cash'], ['Raporlar', 'reports']] : []) as [string, string][]) {
      await nav(page, label);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${shots}/${file}.png` });
    }
    // بيضل محفوظ بعد ما يرجع يفتح، والرجوع للعربي
    await nav(page, 'Ayarlar');
    await page.locator('.lang-switch button', { hasText: 'العربية' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('.sidebar')).toContainText('فاتورة مبيع');
    await expect(page.locator('.sidebar')).not.toContainText('Satış');
  } finally {
    await close();
  }
});

// لغة ملف التنصيب (WAZN_LANG مكان wazn-lang.txt): البرنامج بيفتح بالتركي من أول شاشة
test('install language opens the app in Turkish', async () => {
  process.env.WAZN_LANG = 'tr';
  const { page, close } = await launch();
  delete process.env.WAZN_LANG;
  try {
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('.auth-lang button.on')).toHaveText('Türkçe');
  } finally {
    await close();
  }
});
