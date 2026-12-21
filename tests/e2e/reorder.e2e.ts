import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// «طلبية النواقص»: المواد تحت الحد الأدنى حسب آخر مورّد ← فاتورة شراء معبّاية بكبسة، وبعد الحفظ بتختفي من الطلبية.
test('reorder shortages into a prefilled purchase invoice', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل النواقص', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const st = async () => (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    await call('saveParty', { id: 'sup', kind: 'supplier', name: 'مورد الرز', phone: '0944000000' });
    await call('saveItem', { id: 'r', code: 'R', name: 'رز', kind: 'stock', unit: 'كيس', price: 1000, priceCurrency: 'SYP', minStock: 10 });
    await call('saveItem', { id: 't', code: 'T', name: 'شاي', kind: 'stock', unit: 'علبة', price: 1000, priceCurrency: 'SYP', minStock: 2 });
    await call('postInvoice', { kind: 'purchase', date: new Date().toISOString().slice(0, 10), partyId: 'sup', payMode: 'credit', lines: [{ itemId: 'r', qty: 4, price: 700 }] });

    await nav(page, 'الجرد وعمليات المخزون');
    await page.getByRole('button', { name: 'طلبية النواقص', exact: true }).click();
    const g = page.locator('[data-reorder-group="sup"]');
    await expect(g).toContainText('مورد الرز');
    await expect(g.locator('[data-reorder-qty="r"]')).toHaveValue('16'); // لحد ضعف الحد الأدنى: 20 − 4
    await expect(page.locator('[data-reorder-group=""]')).toContainText('شاي');
    await g.locator('[data-reorder-qty="r"]').fill('25');

    await g.locator('[data-reorder-invoice]').click();
    const row = page.locator('table.lines tbody tr').first();
    await expect(row.locator('input.num-input').nth(0)).toHaveValue('25');
    await expect(row.locator('input.num-input').nth(1)).toHaveValue('7'); // آخر سعر شراء (700 قرش)
    await expect(page.locator('.field', { hasText: 'المورد' }).locator('input').first()).toHaveValue('مورد الرز');
    await page.getByRole('button', { name: /دون خصم/ }).click();
    await page.getByRole('button', { name: /حفظ الفاتورة/ }).click();
    await expect.poll(async () => (await st()).invoices.length).toBe(2);
    const inv = (await st()).invoices.at(-1);
    expect(inv.partyId).toBe('sup');
    expect(inv.lines[0]).toMatchObject({ itemId: 'r', qty: 25 });

    // الرز صار فوق الحد، والشاي لسا ناقص
    await nav(page, 'الجرد وعمليات المخزون');
    await page.getByRole('button', { name: 'طلبية النواقص', exact: true }).click();
    await expect(page.locator('[data-reorder-group="sup"]')).toHaveCount(0);
    await expect(page.locator('[data-reorder-group=""]')).toContainText('شاي');
  } finally {
    await close();
  }
});
