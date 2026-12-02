import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// «من سجل الفواتير ما في مشكلة، بس من نقطة البيع الطابعة بتنهبل»: باقي الشاشة كان حاجز مكانه فيطلع ورق فاضي بعد الإيصال
test('the thermal receipt from the POS prints on one piece of paper, like from the invoice log', async () => {
  const { app, page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل الإيصال', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'x', code: 'X1', name: 'شوكولا', kind: 'stock', unit: 'قطعة', price: 500000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'x', qty: 10, unitCost: 1000 }] });
    await nav(page, 'نقطة البيع');
    await page.locator('.pos-item', { hasText: 'شوكولا' }).first().click();
    await page.getByRole('button', { name: 'دفع نقداً' }).click();
    await toast(page, 'تم البيع');
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pos-print-')), 'pos.pdf');
    await app.evaluate(({ dialog }, f) => { (dialog as any).showSaveDialog = async () => ({ canceled: false, filePath: f }); }, out);
    await page.evaluate(async () => {
      const st = document.createElement('style'); st.textContent = '@page { size: 80mm auto; margin: 2mm 0; }'; document.head.appendChild(st);
      document.body.dataset['paper'] = '80mm';
      await (window as any).mizan.invoke('export:pdf', { paper: '80mm', name: 'pos' });
      st.remove(); delete document.body.dataset['paper'];
    });
    // نفس الفاتورة من السجل
    await nav(page, 'سجل الفواتير');
    await page.locator('table.table tbody tr').first().click();
    const out2 = out.replace('pos.pdf', 'log.pdf');
    await app.evaluate(({ dialog }, f) => { (dialog as any).showSaveDialog = async () => ({ canceled: false, filePath: f }); }, out2);
    await page.evaluate(async () => {
      const st = document.createElement('style'); st.textContent = '@page { size: 80mm auto; margin: 2mm 0; }'; document.head.appendChild(st);
      document.body.dataset['paper'] = '80mm';
      await (window as any).mizan.invoke('export:pdf', { paper: '80mm', name: 'log' });
      st.remove(); delete document.body.dataset['paper'];
    });
    const pages = (f: string) => Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [f]).toString())![1]);
    expect(pages(out2)).toBe(1);
    expect(pages(out)).toBe(1);
  } finally {
    await close();
  }
});
