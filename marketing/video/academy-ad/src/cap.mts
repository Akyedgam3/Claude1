// لقطات إعلان دورات وزن: صفحة الأكاديمية (موقع على 8792) + اللوحة (wrangler dev على 8789) + نسخة التدريب (web-dist تجريبي على 8791)
// npx tsx marketing/video/academy-ad/src/cap.mts <مجلد>
import fs from 'node:fs';
import { chromium, type Page } from 'playwright';
const BASE = 'http://127.0.0.1:8789', SITE = 'http://127.0.0.1:8792', APP = 'http://127.0.0.1:8791/index.html';
const OUT = process.argv[2]!; fs.mkdirSync(OUT, { recursive: true });
const PEM = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const RECEIPT = fs.readFileSync(process.env['RECEIPT'] ?? `${OUT}/../receipt.png`);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ap = await (await b.newContext({ viewport: { width: 1300, height: 1000 } })).newPage();
ap.on('dialog', (d) => d.accept());
const admin = (path: string, body?: unknown) => ap.evaluate(([a, bd]) => (window as any).api(a, bd), [path, body] as const);
const boxes: Record<string, any> = {};
const rects = (p: Page, spec: Record<string, string>) => p.evaluate((spec) => {
  const out: any = {};
  for (const k in spec) { const [sel, txt] = spec[k]!.split('@@'); let els = Array.from(document.querySelectorAll(sel!)); if (txt) els = els.filter((e) => (e.textContent || '').includes(txt)); out[k] = els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top + scrollY, w: r.width, h: r.height, r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 }; }); }
  return out;
}, spec);
const site = async () => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  await ctx.addInitScript(([panel, app]) => { (window as any).WAZN_PANEL = panel; (window as any).WAZN_TRAIN_APP = app; localStorage.setItem('wazn.siteLang', 'ar'); }, [BASE, APP]);
  const s = await ctx.newPage(); s.on('dialog', (d) => d.accept()); return s;
};
const tall = async (s: Page, n: string, spec: Record<string, string> = {}) => { await s.addStyleTag({ content: '.nav{position:static!important}.wa-float,.cart-fab{display:none!important}' }); await s.waitForTimeout(700); await s.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); boxes[n] = await rects(s, spec); console.log('shot', n); };
try {
  await ap.goto(BASE);
  await ap.locator('input[name=code]').fill('SETUP-1234');
  await ap.locator('input[name=username]').fill('owner');
  await ap.locator('input[name=password]').fill('StrongPass123');
  await ap.getByRole('button', { name: 'إنشاء الحساب' }).click();
  await ap.getByText('لوحة المدير').waitFor();
  await ap.getByRole('button', { name: 'الإعدادات' }).click();
  await ap.locator('#pem').setInputFiles({ name: 'k.pem', mimeType: 'text/plain', buffer: Buffer.from(PEM) });
  await ap.locator('.toast', { hasText: 'انحفظ مفتاح التوقيع' }).first().waitFor();

  // ١. الصفحة + التسجيل
  const s = await site();
  await s.goto(`${SITE}/academy.html`); await s.waitForTimeout(1500);
  await tall(s, 'page', { hero: '.hero, header', course: '.course, .lvl, [data-course]', offer: '[data-offer], .offer, .price' });
  await s.getByRole('button', { name: 'حساب جديد' }).click();
  await s.locator('#auth input[name=name]').fill('ليلى حسن');
  await s.locator('#auth input[name=phone]').fill('0955777888');
  await s.locator('#auth input[name=password]').fill('pass1234');
  await s.locator('#auth input[name=nid]').fill('09876543210');
  await s.locator('#auth input[name=mother]').fill('سعاد');
  await s.locator('#auth input[name=birth]').fill('1998-07-15');
  await s.locator('#auth select[name=sex]').selectOption('f');
  await tall(s, 'register', { auth: '#auth', name: '#auth input[name=name]', phone: '#auth input[name=phone]', nid: '#auth input[name=nid]', mother: '#auth input[name=mother]', birth: '#auth input[name=birth]', btn: '#auth button.primary' });
  await s.getByRole('button', { name: 'إنشاء الحساب' }).click();
  await s.locator('[data-offer=both]').waitFor();
  await tall(s, 'offers', { offer: '[data-offer]' });
  await s.locator('[data-offer=both]').click();
  await s.locator('#pay input[name=txn]').fill('SC-784512');
  await tall(s, 'pay', { pay: '#pay', qr: '#pay img', txn: '#pay input[name=txn]', file: '#pay input[name=file]', btn: '#pay button.primary' });
  await s.locator('#pay input[name=file]').setInputFiles({ name: 'r.png', mimeType: 'image/png', buffer: RECEIPT });
  await s.getByRole('button', { name: 'إرسال الإيصال' }).click();
  await s.getByText('عم يتراجع').waitFor();
  await tall(s, 'pending', { wait: '*@@عم يتراجع' });

  // ٢. القبول + الحلقات
  await ap.getByRole('button', { name: /الدورات/ }).click();
  await ap.locator('#cs input[data-epu="l1"]').first().waitFor();
  const eps = ap.locator('#cs input[data-epu]'); const n = await eps.count();
  for (let i = 0; i < n; i++) await eps.nth(i).fill(`https://waznsy.com/academy/videos/ep${i}.mp4`);
  await ap.locator('#cs').getByRole('button', { name: 'حفظ' }).click();
  await ap.locator('.toast', { hasText: 'انحفظت' }).first().waitFor();
  await ap.locator('tr[data-o]').first().getByRole('button', { name: 'قبول' }).click();
  await ap.locator('.modal textarea').waitFor(); await ap.locator('.modal').getByRole('button', { name: 'سكّر' }).click();
  await s.reload(); await s.locator('#train').waitFor();
  await tall(s, 'enrolled', { train: '#train', ep: '.ep, .episodes li, [data-ep]' });
  const [tp] = await Promise.all([s.context().waitForEvent('page'), s.locator('#train').click()]);
  await tp.locator('[data-training]').waitFor({ timeout: 30000 }); await tp.waitForTimeout(2500);
  await tp.screenshot({ path: `${OUT}/train.png` }); console.log('shot train');

  // ٣. الامتحان والشهادة (متدرب تاني من اللوحة، والامتحان من الواجهة)
  const nt = await admin('/api/courses/trainee', { name: 'رنا الحمصي', phone: '0944555666', offer: 'l1', nid: '05050505050', mother: 'مريم', birth: '2000-02-10', sex: 'f' });
  const e = await site();
  await e.goto(`${SITE}/academy.html`);
  await e.locator('#auth input[name=phone]').fill('0944555666');
  await e.locator('#auth input[name=password]').fill(nt.password);
  await e.locator('#auth button.primary').click();
  await e.waitForTimeout(1500);
  if (await e.locator('#prof').count()) {
    await e.locator('#prof input[name=nid]').fill('05050505050'); await e.locator('#prof input[name=mother]').fill('مريم');
    await e.locator('#prof input[name=birth]').fill('2000-02-10'); await e.locator('#prof select[name=sex]').selectOption('f');
    await e.getByRole('button', { name: 'حفظ البيانات' }).click(); await e.waitForTimeout(800);
  }
  await e.getByRole('button', { name: 'ابدأ الامتحان' }).click();
  await e.locator('#exam').waitFor();
  const t0 = e.locator('input[name="t0"]'); await t0.nth(1).check(); await e.locator('input[name="t1"]').nth(0).check();
  await tall(e, 'exam', { exam: '#exam', q: '#exam fieldset, #exam .q' });
  // نسلّم صح من الـAPI حتى ياخد الشهادة
  const tok = (await (await fetch(`${BASE}/api/academy/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: '0944555666', password: nt.password }) })).json() as any).token;
  const { THEORY, makePaper } = await import('../../../../panel/src/exam.ts');
  void makePaper;
  const paper = await (await fetch(`${BASE}/api/academy/exam/start`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: JSON.stringify({ course: 'l1' }) })).json() as any;
  const right = paper.theory.map((q: any) => q.a.indexOf(THEORY.l1.find((x: any) => x.q === q.q)!.a[0]));
  const solve = (t: { text: string; unit: string }) => { const n = [...t.text.matchAll(/\d[\d,]*/g)].map((m) => Number(m[0].replace(/,/g, ''))); switch (t.unit) { case 'ربح': return n[2]! * (n[3]! - n[1]!); case 'الباقي': return n[0]! - n[1]! - n[2]!; case 'رصيد الصندوق': return n[0]! - n[1]! + n[2]!; case 'للمورد': return n[0]! - n[1]! - n[2]!; case 'صافي الفاتورة': return Math.round(n[1]! * n[0]! * (1 - n[2]! / 100)); case 'قطعة': return /كرتونة/.test(t.text) ? n[1]! * n[0]! - n[2]! : n[0]! - n[2]! + n[4]!; } return 0; };
  for (let i = 0; i < right.length; i++) await e.locator(`input[name="t${i}"]`).nth(right[i]).check();
  for (let i = 0; i < paper.practical.length; i++) await e.locator(`input[name="p${i}"]`).fill(String(solve(paper.practical[i])));
  await e.getByRole('button', { name: 'تسليم الامتحان' }).click();
  await e.getByText('مبروك، نجحت').first().waitFor();
  await tall(e, 'result', { big: '.big' });
  await e.getByRole('button', { name: 'رجوع لدوراتي' }).click();
  await e.locator('form[data-ship]').waitFor();
  await e.locator('form[data-ship] select[name=gov]').selectOption('حمص');
  await e.locator('form[data-ship] input[name=city]').fill('الوعر');
  await e.locator('form[data-ship] textarea[name=address]').fill('شارع الجامعة، بناية 4');
  await tall(e, 'ship', { ship: 'form[data-ship]' });
  await e.getByRole('button', { name: 'حفظ العنوان' }).click(); await e.waitForTimeout(800);

  // الشهادة المطبوعة
  await ap.reload(); await ap.getByRole('button', { name: /الدورات/ }).click(); await ap.locator('[data-cert]').first().waitFor();
  const [w] = await Promise.all([ap.waitForEvent('popup'), ap.locator('[data-cert]').first().click()]);
  await w.waitForLoadState(); await w.evaluate(() => (window.print = () => {}));
  await w.locator('.name').waitFor(); await w.waitForTimeout(800);
  const sh = w.locator('.sheet'); 
  await w.setViewportSize({ width: 1300, height: 1000 }); await w.waitForTimeout(400);
  await sh.screenshot({ path: `${OUT}/cert.png`, scale: 'device' }).catch(async () => { await w.screenshot({ path: `${OUT}/cert.png` }); });
  console.log('shot cert');
  fs.writeFileSync(`${OUT}/boxes.json`, JSON.stringify(boxes, null, 1));
} catch (err) { console.log('FAIL', err); }
await b.close();
