// سرعة نسخة الجوال: المعالج أبطأ 4 مرات (متل جوال أندرويد متوسط)، ومنقيس:
// فتح التطبيق لحد ما تجهز شاشة الدخول، الدخول، والتنقل بين الشاشات (لحد ما تخلص الحركة وتهدى الصفحة).
// التشغيل: MIZAN_TEST_BUILD=1 npx vite build -c vite.mobile.config.ts && (cd www && python3 -m http.server 8790) &
//          npx tsx tests/mobile/perf.mts [سوبرماركت] [4]
import { chromium, type Page } from '@playwright/test';
import fs from 'node:fs';
import { issueLicense } from '../../src/license/license';

const devKey = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const act = process.argv[2] ?? 'سوبرماركت';
const RATE = Number(process.argv[3] ?? 4);

const settle = (p: Page) =>
  p.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const t0 = performance.now();
        const tick = () => {
          const busy = document.getAnimations().some((a) => a.playState === 'running' && Number.isFinite(Number(a.effect?.getComputedTiming().endTime)));
          if (!busy || performance.now() - t0 > 5000) requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ...(process.env.RM ? { reducedMotion: 'reduce' as const } : {}) });
const p = await ctx.newPage();
await p.addInitScript(() => localStorage.setItem('mizan.tour.off', '1'));
await p.addInitScript('window.__name = (f) => f');
const cdp = await ctx.newCDPSession(p);
const slow = () => cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
const fast = () => cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
const out: [string, number][] = [];
const time = async (name: string, fn: () => Promise<unknown>) => {
  await slow();
  const t = Date.now();
  await fn();
  out.push([name, Date.now() - t]);
  await fast();
};

await time('cold start → lock screen', async () => {
  await p.goto('http://127.0.0.1:8790/index.html');
  await p.getByText('بصمة الجهاز', { exact: true }).waitFor({ timeout: 60000 });
  await settle(p);
});
const machineId = (await p.locator('.big-code').first().innerText()).trim();
await p.locator('textarea').first().fill(issueLicense({ customer: 'تجربة', machineId, plan: 'annual' }, devKey));
await p.getByRole('button', { name: 'تفعيل', exact: true }).click();
await p.locator('.wizard').waitFor();
await p.locator('.act-choose').click();
await p.locator('.act-search input').fill(act);
await p.locator('.act-card').first().click();
await p.locator('.act-modal-foot .primary').click();
await p.locator('.field', { hasText: 'اسم الشركة' }).locator('input').fill('محل السرعة');
await p.getByRole('button', { name: 'التالي' }).click();
await p.locator('.field', { hasText: 'اسمك' }).locator('input').fill('المالك');
await p.locator('.field', { hasText: 'كلمة السر (6' }).locator('input').fill('secret123');
await p.locator('.field', { hasText: 'تأكيد كلمة السر' }).locator('input').fill('secret123');
await p.locator('.demo-check input').check();
await p.getByRole('button', { name: 'إنشاء الشركة' }).click();
await p.getByRole('button', { name: 'حفظته، تابع' }).click();
await p.locator('.sidebar').waitFor({ state: 'attached' });
await p.waitForTimeout(1500);

await time('reload → login screen', async () => {
  await p.reload();
  await p.locator('.login-panel, .recent').first().waitFor({ timeout: 60000 });
  await settle(p);
});
// الدخول للشركة
if (await p.locator('.recent button').first().isVisible().catch(() => false)) await p.locator('.recent button').first().click();
await p.locator('.login-panel input[type=password]').waitFor();
await p.locator('.login-panel input[type=password]').fill('secret123');
await time('login → home', async () => {
  await p.locator('.login-panel input[type=password]').press('Enter');
  await p.locator('.content').waitFor();
  await settle(p);
});

const openNav = async () => {
  if (await p.locator('.shell.nav-open').count()) return;
  await p.locator('.bottom-nav button').last().click();
  await settle(p);
};
const names = ['نقطة البيع', 'فاتورة مبيع', 'المواد', 'الزبائن', 'الصندوق', 'التقارير', 'الإعدادات', 'الرئيسية'];
for (const n of names) {
  await openNav();
  const btn = p.locator('.sidebar nav button', { hasText: n }).first();
  if (!(await btn.isVisible().catch(() => false))) continue;
  await time(`open «${n}»`, async () => {
    await btn.click();
    await settle(p);
  });
}
if (process.env.SHOTS) {
  for (const [n, f] of [['الرئيسية', 'home'], ['نقطة البيع', 'pos'], ['المواد', 'items']] as const) {
    await openNav();
    await p.locator('.sidebar nav button', { hasText: n }).first().click();
    await settle(p);
    await p.screenshot({ path: `${process.env.SHOTS}/${f}.png` });
  }
}
await time('open menu drawer', openNav);
if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/menu.png` });
await p.keyboard.press('Escape');
await b.close();
const w = Math.max(...out.map(([n]) => n.length));
for (const [n, ms] of out) console.log(`${n.padEnd(w)}  ${String(ms).padStart(6)} ms`);
console.log(`TOTAL ${out.reduce((s, [, ms]) => s + ms, 0)} ms`);
