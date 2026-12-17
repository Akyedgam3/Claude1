// لقطة نقطة البيع لبوستر جهاز الكاشير (www على 8790، بناء MIZAN_TEST_BUILD=1):
// npx tsx marketing/pos-device/capture-pos.mts <WxH> <مجلد>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { issueLicense } from '../../src/license/license';

const devKey = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const [size, out] = process.argv.slice(2) as [string, string];
const [W, H] = size.split('x').map(Number) as [number, number];
const mobile = W < 700;
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
const p = await ctx.newPage();
await p.addInitScript(() => localStorage.setItem('mizan.tour.off', '1'));
await p.addInitScript('window.__name = (f) => f');
await p.goto('http://127.0.0.1:8790/index.html');
await p.getByText('بصمة الجهاز', { exact: true }).waitFor({ timeout: 20000 });
const machineId = (await p.locator('.big-code').first().innerText()).trim();
await p.locator('textarea').first().fill(issueLicense({ customer: 'تجربة', machineId, plan: 'annual' }, devKey));
await p.getByRole('button', { name: 'تفعيل', exact: true }).click();
await p.locator('.wizard').waitFor();
await p.locator('.act-choose').click();
await p.locator('.act-search input').fill('مواد غذائية');
await p.waitForTimeout(2500);
await p.locator('.act-card').first().click();
await p.waitForTimeout(300);
await p.locator('.act-modal-foot .primary').click();
await p.locator('.field', { hasText: 'اسم الشركة' }).locator('input').fill('مؤسسة النور التجارية');
await p.getByRole('button', { name: 'التالي' }).click();
await p.locator('.field', { hasText: 'اسمك' }).locator('input').fill('المالك');
await p.locator('.field', { hasText: 'كلمة السر (6' }).locator('input').fill('secret123');
await p.locator('.field', { hasText: 'تأكيد كلمة السر' }).locator('input').fill('secret123');
await p.locator('.demo-check input').check();
await p.getByRole('button', { name: 'إنشاء الشركة' }).click();
await p.getByRole('button', { name: 'حفظته، تابع' }).click();
await p.locator('.sidebar').waitFor({ state: 'attached' });
await p.waitForTimeout(1200);
const go = async (name: string) => {
  if (mobile && !(await p.locator('.shell.nav-open').count())) {
    await p.locator('.bottom-nav button').last().click();
    await p.waitForTimeout(400);
  }
  await p.locator('.sidebar nav button', { hasText: name }).first().click();
  await p.waitForTimeout(1200);
};
await go('نقطة البيع');
await p.waitForTimeout(1500);
const tiles = p.locator('.pos-item, .pos-grid button, .pos-tile');
console.log('tiles', await tiles.count());
for (const i of [0, 2, 2, 5, 7, 9]) await tiles.nth(i).click().catch(() => undefined);
await p.mouse.move(5, 5);
await p.waitForTimeout(1200);
await p.screenshot({ path: `${out}/pos.png` });
console.log('shot pos');
await b.close();
