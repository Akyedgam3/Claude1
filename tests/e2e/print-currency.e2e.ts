import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// طلب زبون: «بدي بيع بالدولار بس بدي اعطي فاتورة سوري»: «اطبع بـ» بالفاتورة بيحوّل المطبوع بسعر صرف الفاتورة
test('print a dollar invoice in Syrian lira', async () => {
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
    await expect(doc).toContainText('20.00');
    const sel = page.locator('label.print-as select');
    await sel.selectOption('SYP');
    await expect(doc).toContainText('2,600');
    await expect(doc).not.toContainText('$');
    await expect(page.locator('.thermal-doc')).toContainText('2,600');
    // الحسابات ما تغيّرت
    const st = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    expect(st.invoices[0].currency).toBe('USD');
    expect(st.invoices[0].total).toBe(2000);
    // محفوظ: فاتورة دولار تانية بتنطبع بالليرة كمان، والرجوع لعملة الفاتورة
    await nav(page, 'سجل الفواتير');
    await page.locator('table.table tbody tr').first().click();
    await expect(sel).toHaveValue('SYP');
    await sel.selectOption('USD');
    await expect(doc).toContainText('20.00');
  } finally {
    await close();
  }
});
