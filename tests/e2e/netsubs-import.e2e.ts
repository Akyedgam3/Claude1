import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { activate, createCompany, launch, nav, toast } from './helpers';

// مزوّد إنترنت: استيراد المشتركين من ملف تصدير RADIUS (CSV)، مع سعر لكل باقة لأنه الملف ما فيه أسعار
test('internet subscribers: import from a RADIUS CSV', async () => {
  const { app, page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'شبكة النور', activity: 'مزوّد إنترنت' });
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'radius-')), 'users.csv');
    fs.writeFileSync(file, 'username,profile,comment,phone,expiration,disabled\nahmad1,4M,أبو أحمد,0944000000,2027-01-31,no\nsamer,8M,سامر,0933111222,2026-12-15,yes\n');
    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as never;
    }, file);
    await nav(page, 'الاشتراكات');
    await page.getByRole('button', { name: 'استيراد من Excel / RADIUS' }).click();
    const m = page.locator('.modal');
    await m.getByRole('button', { name: 'اختيار الملف…' }).click();
    await expect(m).toContainText('لقينا 2 مشترك');
    await m.locator('.field', { hasText: '4M' }).locator('input').fill('25000');
    await m.locator('.field', { hasText: '8M' }).locator('input').fill('40000');
    if (process.env.SHOT) await m.screenshot({ path: process.env.SHOT });
    await m.getByRole('button', { name: 'استيراد 2 مشترك' }).click();
    await toast(page, 'انضاف 2 مشترك');
    const rows = page.locator('table.netsubs-table tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(page.locator('table.netsubs-table')).toContainText('أبو أحمد');
    await expect(page.locator('table.netsubs-table')).toContainText('موقوف');
  } finally {
    await close();
  }
});

// نفس الشي من ملف Excel بعناوين عربية فيه سعر وتاريخ (خانة تاريخ حقيقية بـ Excel)
test('internet subscribers: import from an Arabic Excel sheet', async () => {
  const ExcelJS = (await import('exceljs')).default;
  const { app, page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'شبكة الأمل', activity: 'مزوّد إنترنت' });
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'subs-')), 'المشتركين.xlsx');
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('المشتركين');
    ws.addRow(['اسم المشترك', 'الهاتف', 'الباقة', 'السعر', 'مدفوع لحد', 'اسم المستخدم', 'العنوان']);
    ws.addRow(['محمد الأحمد', '0955123456', '10 ميغا', 35000, new Date(Date.UTC(2027, 0, 15)), 'moh10', 'حي الجامع']);
    ws.addRow(['خالد', '0966000111', '4 ميغا', '20,000', '20/12/2026', 'khaled', '']);
    await wb.xlsx.writeFile(file);
    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as never;
    }, file);
    await nav(page, 'الاشتراكات');
    await page.getByRole('button', { name: 'استيراد من Excel / RADIUS' }).click();
    const m = page.locator('.modal');
    await m.getByRole('button', { name: 'اختيار الملف…' }).click();
    await expect(m).toContainText('لقينا 2 مشترك');
    await expect(m).toContainText('15/01/2027');
    await expect(m).toContainText('20/12/2026');
    await m.getByRole('button', { name: 'استيراد 2 مشترك' }).click();
    await toast(page, 'انضاف 2 مشترك');
    const t = page.locator('table.netsubs-table');
    await expect(t).toContainText('محمد الأحمد');
    await expect(t).toContainText('10 ميغا');
    const subs = (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state.netSubs;
    const moh = Object.values(subs as Record<string, { username?: string; paidUntil: string; price: number; location?: string }>).find((s) => s.username === 'moh10')!;
    expect(moh.paidUntil).toBe('2027-01-15');
    expect(moh.location).toBe('حي الجامع');
    expect(moh.price).toBeGreaterThan(0);
  } finally {
    await close();
  }
});
