import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// «درج المحاسبة مو لازم يكون في زر داخل التطبيق عشان يفتح»: زر «فتح الدرج» بنقطة البيع،
// والدرج بيفتح لحالو مع البيعة النقدي: أمر ESC p لطابعة الإيصالات.
test('POS opens the cash drawer by button and on cash sales', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drawer-raw-'));
  const { app, page, close } = await launch();
  await app.evaluate((_e, d) => {
    let n = 0;
    (globalThis as any).__waznRaw = (printer: string, data: Uint8Array) => {
      const fs = ((process as any).getBuiltinModule?.('node:fs') ?? (process as any).mainModule.require('fs'));
      fs.writeFileSync(`${d}/${printer}-${n++}.bin`, Buffer.from(data));
    };
  }, dir);
  const kicks = () => fs.readdirSync(dir).filter((f) => fs.readFileSync(path.join(dir, f)).includes(Buffer.from([0x1b, 0x70, 0x00])));
  try {
    await activate(page);
    await createCompany(page, { name: 'محل الدرج', activity: 'سوبرماركت' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'tea', code: 'T1', name: 'شاي', kind: 'stock', unit: 'قطعة', price: 5000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'tea', qty: 10, unitCost: 3000 }] });
    await call('updateCompany', { print: { printers: { receipt: 'XP-80C' } } });
    await nav(page, 'نقطة البيع');
    await page.locator('[data-open-drawer]').click();
    await expect.poll(() => kicks().length).toBe(1);
    expect(kicks()[0]).toMatch(/^XP-80C-/);
    // الوضع الافتراضي: البيع ما بيفتح الدرج
    await page.locator('.pos-item', { hasText: 'شاي' }).first().click();
    await page.getByRole('button', { name: 'دفع نقداً' }).click();
    await toast(page, 'تم البيع');
    await page.waitForTimeout(500);
    expect(kicks().length).toBe(1);
    // «بيفتح لحالو مع كل بيعة نقدي»
    await call('updateCompany', { print: { printers: { receipt: 'XP-80C' }, drawer: 'cash' } });
    await page.locator('.pos-item', { hasText: 'شاي' }).first().click();
    await page.getByRole('button', { name: 'دفع نقداً' }).click();
    await toast(page, 'تم البيع');
    await expect.poll(() => kicks().length).toBe(2);
    // «ما عندي درج»: الزر بيختفي
    await call('updateCompany', { print: { printers: { receipt: 'XP-80C' }, drawer: 'off' } });
    await expect(page.locator('[data-open-drawer]')).toHaveCount(0);
  } finally {
    await close();
  }
});
