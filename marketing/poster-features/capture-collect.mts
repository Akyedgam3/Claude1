// لقطات بوسترات المطالبة التلقائية ومجموعة الواتساب (www على 8790، بناء MIZAN_TEST_BUILD=1):
// npx tsx marketing/poster-features/capture-collect.mts <WxH> <مجلد>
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
const shot = async (name: string) => {
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${out}/${name}.png` });
  console.log('shot', name);
};

// كذا زبون عليهن دين ومتأخرين (عبر نفس واجهة البرنامج)
const names: string[] = await p.evaluate(async () => {
  const m = (window as unknown as { mizan: { invoke: (...a: unknown[]) => Promise<{ value: unknown }> } }).mizan;
  const { state } = (await m.invoke('company:state')) as unknown as { state: { parties: Record<string, { id: string; name: string; kind: string; phone?: string }>; baseCurrency: string } };
  const all = Object.values(state.parties).filter((x) => x.kind !== 'supplier');
  const used: string[] = [];
  const rian = all.find((x) => x.name === 'ميني ماركت الريان')!;
  await m.invoke('company:call', 'saveParty', [{ ...rian, debtDue: '2026-11-20' }]);
  used.push(rian.name);
  const extra: [string, string, number, string][] = [
    ['سوبرماركت الأمانة', '0933 214 870', 1250000, '2026-12-01'],
    ['بقالية أبو أحمد', '0955 380 116', 640000, '2026-12-05'],
    ['محلات الشام للمواد الغذائية', '0944 702 559', 2175000, '2026-12-10'],
    ['ماركت الياسمين', '0988 116 403', 380000, ''],
  ];
  for (const [name, phone, amt, due] of extra) {
    const id = crypto.randomUUID();
    await m.invoke('company:call', 'saveParty', [{ id, kind: 'customer', name, phone, ...(due ? { debtDue: due } : {}) }]);
    await m.invoke('company:call', 'postDebt', [{ direction: 'owed', partyId: id, date: '2026-11-15', amount: amt, reason: 'goods', memo: 'بضاعة' }]);
    used.push(name);
  }
  return used;
});
console.log('debtors', names.join(' / '));
await go('الديون');
await p.waitForTimeout(800);
await p.getByText(names[0]!, { exact: true }).first().click();
await p.waitForTimeout(700);
await shot('debt-detail');
await p.keyboard.press('Escape');
await p.waitForTimeout(400);

// المطالبة الجماعية
await p.getByRole('button', { name: 'المطالبة الجماعية' }).click();
await p.waitForTimeout(700);
await shot('collect');
await p.keyboard.press('Escape');
await p.waitForTimeout(400);

// مجموعة واتساب للزبون
await go('العملاء');
await p.locator('input[placeholder="ابحث بالاسم أو الهاتف..."]').first().fill('الريان');
await p.waitForTimeout(600);
await p.locator('table tbody tr', { hasText: names[0]! }).first().click();
await p.waitForTimeout(600);
await p.getByRole('button', { name: 'تعديل', exact: true }).first().click();
await p.waitForTimeout(500);
const grp = p.locator('.field', { hasText: 'رابط مجموعة واتساب' }).locator('input');
await grp.fill('https://chat.whatsapp.com/HkR7Lp2QaZx9WmT4bVcE1s');
await grp.scrollIntoViewIfNeeded();
await shot('group-form');
await p.getByRole('button', { name: 'حفظ', exact: true }).click();
await p.waitForTimeout(4500);
await shot('group-panel');
await p.keyboard.press('Escape');

// المطالبة التلقائية بالإعدادات
await go('الإعدادات');
await p.getByRole('button', { name: 'الطباعة والفواتير' }).first().click();
const card = p.locator('.collect-auto');
await card.scrollIntoViewIfNeeded();
await card.locator('input[type=checkbox]').first().check();
for (const d of [1, 4]) await card.locator('.day-pick button').nth(d).evaluate((el) => el.classList.contains('active') || (el as HTMLButtonElement).click());
await card.locator('input[type=time]').fill('10:00');
await card.getByRole('button', { name: 'حفظ الموعد' }).click();
await p.waitForTimeout(500);
const inputs = card.locator('.form-grid').last().locator('input');
await inputs.nth(0).fill('1234567890');
await inputs.nth(1).fill('EAAG' + 'x'.repeat(40));
await card.getByRole('button', { name: 'حفظ الربط' }).click();
await p.waitForTimeout(600);
await card.evaluate((el) => el.scrollIntoView({ block: 'start' }));
await p.evaluate(() => (document.querySelector('.content') ?? document.scrollingElement)?.scrollBy(0, -20));
await p.waitForTimeout(4500);
await shot('collect-auto');
await b.close();
