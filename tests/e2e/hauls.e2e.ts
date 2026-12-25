import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// زبون: «برنامج لشغل بيتضمن أوزان سيارات بحمولة معيّنة مع حسابات من المورد إلى العميل»
test('a load by weight: weighbridge net, supplier and customer debts, profit', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'نقليات الشمال', activity: 'نقل حمولات بالوزن', demo: true });
    await nav(page, 'الحمولات');
    const content = page.locator('.content');
    await expect(content.locator('[data-hauls] tbody tr')).toHaveCount(5);
    const before = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    const debt = (s: any, p: string) => s.entries.flatMap((e: any) => e.lines).filter((x: any) => x.partyId === p).reduce((t: number, x: any) => t + x.baseDebit - x.baseCredit, 0);
    await content.locator('[data-new-haul]').click();
    const m = page.locator('.modal');
    await m.locator('.field', { hasText: 'المادة' }).locator('input').first().fill('رمل');
    await page.locator('.picker-list li, .picker-options button, [role="option"]').filter({ hasText: 'رمل' }).first().click();
    await m.locator('[data-haul-vehicle]').fill('512340 إدلب');
    await m.locator('[data-haul-gross]').fill('42300');
    await m.locator('[data-haul-tare]').fill('12100');
    await expect(m.locator('[data-haul-net]')).toHaveValue('30.2');
    await m.locator('.field', { hasText: 'المورد' }).locator('input').first().fill('مقلع');
    await page.locator('.picker-list li, .picker-options button, [role="option"]').filter({ hasText: 'مقلع الجبل' }).first().click();
    await m.locator('[data-haul-buy]').fill('1000');
    await m.locator('.field', { hasText: 'العميل' }).locator('input').first().fill('ورشة');
    await page.locator('.picker-list li, .picker-options button, [role="option"]').filter({ hasText: 'ورشة أبو سامر' }).first().click();
    await m.locator('[data-haul-sell]').fill('1200');
    await m.locator('[data-haul-freight]').fill('1000');
    await expect(m.locator('[data-haul-summary]')).toContainText('5,040');
    await page.screenshot({ path: 'test-results/screens/haul-form.png' });
    await m.locator('[data-haul-save]').click();
    await expect(content.locator('[data-hauls] tbody tr')).toHaveCount(6);
    const st = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    const h = Object.values(st.hauls as Record<string, any>).sort((a, b) => b.number - a.number)[0];
    expect(h.number).toBe(6);
    expect(h.qty).toBe(30.2);
    expect(h.gross).toBe(42300);
    const minor = 10 ** (st.currencies[h.currency].decimals ?? 2);
    expect(debt(before, 's-quarry') - debt(st, 's-quarry')).toBe(30_200 * minor);
    expect(debt(st, 'c-build') - debt(before, 'c-build')).toBe(36_240 * minor);
    await page.screenshot({ path: 'test-results/screens/hauls.png' });
  } finally {
    await close();
  }
});
