import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// «الملصقات عم تزحط وتطلع بالعرض»: الطباعة المباشرة (TSPL) بتبعت المقاس والفراغ للطابعة نفسها
// وكل ملصق صورة بقياسه بالظبط (8 نقاط/مم)، بدون تعريف ويندوز.
test('labels print directly to the printer with TSPL', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'labels-raw-'));
  const { app, page, close } = await launch();
  await app.evaluate((_e, d) => {
    (globalThis as any).__waznRaw = (printer: string, data: Uint8Array) => {
      const fs = ((process as any).getBuiltinModule?.('node:fs') ?? (process as any).mainModule.require('fs'));
      fs.writeFileSync(`${d}/${printer}-${Date.now()}.bin`, Buffer.from(data));
    };
  }, dir);
  try {
    await activate(page);
    await createCompany(page, { name: 'محل الملصقات', activity: 'سوبرماركت' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'lb1', code: 'L1', barcode: '401113', name: 'شاحن سامسونج أصلي سريع 25 واط', kind: 'stock', unit: 'قطعة', price: 100000, priceCurrency: 'SYP' });
    await page.evaluate(() => localStorage.setItem('wazn.labels', JSON.stringify({ w: 40, h: 30, name: true, price: true, code: true, mode: 'tspl', gap: 2, printer: 'XP-365B' })));
    await nav(page, 'المواد');
    await page.getByRole('button', { name: 'طباعة ملصقات' }).click();
    await page.getByLabel('كم ملصق').fill('3');
    await page.getByRole('button', { name: 'ملصق تجريبي' }).click();
    await toast(page, 'انبعتت للطابعة');
    await page.getByRole('button', { name: /طباعة 3 ملصق/ }).click();
    await expect.poll(() => fs.readdirSync(dir).length, { timeout: 10000 }).toBe(2);
    const files = fs.readdirSync(dir).sort();
    const job = fs.readFileSync(path.join(dir, files[1]!));
    const s = job.toString('latin1');
    expect(files[1]).toContain('XP-365B');
    expect(s).toContain('SIZE 40 mm,30 mm');
    expect(s).toContain('GAP 2 mm,0 mm');
    expect(s).toContain('BITMAP 0,0,40,240,0,');
    expect(s).toContain('PRINT 1,3');
    fs.mkdirSync('test-results', { recursive: true });
    fs.copyFileSync(path.join(dir, files[1]!), 'test-results/label-direct.bin');
  } finally {
    await close();
  }
});

// «على طابعة كاشير عم يطبع SIZE 40 mm... كنص»: طابعة إيصالات فيها رول ملصقات = صورة ESC/POS (GS v 0) مع إزاحة لليمين.
test('labels print on a receipt (ESC/POS) printer with a right shift', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'labels-escpos-'));
  const { app, page, close } = await launch();
  await app.evaluate((_e, d) => {
    (globalThis as any).__waznRaw = (printer: string, data: Uint8Array) => {
      const fs = ((process as any).getBuiltinModule?.('node:fs') ?? (process as any).mainModule.require('fs'));
      fs.writeFileSync(`${d}/${printer}-${Date.now()}.bin`, Buffer.from(data));
    };
  }, dir);
  try {
    await activate(page);
    await createCompany(page, { name: 'محل الكاشير', activity: 'سوبرماركت' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'lb2', code: 'L2', barcode: '401114', name: 'كابل تايب سي', kind: 'stock', unit: 'قطعة', price: 25000, priceCurrency: 'SYP' });
    await page.evaluate(() => localStorage.setItem('wazn.labels', JSON.stringify({ w: 40, h: 30, name: true, price: true, code: true, mode: 'tspl', gap: 2, printer: 'POS-80' })));
    await nav(page, 'المواد');
    await page.getByRole('button', { name: 'طباعة ملصقات' }).click();
    await page.getByLabel('طريقة الطباعة').selectOption('escpos');
    await expect(page.getByLabel('الغمق (0 - 15)')).toHaveCount(0);
    await page.getByLabel('إزاحة أفقية').fill('20');
    await page.getByLabel('كم ملصق').fill('2');
    await page.getByRole('button', { name: /طباعة 2 ملصق/ }).click();
    await expect.poll(() => fs.readdirSync(dir).length, { timeout: 10000 }).toBe(1);
    const job = fs.readFileSync(path.join(dir, fs.readdirSync(dir)[0]!));
    expect(job.toString('latin1')).not.toContain('SIZE');
    expect([...job.subarray(0, 2)]).toEqual([0x1b, 0x40]);
    const at = job.indexOf(Buffer.from([0x1d, 0x76, 0x30, 0x00]));
    // 40 مم = 320 نقطة + 20 مم إزاحة = 160 نقطة → 60 بايت
    expect(job[at + 4]).toBe(60);
    expect(job.toString('latin1').split('\x1dv0').length - 1).toBe(2);
  } finally {
    await close();
  }
});
