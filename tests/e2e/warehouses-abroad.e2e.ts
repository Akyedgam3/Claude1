import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick } from './helpers';

// طلب زبون: مستودع خارج القطر (بلد تاني)، الشحن للمستودع الأساسي، والبيع من أي مستودع
test('abroad warehouse: add with country, ship on the road, arrive', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'تجارة', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveParty', { id: 's', kind: 'supplier', name: 'المورد' });
    await call('saveItem', { id: 'tab', code: '9001', name: 'تابلت', kind: 'stock', unit: 'قطعة', price: 0, priceCurrency: 'SYP' });

    await nav(page, 'الجرد وعمليات المخزون');
    await page.getByRole('button', { name: 'تحويل بين المستودعات' }).click();
    await page.getByPlaceholder('مستودع / فرع جديد').fill('مستودع إسطنبول');
    await page.getByLabel('خارج القطر').check();
    await page.getByLabel('البلد').fill('تركيا');
    await page.getByRole('button', { name: 'إضافة', exact: true }).click();
    await expect(page.locator('[data-wh="مستودع إسطنبول"]')).toContainText('تركيا');
    const ist = await page.evaluate(() => (window as any).mizan.invoke('company:state').then((r: any) => (Object.values(r.state.warehouses) as any[]).find((w) => w.country === 'تركيا')?.id));
    await call('postInvoice', { kind: 'purchase', date: '2026-02-01', partyId: 's', warehouseId: ist, lines: [{ itemId: 'tab', qty: 10, price: 500000 }], paid: 0 });

    // الشحنة: من إسطنبول للأساسي، لسا بالطريق
    await page.locator('.field', { hasText: 'من' }).locator('select').first().selectOption(String(ist));
    await page.locator('.field', { hasText: 'إلى' }).locator('select').first().selectOption('main');
    await expect(page.locator('.ship-mode')).toContainText('لسا بالطريق');
    await pick(page, page.getByPlaceholder('+ أضف مادة').first(), 'تابلت');
    await page.locator('table .num-input').first().fill('4');
    await page.screenshot({ path: 'test-results/abroad-ship.png' });
    await page.getByRole('button', { name: 'تسجيل الشحنة' }).click();
    await expect(page.locator('.pending-shipments')).toContainText('بضاعة بالطريق (1)');
    await page.screenshot({ path: 'test-results/abroad-pending.png' });
    await page.locator('.pending-shipments').getByRole('button', { name: 'وصلت' }).click();
    await expect(page.locator('.pending-shipments')).toHaveCount(0);
    const st = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    expect(st.stock.tab.qty.main).toBe(4);
    expect(st.stock.tab.qty[String(ist)]).toBe(6);

    // فاتورة المبيع: بتختار من أي مستودع بينقص
    await nav(page, 'فاتورة مبيع');
    await expect(page.locator('.field', { hasText: 'المستودع (بينقص منه)' }).locator('select option')).toContainText(['مستودع إسطنبول (تركيا)']);
    await page.screenshot({ path: 'test-results/abroad-sale.png' });
  } finally {
    await close();
  }
});
