// لقطات البوسترات من نسخة الجوال (www على 8790، بناء MIZAN_TEST_BUILD=1):
// npx tsx marketing/poster-features/capture.mts <نشاط> <WxH> <شاشة1,شاشة2> <بادئة>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { issueLicense } from '../../src/license/license';

const devKey = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const [act, size, screens, prefix] = process.argv.slice(2) as [string, string, string, string];
const [W, H] = size.split('x').map(Number) as [number, number];
const mobile = W < 700;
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
await p.locator('.act-search input').fill(act);
await p.waitForTimeout(400);
console.log('acts:', (await p.locator('.act-card').allInnerTexts()).slice(0, 4).join(' / ').replace(/\s+/g, ' '));
await p.waitForTimeout(2500);
const card = (await p.locator('.act-card', { hasText: act }).count()) ? p.locator('.act-card', { hasText: act }).first() : p.locator('.act-card').first();
await card.click();
await p.waitForTimeout(300);
if ((await p.locator('.act-modal-foot .primary').innerText()).includes('تجارة عامة')) await card.click({ force: true });
await p.waitForTimeout(300);
await p.screenshot({ path: prefix + '-actpick.png' });
await p.locator('.act-modal-foot .primary').click();
await p.locator('.field', { hasText: 'اسم الشركة' }).locator('input').fill(act.includes('ادوي') || act.includes('أدوي') ? 'مستودع الشفاء' : 'موبايلات النجمة');
await p.getByRole('button', { name: 'التالي' }).click();
await p.locator('.field', { hasText: 'اسمك' }).locator('input').fill('المالك');
await p.locator('.field', { hasText: 'كلمة السر (6' }).locator('input').fill('secret123');
await p.locator('.field', { hasText: 'تأكيد كلمة السر' }).locator('input').fill('secret123');
await p.locator('.demo-check input').check();
await p.getByRole('button', { name: 'إنشاء الشركة' }).click();
await p.getByRole('button', { name: 'حفظته، تابع' }).click();
await p.locator('.sidebar').waitFor({ state: 'attached' });
await p.waitForTimeout(1200);
const openNav = async () => {
  if (!(await p.locator('.bottom-nav').isVisible()) && !(await p.locator('.mobile-bar .menu').isVisible())) return;
  if (await p.locator('.shell.nav-open').count()) return;
  if (await p.locator('.bottom-nav').isVisible()) await p.locator('.bottom-nav button').last().click();
  else await p.locator('.mobile-bar .menu').click();
  await p.waitForTimeout(400);
};
await openNav();
console.log((await p.locator('.sidebar nav button').allInnerTexts()).join(' | '));
for (const name of screens.split(',')) {
  await openNav();
  await p.locator('.sidebar nav button', { hasText: name }).first().click();
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${prefix}-${name}.png` });
  console.log('shot', name);
}
await b.close();
