import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// Giga Tech: سعر 60 بنقطة البيع بينباع 60، وشام كاش (صندوق بالدولار) بيطلع بالشحن والصيانة والمبلغ بيتحوّل
test('POS typed price is charged, and a dollar Sham Cash box takes payments in topups and repairs', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'جيغا', activity: 'موبايلات' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const st = async () => ((await page.evaluate(() => (window as any).mizan.invoke('company:state'))) as any).state;
    const d = new Date().toISOString().slice(0, 10);
    await call('setRate', { date: d, currency: 'USD', kind: 'market', rate: 130 });
    await call('saveAccount', { id: '1110', name: 'شام كاش', type: 'asset', parentId: '11', currency: 'USD' });
    await call('saveItem', { id: 'c1', code: 'C1', name: 'كبل شحن', kind: 'service', unit: 'قطعة', price: 5000, priceCurrency: 'SYP' });

    // نقطة البيع: سعر 50 ← كتب 60 وكبس «دفع» بلا «تم»
    await nav(page, 'نقطة البيع');
    await page.locator('.pos-item', { hasText: 'كبل شحن' }).first().click();
    await page.locator('.price-edit-btn').first().click();
    await page.locator('.price-box input').fill('60');
    await page.getByRole('button', { name: 'دفع نقداً' }).click();
    await toast(page, 'تم البيع');
    let s = await st();
    expect(s.invoices.at(-1).total).toBe(6000);

    // نقطة البيع: «كامل من شام كاش»
    await page.locator('.pos-item', { hasText: 'كبل شحن' }).first().click();
    await page.locator('.split-row select').selectOption({ label: 'كامل من شام كاش (دولار أمريكي)' });
    await page.getByRole('button', { name: 'دفع نقداً' }).click();
    await toast(page, 'تم البيع');
    s = await st();
    expect(s.invoices.at(-1).split[0]).toMatchObject({ cashAccountId: '1110', boxCurrency: 'USD' });

    // الشحن بمبلغ حر على شام كاش
    await nav(page, 'الشحن');
    const content = page.locator('.topups');
    await content.locator('.field', { hasText: 'رقم الخط' }).locator('input').fill('0933000000');
    await content.locator('.field', { hasText: 'على الزبون' }).locator('input').fill('13000');
    await content.locator('.field', { hasText: 'القبض على' }).locator('select').selectOption('1110');
    await content.getByRole('button', { name: 'شحن' }).click();
    await toast(page, 'تم الشحن');
    s = await st();
    expect(s.invoices.at(-1).split[0]).toMatchObject({ cashAccountId: '1110', amount: 1300000, boxAmount: 10000 });

    // رأس المال بالدولار والزبون بيدفع سوري: 1$ = 130 ل.س ← رأس مال الفاتورة 130
    await content.locator('.field', { hasText: 'رقم الخط' }).locator('input').fill('0933000001');
    await content.locator('.field', { hasText: 'القبض على' }).locator('select').selectOption('');
    await content.locator('.field', { hasText: 'عملة رأس المال' }).locator('select').selectOption('USD');
    await content.locator('.field', { hasText: /^رأس المال/ }).locator('input').fill('1');
    await expect(content.locator('.field', { hasText: /^رأس المال/ })).toContainText('130');
    // العملة جنب كل خانة، وتنبيه إذا سعر البيع أكبر من رأس المال بكتير (عملات غلط)
    await expect(content.locator('.field', { hasText: /^رأس المال/ }).locator('span').first()).toContainText('$');
    await content.locator('.field', { hasText: 'على الزبون' }).locator('input').fill('13000');
    await expect(content.locator('[data-free-warn]')).toBeVisible();
    await content.locator('.field', { hasText: 'على الزبون' }).locator('input').fill('150');
    await expect(content.locator('[data-free-warn]')).toHaveCount(0);
    await content.getByRole('button', { name: 'شحن' }).click();
    await toast(page, 'تم الشحن');
    s = await st();
    expect(s.invoices.at(-1)).toMatchObject({ currency: 'SYP', total: 15000 });
    expect(s.invoices.at(-1).lines[0]).toMatchObject({ outCost: 13000, cost: 13000 });

    // الصيانة: «تسليم وفوترة» على شام كاش
    await call('saveParty', { id: 'p1', kind: 'customer', name: 'أبو حسن' });
    await call('saveVehicle', { id: 'v1', partyId: 'p1', kind: 'device', plate: '', make: 'ايفون', model: '11' });
    const r = (await call('saveRepair', { id: 'r1', vehicleId: 'v1', partyId: 'p1', date: d, status: 'open', complaint: 'شاشة', currency: 'SYP', parts: [], labor: [{ description: 'تبديل', amount: 2600000 }] })) as any;
    expect(r.ok ?? true).toBeTruthy();
    await nav(page, 'أوامر الصيانة');
    await page.locator('tr.clickable').first().click();
    await page.getByRole('button', { name: 'تسليم وفوترة' }).click();
    const m = page.locator('.modal');
    await m.locator('.field', { hasText: 'الصندوق' }).locator('select').selectOption('1110');
    await expect(m).toContainText('بسعر صرف اليوم');
    await m.getByRole('button', { name: 'إصدار الفاتورة' }).click();
    await toast(page, /تم إنشاء فاتورة/);
    s = await st();
    expect(s.invoices.at(-1).split[0]).toMatchObject({ cashAccountId: '1110', boxAmount: 20000 });
  } finally {
    await close();
  }
});
