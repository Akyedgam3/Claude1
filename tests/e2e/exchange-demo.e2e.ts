import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// شركة صرافة ببيانات تجريبية: نشرة وعمليات تصريف وحوالات، بدون فواتير مواد
test('exchange company demo shows fx deals and remittances', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'صرافة التجربة', activity: 'صرافة', demo: true });
    const st = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    expect(st.invoices.length).toBe(0);
    expect(Object.keys(st.fxDeals).length).toBe(11);
    await nav(page, 'الصرافة');
    await expect(page.locator('.content')).toContainText('خالد الحسن');
    await page.screenshot({ path: 'test-results/screens/exchange-demo.png' });
    await nav(page, 'الحوالات');
    await expect(page.locator('.content')).toContainText('أبو ماهر');
    await page.screenshot({ path: 'test-results/screens/exchange-demo-remit.png' });
  } finally {
    await close();
  }
});
