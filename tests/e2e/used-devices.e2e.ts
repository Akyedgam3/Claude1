import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// زبون موبايلات: «قسم خاص للأجهزة المستعملة: لما يشتري بينقص من الصندوق اللي بيحددو بس ما بينزل عالمواد»
test('used devices: buy from a chosen box, hidden from items, sell with profit', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'جوالات', activity: 'موبايلات' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const st = async () => ((await page.evaluate(() => (window as any).mizan.invoke('company:state'))) as any).state;
    await call('saveAccount', { id: '1110', name: 'شام كاش', type: 'asset', parentId: '11', currency: 'SYP' });

    await nav(page, 'الأجهزة المستعملة');
    await page.getByRole('button', { name: 'شراء جهاز مستعمل' }).click();
    await page.locator('[data-used-model]').fill('سامسونج A52');
    await page.locator('[data-used-serial]').fill('356789012345678');
    await page.locator('.modal [data-box]').selectOption('1110');
    await page.locator('[data-used-cost]').fill('1000000');
    await page.locator('[data-used-price]').fill('1300000');
    await page.locator('[data-used-save]').click();
    await toast(page, 'انضاف الجهاز');
    let s = await st();
    const item = Object.values(s.items).find((i: any) => i.used) as any;
    expect(item.name).toBe('سامسونج A52');
    const buy = s.invoices.at(-1);
    expect(buy).toMatchObject({ kind: 'purchase', cashAccountId: '1110' });
    await expect(page.locator('tr[data-used]')).toHaveCount(1);
    // ملصق الجهاز: باركود الـ IMEI نفسو
    await page.locator('[data-used-label]').click();
    await expect(page.locator('svg.barcode[aria-label="356789012345678"]').first()).toBeAttached();
    await page.keyboard.press('Escape');

    // ما بيطلع بالمواد
    await nav(page, 'المواد');
    await expect(page.getByText('سامسونج A52')).toHaveCount(0);

    await nav(page, 'الأجهزة المستعملة');
    await page.locator('tr[data-used]').getByRole('button', { name: 'بيع' }).click();
    await expect(page.locator('[data-used-sell-price]')).not.toHaveValue('');
    await page.locator('[data-used-sell]').click();
    await toast(page, 'انباع الجهاز');
    s = await st();
    const sale = s.invoices.at(-1);
    expect(sale.kind).toBe('sale');
    expect(sale.lines[0].serials).toEqual(['356789012345678']);
    expect(sale.total - sale.lines[0].cost * 1).toBe(sale.total - buy.total);
    await expect(page.locator('tr[data-used]')).toHaveCount(0);
    await page.getByRole('button', { name: 'انباعت' }).click();
    await expect(page.locator('tr[data-used]')).toHaveCount(1);
  } finally {
    await close();
  }
});
