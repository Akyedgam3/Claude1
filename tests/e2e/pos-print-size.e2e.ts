import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// «نقطة البيع عم تعطي أمر تطبع 20 صفحة عالـ80mm»: الإيصال الحراري بينطبع بنافذة لحالها فيها الإيصال بس،
// بطول الإيصال، مهما كانت الشاشة طويلة (120 مادة، أسماء طويلة)
test('POS thermal receipt prints alone, one piece of receipt length', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-isolated-'));
  const { app, page, close } = await launch();
  // بدل الطابعة: PDF بنفس الخيارات اللي رايحة للطابعة
  await app.evaluate((_e, d) => {
    (globalThis as any).__waznPrint = async (wc: any, o: any, cb: (ok: boolean) => void) => {
      const data = await wc.printToPDF({ printBackground: true, pageSize: { width: o.pageSize.width / 25400, height: o.pageSize.height / 25400 }, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
      ((process as any).getBuiltinModule?.('node:fs') ?? (process as any).mainModule.require('fs')).writeFileSync(`${d}/receipt.pdf`, data);
      cb(true);
    };
  }, dir);
  try {
    await activate(page);
    await createCompany(page, { name: 'محل الإيصال', activity: 'سوبرماركت' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    for (let i = 0; i < 120; i++) await call('saveItem', { id: `x${i}`, code: `X${i}`, name: i < 4 ? `بسكويت رقم ${i} باسم طويل كتير كتير مشان تنلف على كذا سطر بالإيصال` : `مادة ${i}`, kind: 'stock', unit: 'قطعة', price: 500000 + i, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [1, 2, 3].map((i) => ({ itemId: `x${i}`, qty: 10, unitCost: 1000 })) });
    await nav(page, 'نقطة البيع');
    for (const n of ['بسكويت رقم 1', 'بسكويت رقم 2', 'بسكويت رقم 3']) await page.locator('.pos-item', { hasText: n }).first().click();
    await page.getByRole('button', { name: 'دفع نقداً' }).click();
    await toast(page, 'تم البيع');
    await page.getByRole('button', { name: 'إعادة طباعة آخر إيصال' }).click();
    await expect.poll(() => fs.readdirSync(dir).length, { timeout: 15000 }).toBeGreaterThan(0);
    const f = path.join(dir, fs.readdirSync(dir)[0]!);
    const info = execFileSync('pdfinfo', [f]).toString();
    const [, w, h] = /Page size:\s+([\d.]+) x ([\d.]+)/.exec(info)!.map(Number) as number[];
    console.log(info.match(/Pages:.*|Page size:.*/g));
    expect(Number(/Pages:\s+(\d+)/.exec(info)![1])).toBe(1);
    expect(Math.round((w! / 72) * 25.4)).toBe(80);
    expect((h! / 72) * 25.4).toBeLessThan(300);
    fs.copyFileSync(f, 'test-results/pos-receipt-isolated.pdf');
    const text = execFileSync('pdftotext', ['-layout', f, '-']).toString();
    expect(text).toContain('15,000');
    // البرنامج ضل شغّال عادي بعد الطباعة
    await expect(page.locator('.pos-item').first()).toBeVisible();
  } finally {
    await close();
  }
});
