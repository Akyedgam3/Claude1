import { test, expect } from '@playwright/test';
import { launch, activate, createCompany, nav } from './helpers';

// «فحص الكيبورد» عالكمبيوتر: حرف «ر» لازم يفلتر القائمة (زبون ويندوز: الخانة كانت تفضى والقائمة ما تتفلتر)
test('keyboard check filters on desktop', async () => {
  const { app, page } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'فحص', activity: 'تجارة عامة' });
    await nav(page, 'الإعدادات');
    await page.getByRole('button', { name: 'فحص البيانات' }).click();
    const input = page.locator('.kb-check input');
    await input.click();
    await page.keyboard.type('ر');
    await page.waitForTimeout(500);
    console.log((await page.locator('.kb-log').innerText()).split('\n').slice(0, 12).join('\n'));
    await expect(input).toHaveValue('ر');
    await expect(page.locator('.kb-check .picker-list li')).toHaveText(['رنا', 'رامي', 'سامر']);
  } finally {
    await app.close();
  }
});
