import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// «بدنا يطلعلو الملفات اللي استوردها من Excel ويحذف ملف معيّن مش كلهن، لأنو في منهن بيلزموه»
test('Excel imports: delete one file, keep the others', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل الاستيراد', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const d = new Date().toISOString().slice(0, 10);
    const it = (id: string, name: string) => ({ id, code: id.toUpperCase(), name, kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP' });
    await call('importItems', { name: 'بضاعتي.xlsx', date: d, items: [it('g1', 'شاحن منيح')], stock: [{ itemId: 'g1', qty: 3, unitCost: 500 }] });
    await call('importItems', { name: 'ملف غلط.xlsx', date: d, items: Array.from({ length: 300 }, (_, i) => it(`b${i}`, `غلط ${i}`)), stock: Array.from({ length: 300 }, (_, i) => ({ itemId: `b${i}`, qty: 2, unitCost: 100 })) });
    await nav(page, 'المواد');
    await page.getByRole('button', { name: 'ملفات الاستيراد' }).click();
    const m = page.locator('.modal');
    await expect(m.locator('table').first().locator('tbody tr')).toHaveCount(2);
    const bad = m.locator('tbody tr', { hasText: 'ملف غلط.xlsx' });
    await bad.getByRole('button', { name: 'حذف هالملف' }).click();
    await bad.getByRole('button', { name: 'متأكد؟ احذفو' }).click();
    await toast(page, 'انحذف «ملف غلط.xlsx»: 300 مادة');
    await expect(bad.locator('.tag.bad')).toBeVisible();
    await expect(m.locator('tbody tr', { hasText: 'بضاعتي.xlsx' }).getByRole('button', { name: 'حذف هالملف' })).toBeVisible();
    await m.getByRole('button', { name: 'إغلاق' }).click();
    await expect(page.locator('tbody')).toContainText('شاحن منيح');
    await expect(page.locator('tbody')).not.toContainText('غلط 1');

    // استيراد قديم (قبل حفظ الملفات): من سجل الجرد على عملية بضاعة أول المدة
    await call('saveItems', [it('o1', 'قديم مستورد 1'), it('o2', 'قديم مستورد 2')]);
    await call('postOpeningBalances', { date: d, stock: [{ itemId: 'o1', qty: 2, unitCost: 100 }, { itemId: 'o2', qty: 2, unitCost: 100 }] });
    await nav(page, 'الجرد وعمليات المخزون');
    await page.getByRole('button', { name: 'السجل', exact: true }).click();
    const rows = page.locator('table.table tbody tr');
    await rows.filter({ hasText: 'بضاعة أول المدة' }).filter({ hasNotText: 'استيراد' }).first().click();
    await m.getByRole('button', { name: /حذف المواد/ }).click();
    await m.getByRole('button', { name: 'متأكد؟ احذف' }).click();
    await toast(page, 'انحذف 2 مادة');
    await nav(page, 'المواد');
    await expect(page.locator('tbody')).not.toContainText('قديم مستورد');
    await expect(page.locator('tbody')).toContainText('شاحن منيح');

    // استيراد قديم من نافذة «ملفات الاستيراد» نفسها
    await call('saveItems', [it('p1', 'قديم تاني')]);
    await call('postOpeningBalances', { date: d, stock: [{ itemId: 'p1', qty: 5, unitCost: 100 }] });
    await page.getByRole('button', { name: 'ملفات الاستيراد' }).click();
    const oldRow = m.locator('table').last().locator('tbody tr').first();
    await expect(oldRow).toContainText('1');
    await oldRow.getByRole('button', { name: 'حذف هالاستيراد' }).click();
    await oldRow.getByRole('button', { name: 'متأكد؟ احذفو' }).click();
    await toast(page, 'انلغت الكميات وانحذف 1 مادة');
    await m.getByRole('button', { name: 'إغلاق' }).click();
    await expect(page.locator('tbody')).not.toContainText('قديم تاني');

    // «الملفات اللي عملها استيراد قبل خلّيها تبين»: استيراد قديم بلا كميات (مواد بس)
    await call('saveItems', [it('n1', 'بلا كمية 1'), it('n2', 'بلا كمية 2'), it('n3', 'بلا كمية 3')]);
    await page.getByRole('button', { name: 'ملفات الاستيراد' }).click();
    const nRow = m.locator('[data-old-batches] tbody tr', { hasText: 'بلا كمية 1' });
    await expect(nRow).toContainText('بدون كميات');
    await nRow.getByRole('button', { name: 'حذف هالاستيراد' }).click();
    await nRow.getByRole('button', { name: 'متأكد؟ احذفو' }).click();
    await toast(page, 'انلغت الكميات وانحذف 3 مادة');
    await m.getByRole('button', { name: 'إغلاق' }).click();
    await expect(page.locator('tbody')).not.toContainText('بلا كمية');
  } finally {
    await close();
  }
});
