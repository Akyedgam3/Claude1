import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// زبون: كشف حساب رأس المال طالع بالسالب «وهو بلّش جديد». الرصيد بلا إشارة ناقص ومعه «دائن»
test('account statement shows credit balances as «دائن», not negative', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل جديد', activity: 'تجارة عامة' });
    const today = new Date().toISOString().slice(0, 10);
    await page.evaluate((d) => (window as any).mizan.invoke('company:call', 'postVoucher', [{ kind: 'receipt', date: d, amount: 5_000_000, currency: 'SYP', accountId: '3101', memo: 'رأس مال' }]), today);
    await nav(page, 'التقارير');
    await page.getByRole('button', { name: 'كشف حساب', exact: true }).click();
    await page.locator('select').filter({ has: page.locator('option[value="3101"]') }).first().selectOption('3101');
    const closing = page.locator('tfoot [data-side]');
    await expect(closing).toContainText('دائن');
    await expect(closing).not.toContainText('-');
  } finally {
    await close();
  }
});
