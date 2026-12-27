import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav } from './helpers';

// «أول 3-4 ملصقات بيطلعو مو نظاميين»: البرنامج بيبعت كل ملصق صفحة بمقاسه بالضبط حتى مع قائمة مواد طويلة
// (اللي بيضل = معايرة الطابعة على الفراغ بين الملصقات)
test('N labels = N pages of exactly the label size, even with a long items list behind the window', async () => {
  const { app, page, home, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل ملصقات', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItems', Array.from({ length: 80 }, (_, i) => ({ id: 'i' + i, code: String(1000 + i), barcode: String(6000000000000 + i), name: 'مادة ' + i, kind: 'stock', unit: 'قطعة', price: 90, priceCurrency: 'USD' })));
    const out = path.join(home, 'labels.pdf');
    await app.evaluate(({ BrowserWindow }, file) => {
      for (const w of BrowserWindow.getAllWindows()) {
        const wc = w.webContents as any;
        wc.print = async (o: any, cb?: (ok: boolean) => void) => {
          const data = await wc.printToPDF({ printBackground: true, preferCSSPageSize: true, pageSize: { width: o.pageSize.width / 25400, height: o.pageSize.height / 25400 }, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
          ((process as any).getBuiltinModule?.('node:fs') ?? (process as any).mainModule.require('fs')).writeFileSync(file, data);
          cb?.(true);
        };
      }
    }, out);
    await nav(page, 'المواد');
    await page.locator('tr', { hasText: 'مادة 5' }).first().click();
    await page.locator('.modal').getByRole('button', { name: /ملصق|باركود/ }).first().click();
    await page.locator('.modal .field', { hasText: 'كم ملصق' }).locator('input').fill('6');
    await page.locator('.modal button.primary', { hasText: 'طباعة' }).last().click();
    await expect.poll(() => fs.existsSync(out)).toBe(true);
    const info = execFileSync('pdfinfo', [out]).toString();
    expect(info).toMatch(/Pages:\s+6\b/);
    // 40×30 مم = 113.4 × 85 نقطة
    const [, w, h] = /Page size:\s+([\d.]+) x ([\d.]+)/.exec(info)!;
    expect(Math.abs(Number(w) - 113.4)).toBeLessThan(1);
    expect(Math.abs(Number(h) - 85)).toBeLessThan(1);
  } finally {
    await close();
  }
});
