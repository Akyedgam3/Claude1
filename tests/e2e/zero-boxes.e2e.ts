import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// «بدي يتصفر نهائي، ما بدي يروح لصندوق تاني»: الإعدادات ← تصفير الشركة ← «تصفير الصناديق»
test('zero cash boxes permanently from settings', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const today = new Date().toISOString().slice(0, 10);
    await call('postEntry', { date: today, memo: 'رأس مال', lines: [{ accountId: '1101', debit: 1_000_000 }, { accountId: '3101', credit: 1_000_000 }] });

    await nav(page, 'الإعدادات');
    await page.getByRole('tab', { name: 'تصفير الشركة' }).or(page.getByRole('button', { name: 'تصفير الشركة' })).first().click();
    await page.locator('[data-reset-boxes]').click();
    await page.locator('[data-zero-boxes] input[data-box="1101"]').check();
    await page.locator('[data-zero-go]').click();
    await page.locator('.modal').getByRole('button', { name: /تأكيد|نعم|موافق/ }).first().click();
    await toast(page, 'تم تصفير الصناديق');
    const st = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    const bal = (id: string) => st.entries.flatMap((e: any) => e.lines).filter((l: any) => l.accountId === id).reduce((t: number, l: any) => t + l.debit - l.credit, 0);
    expect(bal('1101')).toBe(0);
    await expect(page.locator('[data-zero-boxes]')).toContainText('كل الصناديق رصيدها صفر');
  } finally {
    await close();
  }
});
