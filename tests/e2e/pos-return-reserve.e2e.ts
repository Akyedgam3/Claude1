import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// زبون ألبسة: ترجيع وتبديل من نقطة البيع، شكل «سلة بس»، وحجز بكود بينطبع ويلزق عالكيس والكاشير بيقراه
test('POS: exchange, return, cart-only and reservation by code', async () => {
  const { app, page, close } = await launch();
  // بدل الطابعة: كل إيصال PDF بنفس مقاسه
  const dir = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'pos-reserve-'));
  await app.evaluate((_e, d) => {
    const g = globalThis as any;
    g.__printedN = 0;
    g.__waznPrint = async (wc: any, o: any, cb: (ok: boolean) => void) => {
      const data = await wc.printToPDF({ printBackground: true, pageSize: { width: o.pageSize.width / 25400, height: o.pageSize.height / 25400 }, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
      ((process as any).getBuiltinModule?.('node:fs') ?? (process as any).mainModule.require('fs')).writeFileSync(`${d}/printed-${++g.__printedN}.pdf`, data);
      cb(true);
    };
  }, dir);
  const printed = async () => {
    const n = await app.evaluate(() => (globalThis as any).__printedN as number);
    return Array.from({ length: n }, (_, i) => execFileSync('pdftotext', ['-layout', `${dir}/printed-${i + 1}.pdf`, '-']).toString());
  };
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
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/pos-exchange.png` });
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
    // «مبيعاتي اليوم» بتطرح المرتجع (الزبون كان يفكّر الصندوق ما نقص)
    await expect(page.locator('.today-sales')).toContainText('2 مرتجع');
    await expect(page.locator('.today-sales')).toContainText('الصافي');

    // «سلة بس»: الشبكة بتختفي والاختيار بيضل
    await page.locator('[data-cart-only-btn]').click();
    await expect(page.locator('.pos-grid')).toHaveCount(0);
    await page.locator('.pos-search input').nth(1).fill('كنزة');
    await page.locator('.pos-quick-results button', { hasText: 'كنزة صوف' }).click();
    await expect(page.locator('.pos-line-wrap')).toHaveCount(1);

    // حجز: بينحفظ مسودة وبتنطبع ورقة بلا أسماء المواد
    await scan('JK1');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/pos-cart-only.png` });
    await page.locator('[data-reserve-btn]').click();
    await toast(page, 'انحفظ الحجز رقم');
    // ورقة الحجز: الرقم والكود، بلا أسماء المواد
    await expect.poll(async () => (await printed()).length).toBe(1);
    const ticket = (await printed())[0]!;
    expect(ticket).toContain('حجز رقم');
    expect(ticket).toMatch(/D\d{5}/);
    expect(ticket).not.toContain('جاكيت');
    expect(ticket).not.toContain('كنزة');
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

    // قائمة الحجوزات: كل حجز بموادو ومبلغو
    await page.locator('[data-reserve-list]').click();
    await expect(page.locator(`[data-reserve-row="${n}"]`)).toBeVisible();
    await page.keyboard.press('Escape');
        // إلغاء الحجز: كبستين (تأكيد)، والسلة بتفضى والحجز بينحذف
    await page.locator('[data-reserve-cancel]').click();
    await expect(page.locator('[data-reserve-cancel]')).toContainText('متأكد');
    await page.locator('[data-reserve-cancel]').click();
    await toast(page, 'انلغى الحجز رقم');
    await expect(page.locator('[data-reserve-open]')).toHaveCount(0);
    st = await state();
    expect(Object.keys(st.drafts ?? {})).toHaveLength(0);

    // حجزين، والتنقّل بيناتهن ما بيعمل «معلّقة»
    await scan('JK1');
    await page.locator('[data-reserve-btn]').click();
    await toast(page, 'انحفظ الحجز رقم');
    await scan('SH1');
    await page.locator('[data-reserve-btn]').click();
    await toast(page, 'انحفظ الحجز رقم');
    const chips = page.locator('[data-reserve]');
    await expect(chips).toHaveCount(2);
    await chips.nth(0).click();
    await expect(page.locator('[data-reserve-open]')).toBeVisible();
    await chips.nth(1).click();
    await expect(page.locator('.held-bar:not(.reserve-bar)')).toHaveCount(0);

    // شاشة «الحجوزات»: كل حجز، وشو المحجوز من كل مادة، و«قبض» بيفتحو بنقطة البيع
    await nav(page, 'الحجوزات');
    await expect(page.locator('[data-reservation]')).toHaveCount(2);
    await page.locator('.tabs button', { hasText: 'شو المحجوز' }).click();
    await expect(page.locator('[data-reserved-item="JK1"]')).toBeVisible();
    await page.locator('.tabs button', { hasText: 'الحجوزات (' }).click();
    await page.locator('[data-reservation] button', { hasText: 'قبض بنقطة البيع' }).first().click();
    await expect(page.locator('[data-reserve-open]')).toBeVisible();
    await expect(page.locator('.held-bar:not(.reserve-bar)')).toHaveCount(0);
  } finally {
    await close();
  }
});
