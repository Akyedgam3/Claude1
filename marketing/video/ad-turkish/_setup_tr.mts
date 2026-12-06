// تجهيز شركة تجريبية بالواجهة التركية والليرة التركية (www على 8790) — للإعلان التركي
import { chromium, type Page, type Browser } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { issueLicense } from '/workspace/Claude1/src/license/license';
const devKey = fs.readFileSync('/workspace/Claude1/dev-keys/license-private.dev.pem', 'utf8');
const DIR = '/workspace/Claude1/src/renderer/src/i18n/tr';
const DICT: Record<string, string> = Object.assign({}, ...fs.readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== 'skip.json').map((f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))));
/** النص العربي ← نفس النص بالواجهة التركية (للاختيار بالنص) */
export const T = (s: string) => DICT[s] ?? s;
export async function open(): Promise<{ b: Browser; p: Page }> {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'tr-TR' });
  const p = await ctx.newPage();
  await p.addInitScript(() => { localStorage.setItem('mizan.tour.off', '1'); localStorage.setItem('wazn.lang', 'tr'); });
  await p.goto('http://127.0.0.1:8790/index.html');
  await p.locator('.big-code').first().waitFor({ timeout: 30000 });
  const machineId = (await p.locator('.big-code').first().innerText()).trim();
  await p.locator('textarea').first().fill(issueLicense({ customer: 't', machineId, plan: 'annual' }, devKey));
  await p.getByRole('button', { name: T('تفعيل'), exact: true }).click();
  await p.getByText(T('شركة جديدة')).first().click();
  await p.locator('.act-choose').click();
  await p.locator('.act-search input').fill('market');
  await p.locator('.act-card').first().click();
  await p.locator('.act-modal-foot .primary').click();
  await p.locator('.field', { hasText: T('اسم الشركة / المحل') }).locator('input').fill('Bereket Market');
  await p.locator('.field', { hasText: T('العملة الأساسية للحسابات') }).locator('select').selectOption('TRY');
  await p.getByRole('button', { name: T('التالي') }).click();
  await p.locator('.field', { hasText: T('اسمك') }).locator('input').fill('Ahmet');
  await p.locator('.field input[type=password]').nth(0).fill('secret123');
  await p.locator('.field input[type=password]').nth(1).fill('secret123');
  await p.locator('.demo-check input').check();
  await p.locator('.wizard button.primary, form button.primary').last().click();
  await p.getByRole('button', { name: T('حفظته، تابع') }).click({ timeout: 60000 });
  await p.addStyleTag({ content: '.toast{display:none!important} *{caret-color:transparent!important} *{animation-duration:0s!important;transition-duration:0s!important}' });
  await p.waitForTimeout(900);
  return { b, p };
}
export const top = (p: Page) => p.evaluate(() => document.querySelector('.content')?.scrollTo(0, 0));
export const menu = async (p: Page, name: string) => { await p.locator('.mobile-bar .menu').click(); await p.waitForTimeout(400); await p.locator('.sidebar nav button', { hasText: T(name) }).first().click(); await p.waitForTimeout(700); await top(p); };
