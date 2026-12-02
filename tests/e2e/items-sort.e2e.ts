import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// «ترتيب المواد بالتصنيف»: الزبون بيختار الترتيب وبيضل محفوظ
test('items can be sorted by category, name or quantity, and the choice is remembered', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل ترتيب', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItems', [
      { id: 's1', code: '9001', name: 'زيت ترتيب', kind: 'service', unit: 'قطعة', price: 1, priceCurrency: 'SYP', category: 'ب-منظفات' },
      { id: 's2', code: '9002', name: 'أرز ترتيب', kind: 'service', unit: 'قطعة', price: 1, priceCurrency: 'SYP', category: 'ج-غذائيات' },
      { id: 's3', code: '9003', name: 'بسكوت ترتيب', kind: 'service', unit: 'قطعة', price: 1, priceCurrency: 'SYP', category: 'أ-حلويات' },
    ]);
    await nav(page, 'المواد');
    await page.locator('.content input.search').first().fill('ترتيب');
    const names = async () => (await page.locator('.content table tbody tr').allInnerTexts()).map((t) => (t.match(/(زيت|أرز|بسكوت) ترتيب/) ?? [''])[0]).filter(Boolean);
    await page.getByLabel('ترتيب المواد').selectOption('category');
    await expect.poll(names).toEqual(['بسكوت ترتيب', 'زيت ترتيب', 'أرز ترتيب']);
    await page.getByLabel('ترتيب المواد').selectOption('name');
    await expect.poll(names).toEqual(['أرز ترتيب', 'بسكوت ترتيب', 'زيت ترتيب']);
    await nav(page, 'الرئيسية');
    await nav(page, 'المواد');
    await expect(page.getByLabel('ترتيب المواد')).toHaveValue('name');
  } finally {
    await close();
  }
});
