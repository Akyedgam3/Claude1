import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// زبون (شركة ديجيتال): «عملنا خيار ما يظهر الربح، والشباب اللي بيجردوا عم يبيّن عندن الربح»
// مستخدم معو «رؤية سعر الشراء والتكلفة» بس «رؤية الأرباح» مسحوبة: مراقبة المواد بلا ربح
test('item watch hides profit when profits.view is denied', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const today = new Date().toISOString().slice(0, 10);
    await call('saveItem', { id: 'it', code: '0001', name: 'شاحن', kind: 'stock', unit: 'قطعة', price: 500, priceCurrency: 'SYP' });
    await call('postInvoice', { kind: 'purchase', date: today, currency: 'SYP', lines: [{ itemId: 'it', qty: 10, price: 300 }] });
    await call('postInvoice', { kind: 'sale', date: today, currency: 'SYP', lines: [{ itemId: 'it', qty: 2, price: 500 }] });
    await call('createUser', { id: 'u1', username: 'jard', displayName: 'جرد', role: 'viewer', active: true, extra: ['costs.view'], denied: ['profits.view'] }, 'jard123');

    await page.getByRole('button', { name: 'تسجيل الخروج' }).click();
    await page.locator('.recent button').first().click();
    const lg = page.locator('.login-panel');
    await lg.locator('[data-user="jard"]').click();
    await lg.locator('input[type=password]').fill('jard123');
    await lg.getByRole('button', { name: 'دخول', exact: true }).click();
    await nav(page, 'مراقبة المواد');
    const main = page.locator('main');
    await expect(main).toContainText('شاحن');
    await expect(main).toContainText('تكلفة البضاعة المباعة');
    await expect(main.locator('table.item-watch thead')).not.toContainText('الربح');
    await expect(main).not.toContainText('مواد عم تخسر فيها');
  } finally {
    await close();
  }
});
