import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick, toast } from './helpers';

// محل جوالات: المواد بترتيب A ثم B، والعربي بعدين، والاكسسوارات بعد الجوالات؛ وزر «إخفاء المواد اللي مو موجودة»
test('phone shop: items sorted A→Z with accessories last; hide the out-of-stock ones and bring them back', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل الجوالات', activity: 'موبايلات وكمبيوتر وإلكترونيات' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const base = { kind: 'stock', unit: 'قطعة', price: 100000, priceCurrency: 'SYP' };
    await call('saveItem', { ...base, id: 'k', code: 'K1', name: 'كفر سيليكون', category: 'كفرات' });
    await call('saveItem', { ...base, id: 'z', code: 'Z1', name: 'Zte Blade', category: 'موبايلات' });
    await call('saveItem', { ...base, id: 'b', code: 'B1', name: 'Apple iPhone 15', category: 'موبايلات' });
    await call('saveItem', { ...base, id: 's', code: 'S1', name: 'Samsung A15', category: 'موبايلات' });
    await call('saveItem', { ...base, id: 'a', code: 'A1', name: 'آيفون مستعمل', category: 'موبايلات' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 's', qty: 3, unitCost: 50000 }] });

    await nav(page, 'المواد');
    const names = () => page.locator('table.table tbody tr td:nth-child(2)').allInnerTexts();
    const order = (await names()).map((t) => t.split('\n')[0]!.trim());
    expect(order.slice(0, 3)).toEqual(['Apple iPhone 15', 'Samsung A15', 'Zte Blade']);
    expect(order[3]).toBe('آيفون مستعمل');
    expect(order[4]).toBe('كفر سيليكون');

    // إخفاء المواد اللي رصيدها صفر: بيبقى بس Samsung (فيه رصيد)
    await page.getByRole('button', { name: 'إخفاء المواد اللي مو موجودة' }).click();
    await expect(page.locator('table.table tbody tr')).toHaveCount(1);
    await expect(page.locator('table.table tbody tr')).toContainText('Samsung A15');
    // رجوع
    await page.getByRole('button', { name: 'عرض المواد اللي ما إلها موجود' }).click();
    await expect(page.locator('table.table tbody tr')).toHaveCount(5);
  } finally {
    await close();
  }
});

// بيع مادة ما إلها سعر: السعر اللي بتكتبو بالفاتورة بينحفظ على المادة لمرة الجاية
test('sale of an item with no price saves the typed price on the item', async () => {
    const { page, close } = await launch();
    try {
      await activate(page);
      await createCompany(page, { name: 'محل بيع', activity: 'تجارة عامة' });
      const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
      await call('saveItem', { id: 'np', code: 'NP', name: 'مادة بلا سعر', kind: 'stock', unit: 'قطعة', price: 0, priceCurrency: 'SYP' });
      await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'np', qty: 10, unitCost: 5000 }] });
      await nav(page, 'فاتورة مبيع');
      const row = page.locator('table.lines tbody tr').first();
      await pick(page, row.locator('.with-button input').first(), 'مادة بلا سعر');
      await row.locator('input.num-input').nth(1).fill('7500');
      await page.getByRole('button', { name: /قبض كامل/ }).click();
      await page.getByRole('button', { name: /حفظ الفاتورة/ }).click();
      await toast(page, 'تم حفظ');
      const item = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state.items['np'];
      expect(item.price).toBe(750000); // 7500 ل.س بأصغر وحدة (منزتين عشريين)
    } finally {
      await close();
    }
  });

test('the auto-save of a sale price can be turned off from the pricing settings', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل مطفي', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'np2', code: 'NQ', name: 'مادة تانية بلا سعر', kind: 'stock', unit: 'قطعة', price: 0, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'np2', qty: 10, unitCost: 5000 }] });
    await nav(page, 'الإعدادات');
    await page.getByRole('button', { name: 'الضرائب والمخزون' }).click();
    const box = page.getByRole('checkbox', { name: /احفظو على المادة تلقائياً/ });
    await box.click();
    await expect(box).not.toBeChecked();
    await toast(page, 'مطفي');
    await nav(page, 'فاتورة مبيع');
    const row = page.locator('table.lines tbody tr').first();
    await pick(page, row.locator('.with-button input').first(), 'مادة تانية بلا سعر');
    await row.locator('input.num-input').nth(1).fill('7500');
    await page.getByRole('button', { name: /قبض كامل/ }).click();
    await page.getByRole('button', { name: /حفظ الفاتورة/ }).click();
    await toast(page, 'تم حفظ');
    const item = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state.items['np2'];
    expect(item.price).toBe(0);
  } finally {
    await close();
  }
});
