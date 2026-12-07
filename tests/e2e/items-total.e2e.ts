import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// طلب زبون: بالمواد بعد متوسط التكلفة «إجمالي التكلفة»، وتحت مجموع الكل = قديش في بالمستودع مصاري
test('items list: total cost per item and stock value at the bottom', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل المجموع', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'a', code: 'A1', name: 'زيت', kind: 'stock', unit: 'قطعة', price: 300000, priceCurrency: 'SYP' });
    await call('saveItem', { id: 'b', code: 'B1', name: 'رز', kind: 'stock', unit: 'كيس', price: 500000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'a', qty: 10, unitCost: 200000 }, { itemId: 'b', qty: 4, unitCost: 350000 }] });
    await nav(page, 'المواد');
    await expect(page.locator('thead')).toContainText('إجمالي التكلفة');
    await expect(page.locator('tbody tr', { hasText: 'زيت' })).toContainText('20,000');
    await expect(page.locator('tbody tr', { hasText: 'رز' })).toContainText('14,000');
    const foot = page.locator('tfoot tr.total-row');
    await expect(foot).toContainText('المجموع');
    await expect(foot).toContainText('34,000');
    await expect(foot).toContainText('قيمة المستودع');
    await page.screenshot({ path: 'test-results/items-total.png' });
  } finally {
    await close();
  }
});
