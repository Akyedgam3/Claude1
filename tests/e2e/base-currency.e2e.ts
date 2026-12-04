import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// شركة بعملة غير الليرة (تركيا والدول العربية): العملة من المعالج، الدليل والضريبة حسب البلد، والبيانات التجريبية بعملتها
test('new company in Turkish lira with demo data', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'Market Istanbul', activity: 'سوبرماركت', currency: 'TRY', demo: true });
    const st = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    expect(st.info.baseCurrency).toBe('TRY');
    expect(Object.keys(st.currencies).sort()).toEqual(['TRY', 'USD']);
    expect(st.accounts['1101'].name).toBe('الصندوق (ليرة تركية)');
    expect(st.taxes.consumption).toMatchObject({ percent: 20 });
    expect(st.invoices.length).toBeGreaterThan(0);
    expect(st.rates.find((r: { currency: string }) => r.currency === 'USD').rate).toBeCloseTo(41, 0);
    // المواد مسعّرة بالليرة التركية
    const items = Object.values(st.items) as { priceCurrency: string }[];
    expect(items.every((i) => i.priceCurrency === 'TRY' || i.priceCurrency === 'USD')).toBe(true);
    await nav(page, 'المواد');
    await expect(page.locator('.page')).toContainText('₺');
  } finally {
    await close();
  }
});
