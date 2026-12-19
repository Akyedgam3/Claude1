import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// زبون صناديقو بكل العملات: فاتورة بالليرة بتنقبض على صندوق الدولار من قائمة «الصندوق» والمبلغ بيتحوّل بسعر اليوم
test('a lira sale invoice can be collected into a dollar box', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل', activity: 'موبايلات' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const st = async () => ((await page.evaluate(() => (window as any).mizan.invoke('company:state'))) as any).state;
    const d = new Date().toISOString().slice(0, 10);
    await call('setRate', { date: d, currency: 'USD', kind: 'market', rate: 130 });
    await call('saveAccount', { id: '1110', name: 'صندوق الدولار 2', type: 'asset', parentId: '11', currency: 'USD' });
    await call('saveItem', { id: 'c1', code: 'C1', name: 'كبل شحن', kind: 'service', unit: 'قطعة', price: 650000, priceCurrency: 'SYP' });
    await nav(page, 'فاتورة مبيع');
    const inp = page.locator('table.lines tbody tr').last().locator('.with-button input').first();
    await inp.click();
    await inp.fill('كبل');
    await page.locator('.picker-list li').first().waitFor();
    await inp.press('Enter');
    const box = page.locator('.invoice-totals select, select').filter({ has: page.locator('option[value="1110"]') }).first();
    await box.selectOption('1110');
    await expect(page.getByText('المبلغ بيتسجّل بالصندوق بعملته بسعر اليوم')).toBeVisible();
    await page.keyboard.press('Control+Enter');
    await toast(page, /تم|انحفظت/);
    const s = await st();
    expect(s.invoices.at(-1).split[0]).toMatchObject({ cashAccountId: '1110', boxCurrency: 'USD', boxAmount: 5000 });
  } finally {
    await close();
  }
});
