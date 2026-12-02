import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// نشرة الأسعار (طلب زبون): ترتيب التصنيف ثم الرمز مع عمود الرمز، إخفاء اللي ما إلها موجود، وتصدير Excel
test('price list: category then code, hide out of stock, export to Excel', async () => {
  const { page, home, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل نشرة', activity: 'مواد غذائية (جملة ومفرق)', demo: true });
    await nav(page, 'نشرة الأسعار');
    await expect(page.locator('.content table thead')).toContainText('الرمز');
    const before = await page.locator('.content table tbody tr:not(.group-row):not(.sub-row)').count();
    // مادة رصيدها صفر بتختفي
    await page.evaluate(async () => {
      const m = (window as any).mizan;
      const st = (await m.invoke('company:state')).state;
      const it = Object.values(st.items as Record<string, any>).find((i) => i.kind === 'stock' && i.price > 0 && (st.stock[i.id]?.totalQty ?? 0) > 0);
      await m.invoke('company:call', 'adjustStock', [{ kind: 'damage', date: new Date().toISOString().slice(0, 10), lines: [{ itemId: it.id, qty: st.stock[it.id].totalQty }] }]);
    });
    await page.getByRole('button', { name: 'إخفاء المواد اللي مو موجودة' }).click();
    await expect.poll(() => page.locator('.content table tbody tr:not(.group-row):not(.sub-row)').count()).toBe(before - 1);
    await page.getByRole('button', { name: 'Excel', exact: true }).click();
    await expect.poll(() => fs.readdirSync(home).filter((f) => f.endsWith('.xlsx')).length + fs.readdirSync(home, { recursive: true } as never).filter((f: any) => String(f).endsWith('.xlsx')).length).toBeGreaterThan(0);
  } finally {
    await close();
  }
});
