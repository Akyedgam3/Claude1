import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// إيصال «مركز بهيج»: «مجموع الكمية 65 قطعة + 3 كرتونة + 72 كيس + 5 كيلو» طلع برّا عرض الورقة وانقص آخرو
test('thermal receipt: long quantity total wraps inside the paper', async () => {
  const dir = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'qty-wrap-'));
  const { app, page, close } = await launch();
  await app.evaluate((_e, d) => {
    (globalThis as any).__waznPrint = async (wc: any, o: any, cb: (ok: boolean) => void) => {
      const fit = await wc.executeJavaScript(`[...document.querySelectorAll('.t-totals div')].every((d) => d.scrollWidth <= d.clientWidth + 1 && d.getBoundingClientRect().right <= document.documentElement.clientWidth + 1)`);
      const data = await wc.printToPDF({ printBackground: true, pageSize: { width: o.pageSize.width / 25400, height: o.pageSize.height / 25400 }, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
      const fs = ((process as any).getBuiltinModule?.('node:fs') ?? (process as any).mainModule.require('fs'));
      fs.writeFileSync(`${d}/receipt.pdf`, data);
      fs.writeFileSync(`${d}/fit.txt`, String(fit));
      cb(true);
    };
  }, dir);
  try {
    await activate(page);
    await createCompany(page, { name: 'مركز التجربة', activity: 'سوبرماركت' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const units = [['a', 'قطعة', 65], ['b', 'كرتونة', 3], ['c', 'كيس', 72], ['d', 'كيلو', 5]] as const;
    for (const [id, unit] of units) await call('saveItem', { id, code: id.toUpperCase(), name: `مادة ${unit}`, kind: 'stock', unit, price: 1000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: units.map(([id]) => ({ itemId: id, qty: 500, unitCost: 500 })) });
        await nav(page, 'نقطة البيع');
    const box = page.locator('.pos-search input').first();
    for (const [id, , n] of units) {
      await box.fill(id.toUpperCase());
      await box.press('Enter');
      const line = page.locator('.pos-line-wrap').last();
      await line.locator('.qty-box input').fill(String(n));
    }
    await page.getByRole('checkbox', { name: 'طباعة الإيصال تلقائياً' }).check();
    await page.getByRole('button', { name: 'دفع نقداً' }).click();
    await toast(page, 'تم البيع');
    await expect.poll(() => fs.existsSync(`${dir}/fit.txt`)).toBe(true);
    const text = execFileSync('pdftotext', ['-layout', `${dir}/receipt.pdf`, '-']).toString();
    expect(text).toContain('كيلو');
    expect(fs.readFileSync(`${dir}/fit.txt`, 'utf8')).toBe('true');
  } finally {
    await close();
  }
});

// «بدنا ما يتذبو ويعيرو الطابعة»: طابعة كاشير معروفة بالاسم ← الإيصال صورة ESC/POS بطولو الحقيقي + قص، بلا تعريف
test('thermal receipt goes straight to a known receipt printer with its real length and a cut', async () => {
  const dir = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'direct-'));
  const { app, page, close } = await launch();
  await app.evaluate((_e, d) => {
    const fs = ((process as any).getBuiltinModule?.('node:fs') ?? (process as any).mainModule.require('fs'));
    (globalThis as any).__waznRaw = (printer: string, data: Uint8Array) => {
      fs.writeFileSync(`${d}/raw.bin`, Buffer.from(data));
      fs.writeFileSync(`${d}/printer.txt`, printer);
    };
    (globalThis as any).__waznPrint = (_wc: any, _o: any, cb: (ok: boolean) => void) => {
      fs.writeFileSync(`${d}/driver.txt`, 'used');
      cb(true);
    };
  }, dir);
  try {
    await activate(page);
    await createCompany(page, { name: 'مركز التجربة', activity: 'سوبرماركت' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const st = await page.evaluate(() => (window as any).mizan.invoke('company:state'));
    await call('updateCompany', { print: { ...(st?.state?.info?.print ?? st?.info?.print ?? {}), printers: { receipt: 'Xprinter XP-365B (Copy 1)' } } });
    await call('saveItem', { id: 'a', code: 'A', name: 'مادة تجربة', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'a', qty: 50, unitCost: 500 }] });
    await nav(page, 'نقطة البيع');
    const box = page.locator('.pos-search input').first();
    await box.fill('A');
    await box.press('Enter');
    await page.getByRole('checkbox', { name: 'طباعة الإيصال تلقائياً' }).check();
    await page.getByRole('button', { name: 'دفع نقداً' }).click();
    await toast(page, 'تم البيع');
    await expect.poll(() => fs.existsSync(`${dir}/raw.bin`), { timeout: 15000 }).toBe(true);
    expect(fs.readFileSync(`${dir}/printer.txt`, 'utf8')).toBe('Xprinter XP-365B (Copy 1)');
    expect(fs.existsSync(`${dir}/driver.txt`)).toBe(false);
    const b = fs.readFileSync(`${dir}/raw.bin`);
    expect([...b.subarray(0, 2)]).toEqual([0x1b, 0x40]);
    expect([...b.subarray(b.length - 4)]).toEqual([0x1d, 0x56, 0x42, 0x10]);
    // فك الصورة: كل شريحة GS v 0
    let i = 5;
    let widthBytes = 0;
    const rows: Buffer[] = [];
    while (i < b.length && b[i] === 0x1d && b[i + 1] === 0x76) {
      widthBytes = b[i + 4]! | (b[i + 5]! << 8);
      const n = b[i + 6]! | (b[i + 7]! << 8);
      for (let r = 0; r < n; r++) rows.push(b.subarray(i + 8 + r * widthBytes, i + 8 + (r + 1) * widthBytes));
      i += 8 + n * widthBytes;
    }
    expect(widthBytes).toBe(72);
    const mm = rows.length / 8;
    expect(mm).toBeGreaterThan(40);
    expect(mm).toBeLessThan(200);
    const ink = rows.reduce((t, r) => t + r.reduce((a, v) => a + (v ? 1 : 0), 0), 0);
    expect(ink).toBeGreaterThan(500);
    // صورة PBM للعين
    fs.writeFileSync(`${dir}/raw.pbm`, Buffer.concat([Buffer.from(`P4\n${widthBytes * 8} ${rows.length}\n`), ...rows]));
  } finally {
    await close();
  }
});
