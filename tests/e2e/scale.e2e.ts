import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// «ميزان CAS موصول عالكمبيوتر: برنامجنا بيدعمو؟» — البحث التلقائي بيلاقي المنفذ، ونقطة البيع بتاخد الوزن لحالها.
test('connected scale: auto-detect, POS fills kg from the scale', async () => {
  const { app, page, close } = await launch();
  // ميزان وهمي: بيرد بس على المنفذ التاني بسرعة 9600 وبطلب CAS (ENQ)
  await app.evaluate(() => {
    (globalThis as any).__scaleKg = '1.250';
    (globalThis as any).__waznScale = (c: { port: string; baud: number; request: string }) =>
      /ttyS0|COM2/.test(c.port) && c.baud === 9600 && c.request === 'enq' ? `ST,GS,+  ${(globalThis as any).__scaleKg}kg\r\n` : '';
  });
  try {
    await activate(page);
    await createCompany(page, { name: 'لحوم الميزان', activity: 'سوبرماركت' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'mt', code: 'MT', name: 'لحمة عجل', kind: 'stock', unit: 'كيلو', price: 100000, priceCurrency: 'SYP' });
    await call('saveItem', { id: 'pc', code: 'PC', name: 'علبة محارم', kind: 'stock', unit: 'قطعة', price: 5000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'mt', qty: 50, unitCost: 70000 }, { itemId: 'pc', qty: 50, unitCost: 3000 }] });

    await nav(page, 'الإعدادات');
    await page.getByRole('button', { name: 'الإيصال وشاشة الزبون' }).click();
    const card = page.locator('[data-scale-card]');
    await card.locator('[data-scale-scan]').click();
    await toast(page, /لقينا الميزان على .*ttyS0|COM2/);
    await expect(card.locator('[data-scale-seen]')).toContainText('1.25');

    await nav(page, 'نقطة البيع');
    await page.locator('.pos-item', { hasText: 'لحمة عجل' }).first().click();
    const line = page.locator('.cart-line', { hasText: 'لحمة عجل' });
    await expect(line.locator('.qty-box input')).toHaveValue('1.25');
    // المادة بالقطعة: بدون ميزان ولا زر
    await page.locator('.pos-item', { hasText: 'علبة محارم' }).first().click();
    await expect(page.locator('.cart-line', { hasText: 'علبة محارم' }).locator('[data-scale-read]')).toHaveCount(0);
    // وزن تاني بزر ⚖
    await app.evaluate(() => ((globalThis as any).__scaleKg = '0.480'));
    await line.locator('[data-scale-read]').click();
    await expect(line.locator('.qty-box input')).toHaveValue('0.48');
    await page.getByRole('button', { name: 'دفع نقداً' }).click();
    await toast(page, 'تم البيع');
    const st = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    const sale = st.invoices.find((i: any) => i.kind === 'sale');
    expect(sale.lines.find((l: any) => l.itemId === 'mt').qty).toBe(0.48);

    // الفاتورة: زر ⚖ جنب الكمية
    await app.evaluate(() => ((globalThis as any).__scaleKg = '2.000'));
    await nav(page, 'فاتورة مبيع');
    const row = page.locator('table.lines tbody tr').first();
    await row.locator('.picker input').fill('لحمة');
    await page.locator('.picker-list li', { hasText: 'لحمة عجل' }).first().click();
    await row.locator('[data-scale-read]').click();
    await expect(row.locator('td[data-label="الكمية"] input').first()).toHaveValue('2');
  } finally {
    await close();
  }
});
