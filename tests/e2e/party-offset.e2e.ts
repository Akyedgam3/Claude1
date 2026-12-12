import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick } from './helpers';

// زبون ومورد بنفس الوقت: اقتراح «دون دفع» بفاتورة الشراء، كشف «الفواتير غير المسددة بس»، وتعديل سند بيختار الفواتير
test('offset purchase hint, unpaid-only statement, voucher edit picks invoices', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'شوكولا', activity: 'سوبرماركت' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveParty', { id: 'r', kind: 'both', name: 'الراشد' });
    await call('saveItem', { id: 'a', code: '1', name: 'شوكولا', kind: 'stock', unit: 'قطعة', price: 100000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-10-01', lines: [{ itemId: 'a', qty: 50, unitCost: 50000 }] });
    for (const d of ['2026-10-04', '2026-10-05', '2026-10-06']) await call('postInvoice', { kind: 'sale', date: d, partyId: 'r', paid: 0, lines: [{ itemId: 'a', qty: 1, price: 100000 }] });
    await call('postVoucher', { kind: 'receipt', date: '2026-10-20', partyId: 'r', amount: 100000, memo: 'قبض' });

    // فاتورة شراء: عليه إلنا، فبيقترح خصمها من حسابه
    await nav(page, 'فاتورة شراء');
    await pick(page, page.locator('.field', { hasText: 'المورد' }).locator('input').first(), 'الراشد');
    await page.getByRole('button', { name: 'خصم من الصندوق' }).click();
    await expect(page.locator('.offset-hint')).toContainText('عليه إلنا');
    await page.locator('.offset-hint').getByRole('button', { name: 'خصمها من حسابه' }).click();
    await expect(page.locator('.offset-hint')).toHaveCount(0);

    // كشف الحساب: الفواتير غير المسددة بس
    await nav(page, 'كشف الحساب');
    await pick(page, page.locator('.statement-target input').first(), 'الراشد');
    await page.getByRole('button', { name: 'الفواتير غير المسددة بس' }).click();
    const t = page.locator('table.open-invoices');
    await expect(t.locator('tbody tr')).toHaveCount(2);
    await expect(t.locator('tfoot')).toContainText('2,000');
    await page.screenshot({ path: 'test-results/party-offset-open.png' });
    await page.getByRole('button', { name: 'كل الفواتير والدفعات' }).click();

    // تعديل السند: بتبيّن الفواتير التلاتة ليختار
    await nav(page, 'سندات القبض والدفع');
    await page.getByRole('button', { name: 'تعديل' }).first().click();
    await expect(page.locator('.apply-invoices .apply-row')).toHaveCount(3);
    await page.locator('.apply-invoices .apply-row').nth(2).locator('input').fill('1000');
    await page.screenshot({ path: 'test-results/party-offset-edit.png' });
    await page.getByRole('button', { name: /حفظ|تعديل السند/ }).last().click();
    await expect.poll(async () => {
      const st = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
      const v = st.entries.find((e: any) => e.source?.type === 'receipt' && !e.voidOf && !st.voided[e.id]);
      return v?.applies?.length;
    }).toBe(1);
  } finally {
    await close();
  }
});
