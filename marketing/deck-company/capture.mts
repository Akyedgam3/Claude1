// لقطات البرزنتيشن: شركة توزيع بالبيانات التجريبية (نسخة الويب، سيرفر www على 8790).
// npx tsx marketing/deck-company/capture.mts <outdir>
import { chromium, type Page } from '@playwright/test';
import fs from 'node:fs';
import { issueLicense } from '../../src/license/license';
const devKey = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const OUT = process.argv[2]!;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
async function setup(p: Page) {
  await p.addInitScript(() => { localStorage.setItem('mizan.tour.off', '1'); localStorage.setItem('wazn.web.mode', 'local'); });
  await p.goto('http://127.0.0.1:8790/index.html');
  await p.waitForFunction(() => !document.getElementById('wazn-intro'), null, { timeout: 20000 });
  await p.getByText('بصمة الجهاز', { exact: true }).waitFor({ timeout: 20000 });
  const machineId = (await p.locator('.big-code').first().innerText()).trim();
  await p.locator('textarea').first().fill(issueLicense({ customer: 'ت', machineId, plan: 'annual' }, devKey));
  await p.getByRole('button', { name: 'تفعيل', exact: true }).click();
  await p.getByRole('button', { name: 'شركة جديدة', exact: true }).click();
  await p.locator('.act-choose').click();
  await p.locator('.act-search input').fill('توزيع وتجارة جملة');
  await p.locator('.act-card').first().click();
  await p.locator('.act-modal-foot .primary').click();
  await p.locator('.field', { hasText: 'اسم الشركة' }).locator('input').fill('شركة النور للتوزيع');
  await p.getByRole('button', { name: 'التالي' }).click();
  await p.locator('.field', { hasText: 'اسمك' }).locator('input').fill('المدير');
  await p.locator('.field', { hasText: 'اسم الدخول' }).locator('input').fill('admin');
  await p.locator('.field', { hasText: 'كلمة السر (6' }).locator('input').fill('secret123');
  await p.locator('.field', { hasText: 'تأكيد كلمة السر' }).locator('input').fill('secret123');
  await p.locator('.demo-check input').check();
  await p.getByRole('button', { name: 'إنشاء الشركة' }).click();
  await p.getByRole('button', { name: 'حفظته، تابع' }).click();
  await p.addStyleTag({ content: '.toast,.start-banner{display:none!important} *{caret-color:transparent!important}' });
  await p.waitForTimeout(1200);
}
const shot = async (p: Page, n: string, wait = 1400) => { await p.waitForTimeout(wait); await p.mouse.move(0, 0); await p.screenshot({ path: `${OUT}/${n}.png` }); console.log('shot', n); };
const nav = async (p: Page, label: string) => {
  if (await p.locator('.mobile-bar .menu').isVisible().catch(() => false)) await p.locator('.mobile-bar .menu').click();
  await p.locator('.sidebar nav button', { hasText: label }).first().click();
};
const tryShot = async (p: Page, label: string, n: string, extra?: () => Promise<void>) => {
  try { await nav(p, label); if (extra) await extra(); await shot(p, n); } catch (e) { console.log('FAIL', n, String(e).slice(0, 120)); }
};
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await setup(p);
  await shot(p, 'd-dashboard');
  await tryShot(p, 'لوحة الإدارة', 'd-management', async () => { const m = p.getByRole('button', { name: 'الشهر', exact: true }); if (await m.count()) await m.first().click(); });
  await tryShot(p, 'فاتورة مبيع', 'd-sale', async () => {
    await p.waitForTimeout(800);
    const party = p.locator('.party-picker input, input[placeholder*="الزبون"], input[placeholder*="العميل"]').first();
    if (await party.count()) { await party.click(); await p.waitForTimeout(400); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); }
    const add = p.locator('tr.line-new input').first();
    for (let i = 0; i < 4; i++) { await add.click(); await p.waitForTimeout(300); for (let k = 0; k <= i; k++) await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(400); }
  });
  await tryShot(p, 'الأصناف', 'd-items');
  await tryShot(p, 'الجرد وعمليات المخزون', 'd-stock');
  await tryShot(p, 'الديون', 'd-debts');
  await tryShot(p, 'كشف الحساب', 'd-statement', async () => {
    await p.waitForTimeout(600);
    const inp = p.locator('main input').first(); await inp.click(); await p.waitForTimeout(400); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
  });
  await tryShot(p, 'التقارير', 'd-reports');
  await tryShot(p, 'الصندوق', 'd-cash');
  await tryShot(p, 'العملاء والموردون', 'd-parties');
  await ctx.close();
}
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  await setup(p);
  await shot(p, 'm-home');
  try { await p.locator('.bottom-nav button', { hasText: 'البيع' }).click(); for (const i of [0, 2, 3]) await p.locator('.pos-item').nth(i).click(); await shot(p, 'm-pos'); } catch (e) { console.log('FAIL m-pos'); }
  try { await p.locator('.bottom-nav button', { hasText: 'الديون' }).click(); await shot(p, 'm-debts'); } catch { console.log('FAIL m-debts'); }
  try { await p.locator('.bottom-nav button', { hasText: 'الفواتير' }).click(); await shot(p, 'm-invoices'); } catch { console.log('FAIL m-inv'); }
  await ctx.close();
}
await b.close();
console.log('ok');
