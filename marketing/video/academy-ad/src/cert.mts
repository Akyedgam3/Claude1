// الشهادة بدقة عالية (بعد cap.mts وعلى نفس اللوحة)
import { chromium } from 'playwright';
const OUT = process.argv[2]!;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 1300, height: 1000 }, deviceScaleFactor: 3 });
const ap = await ctx.newPage(); ap.on('dialog', (d) => d.accept());
await ap.goto('http://127.0.0.1:8789');
await ap.locator('input[name=username]').fill('owner'); await ap.locator('input[name=password]').fill('StrongPass123');
await ap.locator('button.primary').first().click(); await ap.getByText('لوحة المدير').waitFor();
await ap.getByRole('button', { name: /الدورات/ }).click(); await ap.locator('[data-cert]').first().waitFor();
const [w] = await Promise.all([ap.waitForEvent('popup'), ap.locator('[data-cert]').first().click()]);
await w.waitForLoadState(); await w.evaluate(() => (window.print = () => {})); await w.locator('.name').waitFor(); await w.waitForTimeout(1000);
await w.locator('.sheet').screenshot({ path: `${OUT}/cert.png` });
await b.close(); console.log('ok');
