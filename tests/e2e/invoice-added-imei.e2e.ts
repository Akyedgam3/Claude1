import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick } from './helpers';

// طلب زبون: «خلي ضفت مادة يوديني لعندها» + «نزّل الإيميات بمسار الإيميات متل الباركود» (فاتورة شراء)
test('added item is scrolled to and flashes; scanned IMEI lands on the serial line', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'موبايلات', activity: 'موبايلات' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('saveItem', { id: 'ph', code: '7001', name: 'هاتف A15', kind: 'stock', unit: 'قطعة', price: 0, priceCurrency: 'SYP', trackSerial: true });
    for (let i = 0; i < 20; i++) await call('saveItem', { id: `x${i}`, code: `80${i}`, name: `كفر رقم ${i}`, kind: 'stock', unit: 'قطعة', price: 0, priceCurrency: 'SYP' });
    await page.setViewportSize({ width: 1280, height: 640 });

    await nav(page, 'فاتورة شراء');
    await pick(page, page.locator('tr.line-new .with-button input').first(), 'هاتف A15');
    for (let i = 0; i < 14; i++) await pick(page, page.locator('tr.line-new .with-button input').first(), `كفر رقم ${i}`);
    // نفس المادة مرة تانية = زادت كميتها بسطرها فوق: الشاشة بتروح لعندها وبتضوي
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await pick(page, page.locator('tr.line-new .with-button input').first(), 'كفر رقم 0');
    const row0 = page.locator('table.lines tbody tr[data-item="x0"]');
    await expect(row0).toHaveClass(/line-added/);
    await expect(row0).toBeInViewport();
    await expect(row0.locator('.qty-cell input')).toHaveValue('2');

    // IMEI بخانة المسح (متل الباركود): بيروح لسطر الهاتف والكمية بتلحقو
    const scanBox = page.locator('.scan-input').first();
    for (const code of ['356938035643809', 'IMEI: 356938035643817']) {
      await scanBox.fill(code);
      await scanBox.press('Enter');
    }
    const phone = page.locator('table.lines tbody tr[data-item="ph"]');
    await expect(phone.locator('textarea[data-serials]')).toHaveValue('356938035643809\n356938035643817');
    await expect(phone.locator('.qty-cell input')).toHaveValue('2');
    await expect(phone).toHaveClass(/line-added/);
    await expect(phone).toBeInViewport();
    await page.screenshot({ path: 'test-results/invoice-added-imei.png' });
  } finally {
    await close();
  }
});
