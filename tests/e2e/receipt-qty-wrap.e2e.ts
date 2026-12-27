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
      const fs = (process as any).getBuiltinModule('node:fs');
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
    await call('saveSettings', { print: { ...(await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state.info.print, receiptPaper: '80mm' } }).catch(() => {});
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
