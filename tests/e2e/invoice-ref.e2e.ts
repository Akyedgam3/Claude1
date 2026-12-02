import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick, toast } from './helpers';

// «وين بدنا نحط رقم الفاتورة؟ الورقة اللي منكتبها للزبون»: خانة رقم الورقة بالفاتورة، بتنطبع وبينبحث فيها
test('the paper receipt number is saved on the invoice, shown and searchable', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل الورقة', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'rf', code: 'RF', name: 'مادة الورقة', kind: 'stock', unit: 'قطعة', price: 500000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'rf', qty: 10, unitCost: 1000 }] });
    await nav(page, 'فاتورة مبيع');
    await page.getByLabel('رقم المرجع').fill('A-457');
    const row = page.locator('table.lines tbody tr').first();
    await pick(page, row.locator('.with-button input').first(), 'مادة الورقة');
    await page.getByRole('button', { name: /قبض كامل/ }).click();
    await page.getByRole('button', { name: /حفظ الفاتورة/ }).click();
    await toast(page, 'تم حفظ');
    const inv = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state.invoices.at(-1);
    expect(inv.ref).toBe('A-457');
    await nav(page, 'سجل الفواتير');
    await page.locator('.search-box input, input[type="search"]').first().fill('A-457');
    await expect(page.locator('table tbody tr', { hasText: 'A-457' })).toHaveCount(1);
  } finally {
    await close();
  }
});
