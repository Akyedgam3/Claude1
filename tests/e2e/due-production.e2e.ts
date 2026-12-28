import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick } from './helpers';

// طلب زبون (حلويات): تاريخ استحقاق لكل زبون/مورد بالفاتورة + معاينة عملية الإنتاج وطباعتها
test('due date from party terms, overdue in red; production preview', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'جلي هاوس', activity: 'أفران وحلويات' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveParty', { id: 'c', kind: 'customer', name: 'أبو سامي', payDays: 7 });
    await call('saveItem', { id: 'sugar', code: '0001', name: 'سكر', kind: 'stock', unit: 'كيلو', price: 0, priceCurrency: 'SYP' });
    await call('saveItem', { id: 'jelly', code: '0002', name: 'جليبون', kind: 'stock', unit: 'قطعة', price: 50000, priceCurrency: 'SYP', recipe: [{ itemId: 'sugar', qty: 2 }] });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'sugar', qty: 100, unitCost: 10000 }] });
    await call('postProduction', { date: '2026-01-02', outputs: [{ itemId: 'jelly', qty: 10 }] });
    // بيان + تكاليف غير مخزنية (كهربا من الصندوق)
    await call('postProduction', { date: '2026-01-03', memo: 'طبخة الصبح', outputs: [{ itemId: 'jelly', qty: 5 }], extras: [{ accountId: '1101', amount: 2500000, memo: 'كهربا' }] });
    // فاتورة قديمة آجلة: استحقاقها فات
    await call('postInvoice', { kind: 'sale', date: '2026-01-05', partyId: 'c', paid: 0, lines: [{ itemId: 'jelly', qty: 2, price: 50000 }] });

    // بطاقة الزبون فيها المهلة
    await nav(page, 'العملاء والموردون');
    await page.locator('tr', { hasText: 'أبو سامي' }).first().click();
    await page.getByRole('button', { name: 'تعديل', exact: true }).first().click();
    await expect(page.locator('.modal .field', { hasText: 'مهلة الدفع' }).locator('input')).toHaveValue('7');
    await page.keyboard.press('Escape');

    // سجل الفواتير: «مستحقة» بالأحمر، والفاتورة فيها التاريخ
    await nav(page, 'سجل الفواتير');
    await expect(page.locator('table.table tbody tr').first().locator('.due-late')).toContainText('12/01/2026');
    await page.locator('table.table tbody tr').first().click();
    await expect(page.locator('.invoice-doc')).toContainText('تاريخ الاستحقاق');
    await expect(page.locator('.invoice-info .due-late')).toContainText('مستحقة');
    await page.screenshot({ path: 'test-results/due-invoice.png' });

    // فاتورة جديدة: الخانة بتتعبّى لحالها لما تختار الزبون
    await nav(page, 'فاتورة مبيع');
    await pick(page, page.locator('.field', { hasText: 'العميل' }).locator('input').first(), 'أبو سامي');
    await expect(page.getByLabel('تاريخ الاستحقاق')).not.toHaveValue('');
    await page.screenshot({ path: 'test-results/due-editor.png' });

    // التنبيهات
    await nav(page, 'التنبيهات');
    await expect(page.locator('body')).toContainText('فاتورة مبيع فات تاريخ استحقاقها');

    // الإنتاج: معاينة
    await nav(page, 'الإنتاج');
    await page.getByRole('button', { name: 'معاينة' }).first().click();
    await expect(page.locator('.modal')).toContainText('المواد الأولية اللي انصرفت');
    await expect(page.locator('.modal')).toContainText('سكر');
    await page.screenshot({ path: 'test-results/production-view.png' });
    await page.keyboard.press('Escape');
    await expect(page.locator('body')).toContainText('طبخة الصبح');
    // البحث بعمليات الإنتاج (طلب زبون حلويات)
    const prodRows = page.locator('tr', { has: page.getByRole('button', { name: 'معاينة' }) });
    const allRows = await prodRows.count();
    await page.locator('[data-production-search]').fill('طبخة الصبح');
    await expect(prodRows).toHaveCount(1);
    await page.locator('[data-production-search]').fill('');
    await expect(prodRows).toHaveCount(allRows);
    await page.locator('tr', { hasText: 'طبخة الصبح' }).getByRole('button', { name: 'معاينة' }).click();
    await expect(page.locator('.modal')).toContainText('تكاليف غير مخزنية');
    await expect(page.locator('.modal')).toContainText('كهربا');
    await page.screenshot({ path: 'test-results/production-extras-view.png' });
    await page.keyboard.press('Escape');
    // التعديل بيرجّع البيان والتكاليف عالفورم
    await page.locator('tr', { hasText: 'طبخة الصبح' }).getByRole('button', { name: 'تعديل' }).click();
    await expect(page.getByPlaceholder('تفاصيل وشرح الطبخة (اختياري)')).toHaveValue('طبخة الصبح');
    await expect(page.getByPlaceholder('مثلاً: كهربا')).toHaveValue('كهربا');
    await page.screenshot({ path: 'test-results/production-extras-form.png' });
  } finally {
    await close();
  }
});
