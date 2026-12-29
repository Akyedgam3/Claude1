// نسخة التدريب (دورات وزن) على الويب: رابط موقّع ?train#t=… ← شركة، الشريطة، الممنوعات، وبعد ما تخلص المدة بتنمسح.
// التشغيل: MIZAN_TEST_BUILD=1 WAZN_WEB=1 npx vite build -c vite.mobile.config.ts && سيرفر لـ web-dist على 8791
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { signText } from '../../src/license/format';
const devKey = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const S = process.argv[2] ?? '/tmp';
const fails: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) fails.push(what); console.log(ok ? '✓' : '✗', what); };
const tok = (exp: number, id = 'a1b2c3d4e5f6') => signText({ t: 'train', id, name: 'ليلى حسن', c: ['l1'], exp: new Date(exp).toISOString() }, devKey);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
const errs: string[] = [];
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await p.addInitScript(() => localStorage.setItem('mizan.tour.off', '1'));
try {
  // بدون رابط: صفحة «افتح من صفحة الدورات»
  await p.goto('http://127.0.0.1:8791/index.html?train');
  check(await p.getByText('صفحة الدورات').first().isVisible({ timeout: 15000 }), 'no token: points to the courses page');
  // توكن مزوّر
  await p.goto(`http://127.0.0.1:8791/index.html?train#t=${tok(Date.now() + 86400000).replace(/.$/, 'A')}x`);
  await p.waitForTimeout(1500);
check(await p.getByText('صفحة الدورات').first().waitFor({ timeout: 15000 }).then(() => true, () => false), 'forged token refused');
  await p.goto(`http://127.0.0.1:8791/index.html?train#t=${tok(Date.now() + 15 * 86400000)}`);
  await p.locator('[data-training]').waitFor({ timeout: 20000 });
  check((await p.locator('[data-training]').innerText()).includes('ليلى حسن') && (await p.locator('[data-training]').innerText()).includes('15'), 'ribbon with name and days');
  check(!p.url().includes('#t='), 'token removed from the address bar');
  await p.getByText('شركة جديدة').first().click();
  await p.locator('.act-choose').click();
  await p.locator('.act-search input').fill('سوبرماركت');
  await p.locator('.act-card').first().click();
  await p.locator('.act-modal-foot .primary').click();
  await p.locator('.field', { hasText: 'اسم الشركة' }).locator('input').fill('محل التدريب');
  await p.getByRole('button', { name: 'التالي' }).click();
  await p.locator('.field', { hasText: 'اسمك' }).locator('input').fill('ليلى');
  await p.locator('.field', { hasText: 'كلمة السر (6' }).locator('input').fill('secret123');
  await p.locator('.field', { hasText: 'تأكيد كلمة السر' }).locator('input').fill('secret123');
  await p.getByRole('button', { name: 'إنشاء الشركة' }).click();
  await p.getByRole('button', { name: 'حفظته، تابع' }).click();
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${S}/train-home.png` });
  const blocked = await p.evaluate(async () => { try { await (window as any).mizan.invoke('company:backup', {}); return 'no'; } catch (e) { return String((e as Error).message); } });
  check(blocked.includes('نسخة التدريب'), 'backup blocked');
  const many = await p.evaluate(async () => {
    for (let i = 0; i < 101; i++) {
      try { await (window as any).mizan.invoke('company:call', 'saveItem', [{ id: 'x' + i, code: 'X' + i, name: 'مادة ' + i, kind: 'stock', unit: 'قطعة', price: 100, priceCurrency: 'SYP' }]); } catch (e) { return `${i}: ${(e as Error).message}`; }
    }
    return 'all';
  });
  check(/^\d+: .*100 مادة/.test(many), `item limit (${many})`);
  // التدريب الحقيقي: البيانات بقاعدة لحالها
  const dbs = await p.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  check(dbs.includes('wazn-vfs-train-a1b2c3d4e5f6') && !dbs.includes('wazn-vfs'), `separate database (${dbs.join(',')})`);
  // إعادة فتح بدون توكن: بيكمّل بنفس الشركة
  await p.goto('http://127.0.0.1:8791/index.html?train');
  await p.locator('[data-training]').waitFor({ timeout: 20000 });
  check(await p.getByText('محل التدريب').first().isVisible({ timeout: 15000 }), 'reopen continues the same company');
  // خلصت المدة: توكن منتهي ← بتنمسح البيانات
  await p.goto(`http://127.0.0.1:8791/index.html?train#t=${tok(Date.now() - 1000)}`);
  await p.waitForTimeout(1500);
check(await p.getByText('خلصت فترة التدريب').waitFor({ timeout: 15000 }).then(() => true, () => false), 'expired: message');
  await p.waitForTimeout(500);
  const after = await p.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  check(!after.includes('wazn-vfs-train-a1b2c3d4e5f6'), 'expired: training data wiped');
  // النسخة العادية بنفس المتصفح ما تأثرت (ما في ريبون)
  await p.goto('http://127.0.0.1:8791/index.html');
  await p.waitForTimeout(3000);
  check((await p.locator('[data-training]').count()) === 0, 'normal web app has no training ribbon');
} catch (e) {
  fails.push(String(e));
  console.log('✗', e);
  await p.screenshot({ path: `${S}/train-fail.png` });
}
check(!errs.length, `no page errors ${errs.join(' | ')}`);
await b.close();
console.log(fails.length ? `\n${fails.length} فشل` : '\nكلو تمام');
process.exit(fails.length ? 1 : 0);
