import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// طلب صاحب المشروع: المواد اللي انحذفت وما إلها ولا حركة تنمسح نهائياً بدون ما يتأثر شي
test('items: permanent delete of unused deleted items', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل الحذف', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'a', code: 'PA1', name: 'لابتوب قديم', kind: 'stock', unit: 'قطعة', price: 300000, priceCurrency: 'SYP' });
    await call('saveItem', { id: 'b', code: 'PB1', name: 'شاشة مستعملة', kind: 'stock', unit: 'قطعة', price: 500000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'b', qty: 2, unitCost: 350000 }] });
    await call('deleteItem', 'a');
    await call('deleteItem', 'b');
    await nav(page, 'المواد');
    await page.getByRole('button', { name: /المحذوفة/ }).click();
    await page.getByRole('button', { name: 'حذف نهائي للي ما إلها حركات' }).click();
    await page.locator('.modal button.primary').last().click();
    await expect(page.locator('body')).toContainText('انحذف نهائياً 1، وضل 1');
    await expect(page.locator('tbody')).not.toContainText('لابتوب قديم');
    await expect(page.locator('tbody')).toContainText('شاشة مستعملة');
  } finally {
    await close();
  }
});

// «ضفت لعميل ملف فيه 19 الف مادة، كيف نحذفن»: زر «حذف المعروضة» على القائمة بعد البحث
test('items: delete all shown items at once', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل الاستيراد', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItems', Array.from({ length: 2000 }, (_, i) => ({ id: `im${i}`, code: `IM${i}`, name: `مستورد ${i}`, kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP' })));
    await call('saveItem', { id: 'keep', code: 'K1', name: 'مادة أصلية', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP' });
    await nav(page, 'المواد');
    await page.getByPlaceholder(/ابحث بالاسم/).fill('مستورد');
    await page.getByRole('button', { name: 'حذف المعروضة (2000)' }).click();
    await page.locator('.modal button.primary').last().click();
    await page.locator('.modal button.primary').last().click();
    await expect(page.locator('body')).toContainText('انحذف 2000 مادة');
    await page.getByPlaceholder(/ابحث بالاسم/).fill('');
    await expect(page.locator('tbody')).toContainText('مادة أصلية');
    await expect(page.locator('tbody')).not.toContainText('مستورد');
  } finally {
    await close();
  }
});
