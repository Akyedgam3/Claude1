import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// «طباعة فواتير ربع A4»: ورق A6 (105×148 مم)، الفاتورة بورقة وحدة
test('invoice prints on A6 (a quarter of A4) on one page', async () => {
  const { app, page, home, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل ربع', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveParty', { id: 'p', kind: 'customer', name: 'زبون' });
    const lines = [];
    for (let i = 1; i <= 8; i++) {
      await call('saveItem', { id: 'i' + i, code: String(i), name: 'مادة رقم ' + i, kind: 'service', unit: 'قطعة', price: 150000, priceCurrency: 'SYP' });
      lines.push({ itemId: 'i' + i, qty: i, price: 150000 });
    }
    await call('postInvoice', { kind: 'sale', date: '2026-12-01', partyId: 'p', paid: 0, lines });
    await nav(page, 'سجل الفواتير');
    await page.locator('table.table tbody tr').first().click();
    const out = path.join(home, 'a6.pdf');
    await app.evaluate(({ dialog }, f) => { (dialog as any).showSaveDialog = async () => ({ canceled: false, filePath: f }); }, out);
    await page.locator('.page-header select.paper-select').first().selectOption('a6');
    await page.getByRole('button', { name: 'PDF', exact: true }).first().click();
    await expect.poll(() => fs.existsSync(out), { timeout: 20000 }).toBe(true);
    await page.waitForTimeout(500);
    const info = execFileSync('pdfinfo', [out]).toString();
    expect(info).toMatch(/Pages:\s+1\b/);
    const [, w, h] = /Page size:\s+([\d.]+) x ([\d.]+)/.exec(info)!;
    expect(Math.abs(Number(w) - 297.6)).toBeLessThan(2);
    expect(Math.abs(Number(h) - 419.5)).toBeLessThan(2);
    if (process.env.SAVE_PDF) fs.copyFileSync(out, process.env.SAVE_PDF);
  } finally {
    await close();
  }
});
