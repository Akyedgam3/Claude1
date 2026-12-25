import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// محل إنترنت: مشترك جديد من الشاشة، بيبيّن «خلص»، والتجديد بيعمل فاتورة وبيمدّد
test('internet subscribers: add, expired, renew with invoice', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'التقني للإنترنت', activity: 'موبايلات وكمبيوتر وإلكترونيات' });
    const st = async () => (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    const today = new Date().toISOString().slice(0, 10);
    const past = new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10);

    await nav(page, 'الاشتراكات');
    await page.getByRole('button', { name: 'مشترك جديد' }).click();
    const m = page.locator('.modal');
    await m.locator('.field', { hasText: 'اسم مشترك جديد' }).locator('input').fill('أبو أحمد - حي الجامع');
    await m.locator('.field', { hasText: 'رقمه' }).locator('input').fill('0944000000');
    await m.locator('.field', { hasText: 'الباقة' }).locator('input').fill('4 ميغا');
    await m.locator('.field', { hasText: 'السعر بالشهر' }).locator('input').fill('25000');
    await m.locator('.field', { hasText: 'مدفوع لحد' }).locator('input').fill(past);
    await m.locator('.field', { hasText: 'IP' }).locator('input').fill('10.0.0.5');
    await m.getByRole('button', { name: 'حفظ' }).click();
    await toast(page, 'انضاف المشترك');

    const row = page.locator('table.netsubs-table tbody tr').first();
    await expect(row).toContainText('أبو أحمد');
    await expect(row).toContainText('خلص من 5 يوم');
    await expect(row.getByRole('button', { name: 'واتساب' })).toBeVisible();

    await row.getByRole('button', { name: 'تجديد' }).click();
    await page.locator('.modal').getByRole('button', { name: 'تجديد وفاتورة' }).click();
    await toast(page, 'تجدّد لحد');
    await expect(row).toContainText(/باقي (29|30|31) يوم/);
    const s = await st();
    const sub = Object.values(s.netSubs as Record<string, any>)[0];
    expect(sub.renewals).toHaveLength(1);
    expect(sub.renewals[0].from).toBe(today);
    const inv = s.invoices.at(-1);
    expect(inv.total / 10 ** s.currencies['SYP'].decimals).toBe(25000);
    expect(inv.lines[0].description).toContain('4 ميغا');
  } finally {
    await close();
  }
});

// ملف زبون: عنوان فوق الجدول وعمود الباقة باسم ما منعرفو («نوع الخدمة»): بيختار العمود بإيدو
test('import subscribers: title row above the table, plan column picked by hand', async () => {
  const path = await import('node:path');
  const ExcelJS = (await import('exceljs')).default;
  const { app, page, home, close } = await launch();
  try {
    const file = path.join(home, 'subs.xlsx');
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('فاضية', { state: 'hidden' });
    const ws = wb.addWorksheet('المشتركين');
    ws.addRow(['مشتركين أبو خالد نت']);
    ws.addRow(['الإسم الأول', 'الاسم الأخير', 'نوع الخدمة', 'السعر']);
    ws.addRow(['العنجاري', 'للاتصالات', '5M', 10]);
    ws.addRow(['سامر', 'حداد', '10M', 15]);
    await wb.xlsx.writeFile(file);
    await activate(page);
    await createCompany(page, { name: 'أبو خالد نت', activity: 'موبايلات وكمبيوتر وإلكترونيات' });
    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as never;
    }, file);
    await nav(page, 'الاشتراكات');
    await page.getByRole('button', { name: /استيراد من Excel/ }).click();
    const m = page.locator('.modal');
    await m.getByRole('button', { name: 'اختيار الملف…' }).click();
    await m.locator('[data-plan-pick] select').selectOption('نوع الخدمة');
    await m.getByRole('button', { name: 'استيراد 2 مشترك' }).click();
    await toast(page, /انضاف 2 مشترك/);
    const s = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    const subs = Object.values(s.netSubs as Record<string, any>);
    expect(subs.map((x) => x.plan).sort()).toEqual(['10M', '5M']);
  } finally {
    await close();
  }
});

// زبون: الباقات بالدولار والزبون بيدفع ليرة، بدو الدفعة تدخل عصندوق الليرة
test('renew a dollar plan into the lira box', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'نت الدولار', activity: 'موبايلات وكمبيوتر وإلكترونيات' });
    const call = (m: string, ...a: unknown[]) => page.evaluate(([m, a]) => (window as any).mizan.invoke('company:call', m, a), [m, a] as const);
    const st = async () => (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    const today = new Date().toISOString().slice(0, 10);
    await call('setRate', { date: today, currency: 'USD', kind: 'market', rate: 120 });
    await call('saveAccount', { id: '1119', name: 'صندوق الليرة', type: 'asset', parentId: '11', currency: 'SYP', isGroup: false });
    await call('saveParty', { id: 'p1', kind: 'customer', name: 'أبو خالد' });
    await call('saveNetSub', { id: 'n1', partyId: 'p1', plan: '4M', price: 1000, currency: 'USD', months: 1, start: today, paidUntil: today });

    await nav(page, 'الاشتراكات');
    const row = page.locator('table.netsubs-table tbody tr').first();
    await row.getByRole('button', { name: 'تجديد' }).click();
    const m = page.locator('.modal');
    const boxSel = m.locator('.field', { hasText: 'الصندوق' }).locator('select');
    await boxSel.selectOption('1119');
    await expect(m.locator('[data-renew-box]')).toContainText('1,200');
    await m.getByRole('button', { name: 'تجديد وفاتورة' }).click();
    await toast(page, 'تجدّد لحد');
    const s = await st();
    const bal = s.entries.flatMap((e: any) => e.lines).filter((x: any) => x.accountId === '1119').reduce((t: number, x: any) => t + x.debit - x.credit, 0);
    expect(bal / 10 ** s.currencies['SYP'].decimals).toBe(1200);
  } finally {
    await close();
  }
});
