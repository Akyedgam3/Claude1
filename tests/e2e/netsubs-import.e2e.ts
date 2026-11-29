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
