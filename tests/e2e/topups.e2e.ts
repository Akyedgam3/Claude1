import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// قسم «الشحن»: رصيد بالمبلغ، باقات ألعاب، تطبيقات، عملات رقمية
test('topups screen sells balance to a line number', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'موبايلات الشحن', activity: 'موبايلات', demo: true });
    await nav(page, 'الشحن');
    const content = page.locator('.content');
    await expect(content.locator('.topup-tile')).toHaveCount(3);
    await expect(content).toContainText('0988 765 432');
    await content.locator('.topup-tile', { hasText: 'رصيد سيريتل' }).click();
    const fields = content.locator('.form-grid input');
    await fields.nth(0).fill('0933 000 111');
    await fields.nth(1).fill('2000');
    await content.getByRole('button', { name: 'شحن' }).click();
    await expect(content.locator('table')).toContainText('0933 000 111');
    const st = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    expect(st.stock['t-syr'].totalQty).toBe(60000 - 15000 - 2000);
    await content.locator('.segmented button', { hasText: 'ألعاب' }).click();
    await expect(content.locator('.topup-tile')).toHaveCount(4);
    await page.screenshot({ path: 'test-results/screens/topups.png' });
  } finally {
    await close();
  }
});

// زبون: «رأس المال دولار وبدهن يبيعو بعملات تانية»: باقة بالدولار بتنباع بالليرة بسعر اليوم
test('sell a dollar topup package in lira', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'شحن بالليرة', activity: 'موبايلات', demo: true });
    await nav(page, 'الشحن');
    const content = page.locator('.content');
    await content.locator('.segmented button', { hasText: 'ألعاب' }).click();
    await content.locator('.topup-tile', { hasText: 'شدّات ببجي 60 UC' }).click();
    const st0 = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    const base = st0.info.baseCurrency;
    await content.locator('.form-grid input').nth(0).fill('5123456789');
    await content.locator('.form-grid select').last().selectOption(base);
    const priceText = await content.locator('[data-topup-price]').inputValue();
    expect(Number(priceText.replace(/,/g, ''))).toBeGreaterThan(10);
    await content.getByRole('button', { name: 'شحن' }).click();
    await expect(content.locator('table')).toContainText('5123456789');
    const st = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    const inv = Object.values(st.invoices as Record<string, any>).filter((i) => i.notes === 'شحن').sort((a, b) => b.number - a.number)[0];
    expect(inv.currency).toBe(base);
    expect(inv.lines[0].itemId).toBe('t-pubg60');
  } finally {
    await close();
  }
});
