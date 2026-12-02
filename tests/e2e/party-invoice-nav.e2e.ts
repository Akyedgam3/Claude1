import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// من كشف حساب زبون: «السابقة/التالية» بيمشوا على فواتيرو هو بس، ومن سجل الفواتير على كل الفواتير
test('next/previous from a customer statement stays on that customer invoices', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveParty', { id: 'a', kind: 'customer', name: 'أبو سامر' });
    await call('saveParty', { id: 'b', kind: 'customer', name: 'أبو خالد' });
    await call('saveItem', { id: 'x', code: 'X', name: 'مادة', kind: 'service', unit: 'قطعة', price: 100000, priceCurrency: 'SYP' });
    for (const [p, d] of [['a', '2026-11-01'], ['b', '2026-11-02'], ['a', '2026-11-03']] as const) await call('postInvoice', { kind: 'sale', date: d, partyId: p, paid: 0, lines: [{ itemId: 'x', qty: 1, price: 100000 }] });

    await nav(page, 'كشف الحساب');
    await page.locator('.content input[placeholder="اكتب الاسم..."]').first().fill('أبو سا');
    await page.locator('.picker-list li, .picker-options button, [role=option]').filter({ hasText: 'أبو سامر' }).first().click();
    await page.locator('.content table tbody tr.clickable', { hasText: '#1' }).first().click().catch(async () => page.locator('.content table tbody tr.clickable').first().click());
    const header = page.locator('.page-header h2').first();
    await expect(header).toContainText(/فاتورة/);
    const nextBtn = page.getByRole('button', { name: /التالية/ });
    await expect(page.locator('.invoice-info')).toContainText('فواتير أبو سامر بس');
    // الفاتورة رقم 1 ← التالية لأبو سامر = رقم 3 (مش 2 تبع أبو خالد)
    await expect(page.locator('.content')).toContainText('أبو سامر');
    await nextBtn.click();
    await expect(page.locator('.invoice-doc').first()).toContainText('أبو سامر');
    await expect(nextBtn).toBeDisabled();
    // بشيل العلامة: بيمشي على كل الفواتير
    await page.getByRole('checkbox', { name: /فواتير أبو سامر بس/ }).uncheck();
    await page.getByRole('button', { name: /السابقة/ }).click();
    await expect(page.locator('.invoice-doc').first()).toContainText('أبو خالد');
  } finally {
    await close();
  }
});
