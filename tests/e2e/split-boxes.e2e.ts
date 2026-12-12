import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick } from './helpers';

// شكوى زبون موبايلات: الدفع على صندوقين بالفاتورة كان «المقبوض كامل فوق وشقد منو تحت»، صار مبلغ لكل صندوق.
// وبالرئيسية «النقد في الصناديق» صار مجموع كل الصناديق (كان الصندوق وصندوق الدولار بس)، وبشاشة الصندوق سطر المجموع.
// وزر الرجوع بعد حذف فاتورة انفتحت من «مراقبة المواد» بيرجع لنفس المادة.
test('partial payment split per box; boxes total; back after delete', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'ديجيتال', activity: 'سوبرماركت' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const st = async () => (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    await call('saveParty', { id: 'c', kind: 'customer', name: 'أبو علي' });
    await call('saveItem', { id: 'ph', code: '1', name: 'موبايل', kind: 'stock', unit: 'قطعة', price: 158000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'ph', qty: 10, unitCost: 100000 }] });
    await call('saveAccount', { id: '1111', name: 'شام كاش', type: 'asset', parentId: '11', isGroup: false, currency: 'SYP' });

    await nav(page, 'فاتورة مبيع');
    await pick(page, page.locator('.field', { hasText: 'العميل' }).locator('input').first(), 'أبو علي');
    await pick(page, page.locator('table.lines tbody tr').first().locator('.with-button input').first(), 'موبايل');
    await page.getByRole('button', { name: 'قبض جزئي' }).click();
    await page.locator('.kv', { hasText: 'الصندوق' }).locator('input.num-input').first().fill('500');
    await page.getByRole('button', { name: /الدفع على أكتر من صندوق/ }).click();
    // المبلغ اللي كان مكتوب بيضل عالصندوق الأول
    await expect(page.getByLabel('مبلغ الصندوق الأول')).toHaveValue('500');
    await page.getByLabel('مبلغ الصندوق الأول').fill('180');
    const second = await page.getByLabel('الصندوق التاني', { exact: true }).inputValue();
    const first = await page.getByLabel('الصندوق الأول', { exact: true }).inputValue();
    expect(second).not.toBe(first);
    await page.getByLabel('مبلغ الصندوق التاني').fill('660');
    await expect(page.locator('.kv', { hasText: 'الصندوق' })).toContainText('المقبوض (المجموع)');
    await expect(page.locator('.kv', { hasText: 'الصندوق' })).toContainText('840');
    await expect(page.locator('.kv', { hasText: 'الصندوق' })).toContainText('740');
    await page.screenshot({ path: 'test-results/split-boxes-editor.png' });
    await page.keyboard.press('Control+Enter');
    await expect.poll(async () => (await st()).invoices.length).toBe(1);
    const inv = (await st()).invoices[0];
    expect(inv.paid).toBe(84000);
    expect(inv.split).toEqual([{ cashAccountId: second, amount: 66000 }]);
    expect(inv.cashAccountId).toBe(first);

    // الرئيسية: مجموع كل الصناديق (180 + 660)
    await nav(page, 'الرئيسية');
    await expect(page.locator('.stat', { hasText: 'النقد في الصناديق' })).toContainText('840');
    // شاشة الصندوق: سطر المجموع
    await nav(page, 'الصندوق');
    await expect(page.locator('.cash-total')).toContainText('مجموع كل الصناديق');
    await expect(page.locator('.cash-total')).toContainText('840');
    await page.screenshot({ path: 'test-results/split-boxes-cash.png' });

    // مراقبة المواد ← المادة ← الفاتورة ← حذف: بيرجع لنفس المادة
    await nav(page, 'مراقبة المواد');
    await page.locator('tr', { hasText: 'موبايل' }).first().click();
    await page.locator('tr.clickable', { hasText: 'أبو علي' }).first().click();
    await page.getByRole('button', { name: 'حذف الفاتورة' }).click();
    await page.getByRole('button', { name: 'تأكيد الحذف' }).click();
    await expect(page.getByText('مراقبة: موبايل')).toBeVisible();
    await page.screenshot({ path: 'test-results/split-boxes-back.png' });
  } finally {
    await close();
  }
});
