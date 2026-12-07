// طباعة إيصال نقطة البيع عالجوال (أندرويد بيطبع الـWebView كلها على ورق الطابعة): لازم يطلع الإيصال بس، ورقة وحدة
// npx tsx tests/mobile/pos-print.mts <مجلد> (www على 8790)
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { issueLicense } from '../../src/license/license';
const OUT = process.argv[2] ?? '/tmp';
const devKey = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const b = await chromium.launch({ executablePath: process.env['PW_EXE'] ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
await p.addInitScript(() => localStorage.setItem('mizan.tour.off', '1'));
await p.goto('http://127.0.0.1:8790/index.html');
await p.getByText('بصمة الجهاز', { exact: true }).waitFor({ timeout: 20000 });
const machineId = (await p.locator('.big-code').first().innerText()).trim();
await p.locator('textarea').first().fill(issueLicense({ customer: 'تجربة', machineId, plan: 'annual' }, devKey));
await p.getByRole('button', { name: 'تفعيل', exact: true }).click();
await p.getByText('شركة جديدة').first().click();
await p.locator('.act-choose').click();
await p.locator('.act-search input').fill('سوبرماركت');
await p.locator('.act-card').first().click();
await p.locator('.act-modal-foot .primary').click();
await p.locator('.field', { hasText: 'اسم الشركة' }).locator('input').fill('ماركت');
await p.getByRole('button', { name: 'التالي' }).click();
await p.locator('.field', { hasText: 'اسمك' }).locator('input').fill('المالك');
await p.locator('.field', { hasText: 'كلمة السر (6' }).locator('input').fill('secret123');
await p.locator('.field', { hasText: 'تأكيد كلمة السر' }).locator('input').fill('secret123');
await p.getByRole('button', { name: 'إنشاء الشركة' }).click();
await p.getByRole('button', { name: 'حفظته، تابع' }).click();
await p.waitForTimeout(800);
const call = (method: string, ...args: unknown[]) => p.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
for (let i = 1; i <= 2; i++) await call('saveItem', { id: `x${i}`, code: `X${i}`, name: `مادة ${i}`, kind: 'stock', unit: 'قطعة', price: 500000, priceCurrency: 'SYP' });
await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [1, 2].map((i) => ({ itemId: `x${i}`, qty: 10, unitCost: 1000 })) });
await p.locator('.mobile-bar .menu').click();
await p.locator('.sidebar nav button', { hasText: 'نقطة البيع' }).first().click();
await p.waitForTimeout(800);
await p.screenshot({ path: OUT + '/pos-m0.png' });
await p.locator('.pos-item').first().click();
await p.locator('.pos-item').nth(1).click();
// السلة بتبويب لحالها عالجوال
const cartTab = p.locator('.m-cart-tabs button, .mobile-cart-tabs button', { hasText: /السلة/ }).first();
if (await cartTab.count()) await cartTab.click();
await p.getByRole('button', { name: 'دفع نقداً' }).click();
await p.waitForTimeout(1200);
// متل ما بتعمل الواجهة قبل ما تنادي الطباعة
await p.evaluate(() => { const st = document.createElement('style'); st.textContent = '@page { size: 80mm auto; margin: 2mm 0; }'; document.head.appendChild(st); document.body.dataset['paper'] = '80mm'; });
await p.emulateMedia({ media: 'print' });
const h = await p.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight));
console.log('print height px', h);
await p.screenshot({ path: `${OUT}/pos-print-media.png`, fullPage: true });
let bad = false;
for (const [w, hh] of [['80mm', '297mm'], ['80mm', '120mm'], ['210mm', '297mm']] as const) {
  const f = `${OUT}/pos-${w}-${hh}.pdf`;
  await p.pdf({ path: f, width: w, height: hh, printBackground: true, preferCSSPageSize: false });
  const n = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [f]).toString())![1]);
  console.log(w, hh, 'pages', n);
  if (n > (hh === '120mm' ? 2 : 1)) bad = true;
}
await b.close();
console.log(bad ? 'FAIL' : 'OK');
process.exit(bad ? 1 : 0);
