// المطالبة التلقائية المجدولة عبر WhatsApp Cloud API (ميتا وهمية بـ route). www على 8790، بناء MIZAN_TEST_BUILD=1:
// npx tsx tests/mobile/collect-auto.mts <مجلد اللقطات>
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
const sent: unknown[] = [];
await p.route('https://graph.facebook.com/**', async (r) => {
  if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } });
  sent.push({ url: r.request().url(), auth: r.request().headers()['authorization'], body: JSON.parse(r.request().postData() ?? '{}') });
  return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ messages: [{ id: 'wamid.' + sent.length }] }) });
});
// زبون متأخر
await p.locator('.sidebar nav button', { hasText: 'الديون' }).first().click();
await p.waitForTimeout(800);
await p.getByText('ميني ماركت الريان').first().click();
await p.locator('.debt-mini input[type=date]').fill('2026-01-01');
await p.waitForTimeout(600);
await p.keyboard.press('Escape');
await p.waitForTimeout(400);
// الإعدادات
await p.locator('.bottom-nav button').last().click();
await p.waitForTimeout(400);
await p.locator('.sidebar nav button', { hasText: 'الإعدادات' }).first().click();
await p.getByRole('button', { name: 'الطباعة والفواتير' }).first().click();
const card = p.locator('.collect-auto');
await card.scrollIntoViewIfNeeded();
await card.locator('input[type=checkbox]').first().check();
const now = new Date();
await card.locator('.day-pick button').nth(now.getDay()).evaluate((b) => b.classList.contains('active') || (b as HTMLButtonElement).click());
const t = new Date(now.getTime() - 60_000);
await card.locator('input[type=time]').fill(`${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`);
await card.getByRole('button', { name: 'حفظ الموعد' }).click();
await p.waitForTimeout(500);
const inputs = card.locator('.form-grid').last().locator('input');
await inputs.nth(0).fill('1234567890');
await inputs.nth(1).fill('EAAG' + 'x'.repeat(40));
await card.getByRole('button', { name: 'حفظ الربط' }).click();
await p.waitForTimeout(600);
await card.screenshot({ path: `${out}/collect-auto.png` });
// الجدولة بتشيك كل دقيقة
for (let i = 0; i < 80 && !sent.length; i++) await p.waitForTimeout(1000);
await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/collect-auto-after.png` });
console.log(JSON.stringify(sent, null, 1).slice(0, 900));
await b.close();
if (!sent.length) throw new Error('ما انبعتت المطالبة بالموعد');
