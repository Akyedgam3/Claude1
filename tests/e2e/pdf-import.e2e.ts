import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import { activate, createCompany, launch, nav } from './helpers';

// طلب صاحب المشروع: «استيراد من PDF» بالمواد (نشرة أسعار ← مراجعة ← نفس استيراد Excel)
// PDF_REAL=<ملف> = تجربة على نشرة حقيقية (Microsoft Print to PDF، فيها حروف ناقصة بتنقرا كصورة)
const real = process.env['PDF_REAL'];

test('items: import a price list from PDF', async () => {
  test.setTimeout(real ? 600_000 : 120_000);
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل النشرة', activity: 'تجارة عامة' });
    await nav(page, 'المواد');
    await page.getByRole('button', { name: 'استيراد من PDF' }).click();
    const modal = page.locator('.modal', { hasText: 'استيراد مواد من PDF' });
    await modal.locator('input[type=file]').setInputFiles(real ?? resolve('tests/fixtures/price-list.pdf'));
    await expect(modal.locator('.pdf-rows tbody tr').first()).toBeVisible({ timeout: real ? 540_000 : 60_000 });
    const names = await modal.locator('input.pdf-name').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    const cats = await modal.locator('input.pdf-cat').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    const prices = await modal.locator('input.pdf-price').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    if (real) {
      console.log(names.map((n, i) => `${n} | ${cats[i]} | ${prices[i]}`).join('\n'));
      await page.screenshot({ path: 'test-results/pdf-import-real.png' });
      return;
    }
    expect(names).toEqual(['تونا الذهبي 160غ', 'فطر مقطع 400غ', 'ذرة حلوة 340غ', 'شاي أكياس 100غ', 'شاي كيس 1كغ']);
    expect(cats).toEqual(['معلبات', 'معلبات', 'معلبات', 'شاي', 'شاي']);
    expect(prices).toEqual(['24.5', '11', '13.5', '40', '42']);
    // «سعر الطرد $» ← دولار ووحدة طرد
    await expect(modal.locator('select').nth(1)).toHaveValue('USD');
    await expect(modal.getByPlaceholder('قطعة')).toHaveValue('طرد');
    // مادة ما بدنا ياها
    await modal.locator('tbody input[type=checkbox]').nth(4).uncheck();
    await modal.locator('input.pdf-name').nth(1).fill('فطر مقطع زجاج 400غ');
    await page.screenshot({ path: 'test-results/pdf-import.png' });
    await modal.getByRole('button', { name: /استيراد 4 مادة/ }).click();
    await expect(modal).toBeHidden();
    const items = await page.evaluate(async () => {
      const st = await (window as any).mizan.invoke('company:state');
      return Object.values((st.state ?? st).items as Record<string, any>).map((i) => [i.name, i.category, i.unit, i.priceCurrency, i.price]);
    });
    expect(items).toContainEqual(['تونا الذهبي 160غ', 'معلبات', 'طرد', 'USD', 2450]);
    expect(items).toContainEqual(['فطر مقطع زجاج 400غ', 'معلبات', 'طرد', 'USD', 1100]);
    expect(items.some((i) => i[0] === 'شاي كيس 1كغ')).toBe(false);
  } finally {
    await close();
  }
});

// «خلّي التطبيق يقبل كل ملفات PDF»: ممسوحة كصورة، بكلمة سر، وعمود السعر بيتغيّر
test('items: import any PDF (scanned, password, choose the price column)', async () => {
  test.setTimeout(240_000);
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل الملفات', activity: 'تجارة عامة' });
    await nav(page, 'المواد');
    await page.getByRole('button', { name: 'استيراد من PDF' }).click();
    const modal = page.locator('.modal', { hasText: 'استيراد مواد من PDF' });
    const prices = () => modal.locator('input.pdf-price').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    // ممسوحة: بتنقرا كصورة كاملة
    await modal.locator('input[type=file]').setInputFiles(resolve('tests/fixtures/pdf/scanned.pdf'));
    await expect(modal.locator('.pdf-rows tbody tr').first()).toBeVisible({ timeout: 180_000 });
    expect(await prices()).toEqual(['24.5', '11', '13.5', '65', '18.25']);
    // بكلمة سر
    await modal.locator('input[type=file]').setInputFiles(resolve('tests/fixtures/pdf/locked.pdf'));
    await modal.locator('.pdf-pass input').fill('0000');
    await modal.getByRole('button', { name: 'فتح الملف' }).click();
    await expect(modal.getByText('كلمة السر غلط')).toBeVisible();
    await modal.locator('.pdf-pass input').fill('1234');
    await modal.getByRole('button', { name: 'فتح الملف' }).click();
    await expect(modal.locator('.pdf-rows tbody tr')).toHaveCount(5);
    // أعمدة أرقام كتيرة: السعر = الإفرادي، وفيك تختار الإجمالي
    await modal.locator('input[type=file]').setInputFiles(resolve('tests/fixtures/pdf/multi-cols.pdf'));
    await expect(modal.locator('.pdf-rows tbody tr')).toHaveCount(4);
    expect(await prices()).toEqual(['3.5', '12', '7.25', '2']);
    await modal.locator('select.pdf-price-col').selectOption('الإجمالي');
    expect(await prices()).toEqual(['35', '48', '43.5', '40']);
    await page.screenshot({ path: 'test-results/pdf-import-any.png' });
  } finally {
    await close();
  }
});
