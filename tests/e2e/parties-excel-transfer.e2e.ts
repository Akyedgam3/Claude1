import path from 'node:path';
import ExcelJS from 'exceljs';
import { expect, test } from '@playwright/test';
import { activate, launch, nav, pick, toast, companyWizard } from './helpers';

// «خلي كلشي يقدرو يصدروه ويستوردو من اكسل ورقم الفاتوره يقدرو يعدلوه» + «زبون دفع لزبون تاني بحمص»
test('parties from Excel, debt transfer, Excel on every table, next invoice number', async () => {
  const { app, page, home, close } = await launch();
  try {
    const file = path.join(home, 'parties.xlsx');
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('الزباين');
    ws.addRow(['اسم العميل', 'الموبايل', 'الرصيد', 'النوع']);
    ws.addRow(['أبو أحمد', '0933111222', 100000, 'عميل']);
    ws.addRow(['فلان حمص', '0944', '', 'زبون']);
    ws.addRow(['مستودع الشام', '', -50000, 'مورد']);
    await wb.xlsx.writeFile(file);
    const saved: string[] = [];
    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as never;
    }, file);
    await app.evaluate(({ dialog }, dir) => {
      let n = 0;
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath: `${dir}/out-${++n}.xlsx` })) as never;
    }, home);

    await activate(page);
    await companyWizard(page, { activity: 'موبايلات', name: 'محل', owner: 'المالك' });
    await page.getByRole('button', { name: 'حفظته، تابع' }).click();
    const st = async () => ((await page.evaluate(() => (window as any).mizan.invoke('company:state'))) as any).state;

    await nav(page, 'العملاء والموردون');
    await page.locator('[data-party-import]').click();
    await expect(page.locator('[data-party-import-summary]')).toContainText('أسماء جديدة: 3');
    await page.locator('[data-party-import-run]').click();
    await toast(page, 'تمت إضافة 3 اسم');
    await expect(page.locator('table.table')).toContainText('مستودع الشام');

    // تحويل دين: أبو أحمد سلّم 60000 لفلان حمص
    await nav(page, 'الديون');
    await page.locator('[data-debt-transfer]').click();
    const m = page.locator('.modal', { hasText: 'تحويل دين' });
    await pick(page, m.locator('.field', { hasText: 'مين دفع' }).locator('input'), 'أبو أحمد');
    await pick(page, m.locator('.field', { hasText: 'مين قبض' }).locator('input'), 'فلان حمص');
    await expect(m.locator('[data-transfer-owes]')).toContainText('عليه هلق');
    await m.locator('[data-transfer-amount]').fill('60000');
    await m.locator('[data-transfer-save]').click();
    await toast(page, 'تم تحويل الدين');
    await expect(page.locator('[data-transfer-done]')).toContainText('أبو أحمد دفع');
    await page.getByRole('button', { name: 'تم' }).click();
    const s1 = await st();
    const bal = (name: string) => {
      const p = Object.values(s1.parties as Record<string, any>).find((x) => x.name === name)!;
      return s1.entries.flatMap((e: any) => e.lines).filter((l: any) => l.partyId === p.id).reduce((a: number, l: any) => a + l.baseDebit - l.baseCredit, 0);
    };
    expect(bal('أبو أحمد')).toBe(bal('فلان حمص') * 4 / 6);
    expect(bal('فلان حمص')).toBeGreaterThan(0);

    // زر Excel تلقائي بشاشة ما إلها تصدير
    await nav(page, 'المستخدمون');
    await page.locator('[data-auto-export]').click();
    await toast(page, 'تم حفظ الملف');
    const out = new ExcelJS.Workbook();
    await out.xlsx.readFile(`${home}/out-1.xlsx`);
    expect(JSON.stringify(out.worksheets[0]!.getSheetValues())).toContain('المالك');

    // الرقم الجاي لفواتير المبيع
    await nav(page, 'الإعدادات');
    await page.getByRole('button', { name: 'الطباعة والفواتير' }).click();
    await page.locator('[data-next-number="sale"]').fill('1000');
    await page.locator('[data-invoice-numbers] button').first().click();
    await toast(page, 'الفاتورة الجاية رقمها 1000');
    expect((await st()).counters.sale).toBe(999);
  } finally {
    await close();
  }
});
