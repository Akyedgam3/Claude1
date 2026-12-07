import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick, toast } from './helpers';

// طلب زبون: عمولة عن فواتير محددة، أو عالمدفوع بس، أو زباين بدون عمولة
test('المسوّقين: بدون عمولة لفاتورة، زبون بدون عمولة، والعمولة عالمقبوض', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل العمولات', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveParty', { id: 'ahmad', kind: 'supplier', name: 'أحمد المسوّق', marketerRate: 10, commissionMode: 'total' });
    await call('saveParty', { id: 'c1', kind: 'customer', name: 'سامر' });
    await call('saveParty', { id: 'c2', kind: 'customer', name: 'ماهر' });
    const d = new Date().toISOString().slice(0, 10);
    const sale = (partyId: string, total: number, paid: number) => call('postInvoice', { kind: 'sale', date: d, partyId, currency: 'SYP', lines: [{ itemId: null, description: 'بضاعة', qty: 1, price: total }], paid, marketerId: 'ahmad' });
    await sale('c1', 10000000, 10000000);
    await sale('c2', 20000000, 0);

    await nav(page, 'المسوّقين');
    const card = page.locator('.marketer-card', { hasText: 'أحمد المسوّق' });
    await expect(card.locator('.marketer-nums')).toContainText('30,000');
    await card.getByRole('button', { name: /فواتيره/ }).click();
    const row = card.locator('tbody tr', { hasText: 'سامر' });
    // 1) فاتورة وحدة بدون عمولة
    await row.getByRole('button', { name: 'بدون عمولة' }).click();
    await toast(page, /انشالت العمولة/);
    await expect(row).toContainText('بدون عمولة');
    await expect(card.locator('.marketer-nums')).toContainText('20,000');
    await row.getByRole('button', { name: 'رجّع العمولة' }).click();
    await toast(page, /رجعت العمولة/);
    await expect(card.locator('.marketer-nums')).toContainText('30,000');

    // 2) العمولة عالمقبوض: ماهر ما دفع شي
    await card.getByRole('button', { name: 'تعديل' }).click();
    const m = page.locator('.modal');
    await m.getByText('العمولة بس على المقبوض').click();
    await m.getByRole('button', { name: 'حفظ' }).click();
    await toast(page, /تم التعديل/);
    await expect(card.locator('.marketer-nums')).toContainText('10,000');
    // دفع نص فاتورة ماهر ← نص عمولتها
    await call('postVoucher', { kind: 'receipt', date: d, amount: 10000000, partyId: 'c2', memo: 'دفعة' });
    await expect(card.locator('.marketer-nums')).toContainText('20,000');

    // 3) سامر بدون عمولة من اليوم
    await card.getByRole('button', { name: 'تعديل' }).click();
    await pick(page, m.locator('.commission-stops input').last(), 'سامر');
    await expect(m.locator('.stop-row')).toContainText('سامر');
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    await m.getByRole('button', { name: 'حفظ' }).click();
    await toast(page, /تم التعديل/);
    await expect(card.locator('.marketer-nums')).toContainText('10,000');
    await expect(card.locator('tbody tr', { hasText: 'سامر' })).toContainText('زبون بدون عمولة');
  } finally {
    await close();
  }
});
