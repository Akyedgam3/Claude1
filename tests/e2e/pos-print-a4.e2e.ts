import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// «من سجل الفواتير بيطبع نظامي، ومن نقطة البيع بيعطي أمر طباعة 27 صفحة»: على ورق A4/A5 شبكة المواد بنقطة البيع
// كانت مخفية بس حاجزة مكانها (visibility)، فمحل فيه مواد كتير بيطلع عشرات الصفحات الفاضية.
for (const paper of ['a4', 'a5', 'a6'] as const) {
  test(`POS receipt on ${paper} prints one page even with many items`, async () => {
    const { app, page, close } = await launch();
    try {
      await activate(page);
      await createCompany(page, { name: 'محل كبير', activity: 'تجارة عامة' });
      const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
      const items = Array.from({ length: 400 }, (_, i) => ({ id: 'i' + i, code: String(1000 + i), name: `مادة رقم ${i}`, kind: 'stock', unit: 'قطعة', price: 500000, priceCurrency: 'SYP' }));
      await call('saveItems', items);
      await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: items.map((x) => ({ itemId: x.id, qty: 10, unitCost: 1000 })) });
      await call('updateCompany', { print: { receiptPaper: paper } });
      await nav(page, 'نقطة البيع');
      const more = page.getByRole('button', { name: /عرض المزيد/ });
      for (let i = 0; i < 6 && (await more.count()); i++) await more.first().click();
      await page.locator('.pos-item').first().click();
      await page.getByRole('button', { name: 'دفع نقداً' }).click();
      await toast(page, 'تم البيع');
      const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pos-a4-')), 'pos.pdf');
      await app.evaluate(({ dialog }, f) => { (dialog as any).showSaveDialog = async () => ({ canceled: false, filePath: f }); }, out);
      await page.evaluate(async (p) => {
        document.body.dataset['paper'] = p;
        await (window as any).mizan.invoke('export:pdf', { paper: p, name: 'pos' });
        delete document.body.dataset['paper'];
      }, paper);
      const n = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [out]).toString())![1]);
      expect(n).toBe(1);
    } finally {
      await close();
    }
  });
}
