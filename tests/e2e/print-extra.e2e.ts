import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick, toast } from './helpers';

// المطبعة: الفلكس بينطبع مع زوائد بالطول (5 سم)، فالمخزون لازم ينقص بالزيادة والزبون بيدفع عالقياس الصافي
test('print job deducts flex stock with the length extra', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'مطبعة النور', activity: 'مكتبة وقرطاسية ومطبعة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveParty', { id: 'c', kind: 'customer', name: 'مطعم السلطان' });
    await call('saveItem', { id: 'flex', code: 'F1', name: 'رول فلكس', kind: 'stock', unit: 'م²', price: 0, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'flex', qty: 50, unitCost: 4500 }] });

    // الزيادة من بطاقة المادة
    await nav(page, 'المواد');
    await page.locator('table.table tbody tr', { hasText: 'رول فلكس' }).first().getByText('رول فلكس', { exact: true }).click();
    await page.locator('.modal').getByRole('button', { name: 'الأسعار والوحدات' }).click();
    const extra = page.locator('label.field', { hasText: 'زيادة الطباعة بالطول' }).locator('input');
    await extra.fill('5');
    await page.locator('.modal').getByRole('button', { name: /^حفظ/ }).first().click();
    await expect.poll(async () => (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state.items.flex.printExtra).toBe(5);

    await nav(page, 'طلبات الطباعة');
    await page.getByRole('button', { name: /طلب جديد|\+ طلب/ }).first().click();
    const modal = page.locator('.modal');
    await pick(page, modal.locator('label.field', { hasText: 'الزبون' }).locator('input').first(), 'مطعم السلطان');
    await modal.getByRole('button', { name: '+ فلكس', exact: true }).click();
    const row = modal.locator('table.print-lines tbody tr').first();
    await row.locator('input[placeholder="الارتفاع م"]').fill('1');
    await row.locator('input[title="عدد القطع"]').fill('2');
    await row.locator('input[placeholder^="لكل"]').fill('10000');
    await pick(page, row.locator('.material-cell input').first(), 'رول فلكس');
    // 3 × (1 + 0.05) × 2 = 6.3
    await expect(row.locator('.material-cell input.num-input')).toHaveValue('6.3');
    await expect(row).toContainText('مع زيادة 5 سم');
    await expect(row.locator('td.num')).toContainText('6');
    await page.screenshot({ path: 'test-results/print-extra.png' });
    await modal.getByRole('button', { name: /^حفظ/ }).first().click();
    await toast(page, /انحفظ الطلب/);
    const st = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    const job = Object.values(st.printJobs as Record<string, any>)[0];
    expect(job.lines[0].material).toEqual({ itemId: 'flex', qty: 6.3 });
  } finally {
    await close();
  }
});
