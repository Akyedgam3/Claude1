import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// مستودع أدوية ببيانات تجريبية: صيدليات بالدين، مندوبين، وسعر العموم على الفاتورة
test('pharma warehouse demo', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'مستودع التجربة', activity: 'مستودع أدوية', demo: true });
    const st = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    expect(st.info.activity).toBe('pharmawarehouse');
    expect(st.invoices.filter((i: any) => i.kind === 'sale').length).toBe(6);
    await nav(page, 'المواد');
    await expect(page.locator('.content')).toContainText('أموكسيسيلين 500 ملغ');
    await page.screenshot({ path: 'test-results/screens/pharma-items.png' });
    await nav(page, 'سجل الفواتير');
    await page.locator('.content').getByText('صيدلية الأمل').first().click();
    await expect(page.locator('.content')).toContainText('سعر المستهلك');
    await page.screenshot({ path: 'test-results/screens/pharma-invoice.png' });
  } finally {
    await close();
  }
});
