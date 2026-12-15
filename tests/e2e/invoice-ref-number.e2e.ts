import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// زبون: «إذا دخّلنا رقم فاتورة من عنا بدنا ياه يطلع بدل الرقم التلقائي، وجدول الديون المستند سطر واحد»
test('manual invoice number replaces the automatic one in debts and the invoice log', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل الأرقام', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveParty', { id: 'p', kind: 'customer', name: 'لؤلؤة الشرق' });
    await call('saveItem', { id: 's', code: 'S', name: 'شوكولا', kind: 'stock', unit: 'علبة', price: 100000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 's', qty: 50, unitCost: 80000 }] });
    await call('postInvoice', { kind: 'sale', date: '2026-11-25', partyId: 'p', paid: 0, ref: 'A-457', lines: [{ itemId: 's', qty: 2, price: 100000 }] });
    await call('postInvoice', { kind: 'sale', date: '2026-11-26', partyId: 'p', paid: 0, lines: [{ itemId: 's', qty: 1, price: 100000 }] });
    const auto = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state.invoices.at(-1).number;

    await nav(page, 'الديون');
    await page.locator('.content table tbody tr.clickable', { hasText: 'لؤلؤة الشرق' }).first().click();
    const docs = page.locator('table.compact').first().locator('tbody tr td:nth-child(2)');
    await expect(docs).toHaveText([`فاتورة مبيع A-457`, `فاتورة مبيع ${auto}`]);
    await page.screenshot({ path: 'test-results/screens/debts-ref.png' });
    await page.keyboard.press('Escape');

    await nav(page, 'سجل الفواتير');
    await expect(page.locator('table tbody tr', { hasText: 'A-457' })).toHaveCount(1);
  } finally {
    await close();
  }
});
