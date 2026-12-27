import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// زبون ألبسة: ترجيع وتبديل من نقطة البيع، شكل «سلة بس»، وحجز بكود بينطبع ويلزق عالكيس والكاشير بيقراه
test('POS: exchange, return, cart-only and reservation by code', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'ألبسة التبديل', activity: 'سوبرماركت' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const state = async () => (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    await call('saveItem', { id: 'sh', code: 'SH1', name: 'كنزة صوف', kind: 'stock', unit: 'قطعة', price: 50000, priceCurrency: 'SYP' });
    await call('saveItem', { id: 'jk', code: 'JK1', name: 'جاكيت شتوي', kind: 'stock', unit: 'قطعة', price: 80000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'sh', qty: 10, unitCost: 30000 }, { itemId: 'jk', qty: 10, unitCost: 50000 }] });
    await nav(page, 'نقطة البيع');
    const scan = async (code: string) => {
      const box = page.locator('.pos-search input').first();
      await box.fill(code);
      await box.press('Enter');
    };

    // تبديل: كنزة راجعة وجاكيت جديد = الزبون بيدفع الفرق
    await page.locator('[data-ret-mode]').click();
    await scan('SH1');
    await page.locator('[data-ret-mode]').click();
    await scan('JK1');
    await expect(page.locator('[data-ret-total]')).toContainText('500');
    await expect(page.locator('[data-pay-total]')).toContainText('300');
    await page.locator('[data-pay]').click();
    await toast(page, 'تم التبديل');
    let st = await state();
    expect(st.invoices.map((i: any) => [i.kind, i.total, i.paid])).toEqual([
      ['sale', 80000, 80000],
      ['sale_return', 50000, 50000],
    ]);
    expect(st.stock['sh'].totalQty).toBe(11);
    expect(st.stock['jk'].totalQty).toBe(9);

    // ترجيع بس: منرجّع للزبون
    await page.locator('[data-ret-mode]').click();
    await scan('JK1');
    await expect(page.locator('[data-pay]')).toHaveText('رجّع للزبون');
    await page.locator('[data-pay]').click();
    await toast(page, 'رجّع للزبون');
    st = await state();
    expect(st.invoices.filter((i: any) => i.kind === 'sale_return').length).toBe(2);

    // «سلة بس»: الشبكة بتختفي والاختيار بيضل
    await page.locator('[data-cart-only-btn]').click();
    await expect(page.locator('.pos-grid')).toHaveCount(0);
    await page.locator('.pos-search input').nth(1).fill('كنزة');
    await page.locator('.pos-quick-results button', { hasText: 'كنزة صوف' }).click();
    await expect(page.locator('.pos-line-wrap')).toHaveCount(1);

    // حجز: بينحفظ مسودة وبتنطبع ورقة بلا أسماء المواد
    await scan('JK1');
    await page.locator('[data-reserve-btn]').click();
    await toast(page, 'انحفظ الحجز رقم');
    await expect(page.locator('.pos-line-wrap')).toHaveCount(0);
    st = await state();
    const d = Object.values(st.drafts) as any[];
    expect(d.length).toBe(1);
    expect(d[0].total).toBe(130000);
    // الكاشير بيقرا الكود (ولو الكيبورد عربي) فبتنفتح السلة
    await scan(`D${String(d[0].number).padStart(5, '0')}`);
    await expect(page.locator('[data-reserve-open]')).toBeVisible();
    await expect(page.locator('.pos-line-wrap')).toHaveCount(2);
    await page.locator('[data-pay]').click();
    await toast(page, 'تم البيع');
    st = await state();
    expect(Object.keys(st.drafts ?? {}).length).toBe(0);
    expect(st.invoices.at(-1).total).toBe(130000);

    // الحجز بيضل لو تنقّلنا بين الشاشات، والكود بالكيبورد العربي (ي = D)
    await scan('SH1');
    await page.locator('[data-reserve-btn]').click();
    await toast(page, 'انحفظ الحجز رقم');
    st = await state();
    const n = (Object.values(st.drafts) as any[])[0].number;
    await scan(`ي${String(n).padStart(5, '0')}`);
    await expect(page.locator('[data-reserve-open]')).toBeVisible();
    await nav(page, 'المواد');
    await nav(page, 'نقطة البيع');
    await expect(page.locator('[data-reserve-open]')).toBeVisible();
    await expect(page.locator('[data-cart-only]')).toBeVisible();
  } finally {
    await close();
  }
});
