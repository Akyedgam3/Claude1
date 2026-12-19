import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// طلب صاحب المشروع: «سويها تتعدل من الاعدادات» — تغيير العملة الأساسية من سوري لدولار
test('change the base currency from Settings', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const state = async () => (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    const today = new Date().toISOString().slice(0, 10);
    await call('setRate', { date: today, currency: 'USD', kind: 'market', rate: 130 });
    await call('saveItem', { id: 'x', code: '0001', name: 'خدمة', kind: 'service', unit: 'قطعة', price: 0, priceCurrency: 'SYP' });
    // بيعة بالليرة 2,600 ل.س = 20$
    await call('postInvoice', { kind: 'sale', date: today, lines: [{ itemId: 'x', qty: 1, price: 260_000 }], paid: 260_000 });

    await nav(page, 'الإعدادات');
    await page.getByRole('tab', { name: 'الشركة' }).or(page.getByRole('button', { name: 'الشركة', exact: true })).first().click();
    await page.locator('[data-change-base]').click();
    await expect(page.locator('.change-base select')).toHaveValue('USD');
    await expect(page.locator('[data-base-rate]')).toHaveValue('130');
    await page.screenshot({ path: 'test-results/change-base-dialog.png' });
    await page.locator('[data-base-apply]').click();
    await page.getByRole('button', { name: /نعم|متأكد|تأكيد|موافق/ }).first().click();
    await expect(page.locator('.change-base')).toHaveCount(0);
    await expect(page.getByText('العملة الأساسية: دولار', { exact: false })).toBeVisible();

    const st = await state();
    expect(st.info.baseCurrency).toBe('USD');
    const sale = st.entries.find((e: any) => e.source?.type === 'invoice' || e.memo?.includes('فاتورة'));
    const d = sale.lines.reduce((s: number, l: any) => s + l.baseDebit, 0);
    expect(d).toBe(2_000); // 20$
    // الصندوق فيه الليرات نفسها
    const box = st.entries.flatMap((e: any) => e.lines).filter((l: any) => l.accountId === '1101').reduce((s: number, l: any) => s + l.debit - l.credit, 0);
    expect(box).toBe(260_000);
    await page.screenshot({ path: 'test-results/change-base-currency.png' });
  } finally {
    await close();
  }
});
