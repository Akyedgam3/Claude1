// نسخة الويب على جوال من المتصفح: شاشة «ضيف وزن عالشاشة الرئيسية» (متل شام كاش).
// من الأيقونة (standalone) ورابط الاتصال عن بعد (#c=) والكمبيوتر ما في شاشة. اللي عندو شغل بالمتصفح بيقدر يكمّل هالمرة.
// التشغيل: MIZAN_TEST_BUILD=1 WAZN_WEB=1 npx vite build -c vite.mobile.config.ts && سيرفر لـ web-dist على 8791
import { chromium, devices } from '@playwright/test';
const S = process.argv[2] ?? '/tmp';
const URL = 'http://127.0.0.1:8791/index.html';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const errs: string[] = [];
async function page(opts: { phone?: boolean; standalone?: boolean; local?: boolean; android?: boolean }) {
  const dev = opts.android ? devices['Pixel 7'] : devices['iPhone 13'];
  const ctx = await b.newContext(opts.phone === false ? { viewport: { width: 1280, height: 800 } } : { ...dev, defaultBrowserType: undefined } as never);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  // نص مش دالة: tsx بيحط __name جوّا الدوال وبيكسر السكربت بالصفحة
  await p.addInitScript(`localStorage.setItem('mizan.tour.off', '1');
    ${opts.local ? "localStorage.setItem('wazn.web.mode', 'local');" : ''}
    ${opts.standalone ? "Object.defineProperty(Navigator.prototype, 'standalone', { get: function () { return true; }, configurable: true });" : ''}`);
  return p;
}
const gate = (p: import('@playwright/test').Page) => p.locator('[data-install-gate]');

// 1) آيفون من سفاري: الشاشة، وما في زر «كمّل»
let p = await page({});
await p.goto(URL);
await gate(p).waitFor({ timeout: 20000 });
if (!(await p.getByText('«إضافة إلى الشاشة الرئيسية»').isVisible())) throw new Error('خطوات الآيفون ناقصة');
if (await p.locator('[data-install-continue]').count()) throw new Error('زر كمّل ما لازم يطلع لجديد');
await p.waitForTimeout(2500);
await p.screenshot({ path: `${S}/install-gate-ios.png` });
// 2) من الأيقونة: شاشة الويب العادية
p = await page({ standalone: true });
await p.goto(URL);
await p.getByRole('button', { name: 'استعمل وزن على هالجوال' }).waitFor({ timeout: 20000 });
if (await gate(p).count()) throw new Error('الشاشة طلعت من الأيقونة');
// 3) رابط QR للاتصال عن بعد: بلا شاشة
p = await page({});
await p.goto(URL + '#c=ABCD-EFGH');
await p.waitForTimeout(3000);
if (await gate(p).count()) throw new Error('الشاشة طلعت مع رابط الاتصال عن بعد');
// 4) كمبيوتر: بلا شاشة
p = await page({ phone: false });
await p.goto(URL);
await p.getByRole('button', { name: 'استعمل وزن على هالجوال' }).waitFor({ timeout: 20000 });
// 5) شغل قديم بسفاري: «كمّل بالمتصفح هالمرة»
p = await page({ local: true });
await p.goto(URL);
await gate(p).waitFor({ timeout: 20000 });
await p.locator('[data-install-continue]').click();
await p.getByText('بصمة الجهاز', { exact: true }).waitFor({ timeout: 20000 });
// 6) أندرويد بالمتصفح: خطوات كروم
p = await page({ android: true });
await p.goto(URL);
await gate(p).waitFor({ timeout: 20000 });
if (!(await p.getByText('«تثبيت التطبيق»').isVisible())) throw new Error('خطوات أندرويد ناقصة');
await p.screenshot({ path: `${S}/install-gate-android.png` });
await b.close();
if (errs.length) throw new Error(errs.join('\n'));
console.log('ok');
