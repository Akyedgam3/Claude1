import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// زبون: «بدنا نخلي سعر الصرف ما يبين»: الإعدادات ← الطباعة والفواتير ← «إخفاء سعر الصرف من الفاتورة»
test('hide the exchange-rate line on a foreign-currency invoice', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const today = new Date().toISOString().slice(0, 10);
    await call('setRate', { date: today, currency: 'USD', kind: 'market', rate: 130 });
    await call('saveItem', { id: 'tab', code: '0001', name: 'تابلت', kind: 'service', unit: 'قطعة', price: 1000, priceCurrency: 'USD' });
    await call('postInvoice', { kind: 'sale', date: today, currency: 'USD', lines: [{ itemId: 'tab', qty: 2, price: 1000 }] });

    await nav(page, 'سجل الفواتير');
    await page.locator('table.table tbody tr').first().click();
    const doc = page.locator('.invoice-doc');
    await expect(doc).toContainText('سعر الصرف');

    const st = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    await call('updateCompany', { print: { ...(st.info.print ?? {}), hideRate: true } });
    await nav(page, 'سجل الفواتير');
    await page.locator('table.table tbody tr').first().click();
    await expect(doc).toContainText('20.00');
    await expect(doc).not.toContainText('سعر الصرف');

    // الخيار موجود بالإعدادات ومعلّم
    await nav(page, 'الإعدادات');
    await page.getByRole('button', { name: 'الطباعة والفواتير' }).or(page.getByRole('tab', { name: 'الطباعة والفواتير' })).first().click();
    await expect(page.locator('[data-hide-rate]')).toBeChecked();
  } finally {
    await close();
  }
});
