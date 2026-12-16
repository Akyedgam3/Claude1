// سطور الفاتورة «جدول» عالجوال (www على 8790، بناء MIZAN_TEST_BUILD=1):
// npx tsx tests/mobile/lines-table.mts <مجلد اللقطات>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { issueLicense } from '../../src/license/license';

const out = process.argv[2] ?? '.';
const devKey = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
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
await p.waitForTimeout(2500);
await p.locator('.act-card').first().click({ force: true });
await p.waitForTimeout(300);
await p.locator('.act-modal-foot .primary').click();
await p.locator('.field', { hasText: 'اسم الشركة' }).locator('input').fill('محل تجربة');
await p.getByRole('button', { name: 'التالي' }).click();
await p.locator('.field', { hasText: 'اسمك' }).locator('input').fill('المالك');
await p.locator('.field', { hasText: 'كلمة السر (6' }).locator('input').fill('secret123');
await p.locator('.field', { hasText: 'تأكيد كلمة السر' }).locator('input').fill('secret123');
await p.locator('.demo-check input').check();
await p.getByRole('button', { name: 'إنشاء الشركة' }).click();
await p.getByRole('button', { name: 'حفظته، تابع' }).click();
await p.locator('.sidebar').waitFor({ state: 'attached' });
await p.waitForTimeout(1200);
await p.locator('.bottom-nav button').last().click();
await p.waitForTimeout(400);
await p.locator('.sidebar nav button', { hasText: 'فاتورة مبيع' }).first().click();
await p.locator('table.lines').waitFor();
// 3 مواد
for (let i = 0; i < 3; i++) {
  const inp = p.locator('table.lines tbody tr').last().locator('.picker input').first();
  await inp.click();
  await p.waitForTimeout(300);
  await p.keyboard.press('ArrowDown');
  for (let k = 0; k < i; k++) await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(400);
}
const lines = p.locator('table.lines');
await lines.scrollIntoViewIfNeeded();
await p.screenshot({ path: `${out}/lines-cards.png` });
const cardH = (await lines.boundingBox())!.height;
await p.locator('.lines-mode button', { hasText: 'جدول' }).click();
await p.waitForTimeout(300);
await lines.scrollIntoViewIfNeeded();
await p.screenshot({ path: `${out}/lines-table.png` });
const tableH = (await lines.boundingBox())!.height;
const docW = await p.evaluate(() => document.documentElement.scrollWidth);
const rows = await p.locator('table.lines tbody tr').count();
console.log({ rows, cardH, tableH, docW });
if (process.env.DEBUG) console.log(await p.evaluate(() => [...document.querySelectorAll('table.lines thead th')].map((th) => { const c = getComputedStyle(th); return Math.round(th.getBoundingClientRect().width) + ' min=' + c.minWidth + ' w=' + c.width; }).join(' | ') + ' tbl=' + document.querySelector('table.lines')!.getBoundingClientRect().width + ' ' + getComputedStyle(document.querySelector('table.lines')!).width));
let fail = false;
if (!(tableH < cardH * 0.7)) (console.log('الجدول مش أضغط من البطاقات'), (fail = true));
if (docW > 392) (console.log('الصفحة صارت أعرض من الشاشة'), (fail = true));
// بيضل بعد إعادة التحميل
await p.reload();
await p.locator('body.m-lines-table').waitFor({ state: 'attached', timeout: 20000 }).catch(() => ((fail = true), console.log('الإعداد ما انحفظ')));
await b.close();
process.exit(fail ? 1 : 0);
