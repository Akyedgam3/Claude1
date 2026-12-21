import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// «القطعة حقها 320 بدي بيعها بـ 500 استلام حر: يدخل الـ 500 كلها للصندوق، وإذا حطيت 300 يحسبها خصم لحالو»
test('POS free receive: received amount becomes the sale price', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'موبايلات الحر', activity: 'سوبرماركت' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'ph', code: 'PH', name: 'شاشة جوال', kind: 'stock', unit: 'قطعة', price: 32000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'ph', qty: 10, unitCost: 20000 }] });
    await nav(page, 'نقطة البيع');
    await page.locator('[data-free-recv]').check();
    const sell = async (amount: string, diff: string) => {
      await page.locator('.pos-item', { hasText: 'شاشة جوال' }).first().click();
      await page.locator('input.big-input').fill(amount);
      await expect(page.locator('[data-free-diff]')).toContainText(diff);
      await page.getByRole('button', { name: 'دفع نقداً' }).click();
      await toast(page, 'تم البيع');
    };
    await sell('500', '180');
    await sell('300', '20');
    const st = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    const sales = st.invoices.filter((i: any) => i.kind === 'sale');
    expect(sales.map((i: any) => i.total)).toEqual([50000, 30000]);
    expect(sales[0].lines[0].price).toBe(50000);
    expect(sales[1].discount).toBe(2000);
    expect(sales.map((i: any) => i.paid)).toEqual([50000, 30000]);
  } finally {
    await close();
  }
});
