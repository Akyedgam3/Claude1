import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick } from './helpers';

// طلبات زبون: «آخر سعر» لنفس الزبون كسعر افتراضي (خيار)، وزر واتساب بطباعة السند
test('last price option for the same customer; voucher whatsapp button', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'ديجيتال', activity: 'سوبرماركت' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveParty', { id: 'm', kind: 'customer', name: 'مجاهد', phone: '0999111222' });
    await call('saveItem', { id: 'a', code: '1', name: 'شاحن', kind: 'stock', unit: 'قطعة', price: 100000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-10-01', lines: [{ itemId: 'a', qty: 50, unitCost: 50000 }] });
    await call('postInvoice', { kind: 'sale', date: '2026-12-01', partyId: 'm', paid: 0, lines: [{ itemId: 'a', qty: 1, price: 90000 }] });
    const info = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state.info;
    await call('updateCompany', { print: { ...(info.print ?? {}), lastPriceSale: true } });

    await nav(page, 'فاتورة مبيع');
    await pick(page, page.locator('.field', { hasText: 'العميل' }).locator('input').first(), 'مجاهد');
    await pick(page, page.locator('table.lines tbody tr').first().locator('.with-button input').first(), 'شاحن');
    await expect(page.locator('table.lines tbody tr').first().locator('td[data-label="السعر"] input')).toHaveValue('900');

    // سند قبض: زر واتساب بنافذة الطباعة
    await call('postVoucher', { kind: 'receipt', date: '2026-12-02', partyId: 'm', amount: 50000, memo: 'دفعة' });
    await nav(page, 'سندات القبض والدفع');
    await page.getByRole('button', { name: /طباعة/ }).first().click();
    await expect(page.locator('.modal').getByRole('button', { name: 'واتساب' })).toBeVisible();
    await page.screenshot({ path: 'test-results/voucher-wa.png' });
  } finally {
    await close();
  }
});
