// امتحان الدورات والشهادة: cd panel && npx wrangler dev --port 8789 --persist-to <مجلد فاضي> ؛ بعدين npx tsx panel/test/exam.mts [مجلد الصور]
// (اختياري SITE=http://127.0.0.1:8792 = صفحة الموقع: الامتحان من الواجهة والتحقق من الشهادة)
import fs from 'node:fs';
import { chromium, type Page } from 'playwright';
import { THEORY, grade, makePaper, parseAnswer } from '../src/exam';

const BASE = process.env['PANEL_URL'] ?? 'http://127.0.0.1:8789';
const OUT = process.argv[2] ?? '/tmp';
const PEM = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const fails: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) fails.push(what); console.log(ok ? '✓' : '✗', what); };
const ac = async (path: string, body?: unknown, token?: string) => {
  const r = await fetch(`${BASE}/api/academy/${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, data: (await r.json()) as any };
};

// ── بدون سيرفر: التصحيح ──
{
  const p = makePaper('x', '963', 'l1', 12345);
  const right = p.theory.map((t) => t.order.indexOf(0));
  check(p.theory.length === 20 && p.practical.length === 5 && new Set(p.theory.map((t) => t.q)).size === 20, 'paper: 20 different questions and 5 tasks');
  check(grade(p, right, p.practical.map((t) => String(t.answer))).score === 100, 'all right = 100');
  check(grade(p, right, []).score === 60 && !grade(p, right, []).passed, 'theory only = 60, fails');
  check(grade(p, right, p.practical.map((t, i) => (i < 4 ? t.answer.toLocaleString('ar-EG') : 'x'))).score === 92, 'Arabic digits and separators accepted');
  check(parseAnswer('١٬٢٥٠') === 1250 && parseAnswer('1,250 ل.س') === 1250 && parseAnswer('') === null, 'parseAnswer');
  const q = makePaper('y', '963', 'l1', 999);
  check(JSON.stringify(q.practical) !== JSON.stringify(p.practical), 'another seed = other numbers');
  for (const c of ['l1', 'l2'] as const) for (let s = 1; s < 300; s++) {
    const pp = makePaper('z', '9', c, s);
    if (pp.practical.some((t) => !Number.isInteger(t.answer) || t.answer < 0)) { check(false, `task answers are whole numbers ≥ 0 (${c} seed ${s})`); break; }
  }
  check(THEORY.l1.length >= 25 && THEORY.l2.length >= 25, 'question banks');
}

/** المهام العملية: الجواب من أرقام النص (نفس قوالب exam.ts) */
function solve(t: { text: string; unit: string }): number {
  const n = [...t.text.matchAll(/\d[\d,]*/g)].map((m) => Number(m[0].replace(/,/g, '')));
  switch (t.unit) {
    case 'ربح': return n[2]! * (n[3]! - n[1]!);
    case 'الباقي': return n[0]! - n[1]! - n[2]!;
    case 'رصيد الصندوق': return n[0]! - n[1]! + n[2]!;
    case 'للمورد': return n[0]! - n[1]! - n[2]!;
    case 'صافي الفاتورة': return Math.round(n[1]! * n[0]! * (1 - n[2]! / 100));
    case 'قطعة': return /كرتونة/.test(t.text) ? n[1]! * n[0]! - n[2]! : n[0]! - n[2]! + n[4]!;
  }
  throw new Error(`مهمة مش معروفة: ${t.unit}`);
}
const theoryRight = (paper: any) => paper.theory.map((q: any) => {
  const bank = THEORY.l1.find((x) => x.q === q.q)!;
  return q.a.indexOf(bank.a[0]);
});

const b = await chromium.launch({ executablePath: process.env['PW_EXE'] ?? '/opt/pw-browsers/chromium' });
const p: Page = await (await b.newContext({ viewport: { width: 1300, height: 1000 } })).newPage();
p.on('dialog', (d) => d.accept());
const admin = (path: string, body?: unknown) => p.evaluate(([a, bd]) => (window as any).api(a, bd), [path, body] as const);
try {
  await p.goto(BASE);
  await p.locator('input[name=code]').fill('SETUP-1234');
  await p.locator('input[name=username]').fill('owner');
  await p.locator('input[name=password]').fill('StrongPass123');
  await p.getByRole('button', { name: 'إنشاء الحساب' }).click();
  await p.getByText('لوحة المدير').waitFor();
  await p.getByRole('button', { name: 'الإعدادات' }).click();
  await p.locator('#pem').setInputFiles({ name: 'k.pem', mimeType: 'text/plain', buffer: Buffer.from(PEM) });
  await p.locator('.toast', { hasText: 'انحفظ مفتاح التوقيع' }).first().waitFor();

  const nt = await admin('/api/courses/trainee', { name: 'سامر العلي', phone: '0933222111', offer: 'l1' });
  const login = await ac('login', { phone: '0933222111', password: nt.password });
  const T = login.data.token;
  check(login.status === 200, 'trainee from the panel logs in');

  check((await ac('exam/start', { course: 'l1' }, T)).data.error?.includes('بياناتك الرسمية'), 'no exam before the official info');
  const pr = await ac('profile', { name: 'سامر العلي', nid: '01020304050', mother: 'فاطمة', birth: '1996-09-21', sex: 'm' }, T);
  check(pr.status === 200 && pr.data.profile.birth === '1996-09-21', 'trainee fills the official info');
  check((await ac('exam/start', { course: 'l2' }, T)).data.error?.includes('تسجيل'), 'no exam for a level not enrolled');
  const x1 = await ac('exam/start', { course: 'l1' }, T);
  check(x1.status === 200 && x1.data.theory.length === 20 && x1.data.practical.length === 5, 'exam starts: 20 + 5');
  check(!JSON.stringify(x1.data).includes('"answer"') && !JSON.stringify(x1.data).includes('order'), 'paper has no answers');
  let me = await ac('me', undefined, T);
  check(me.data.courses[0].attempts === 1 && me.data.courses[0].exam === true, 'one attempt used, exam open');
  const again = await ac('exam/start', { course: 'l1' }, T);
  check(again.data.id === x1.data.id && JSON.stringify(again.data.theory) === JSON.stringify(x1.data.theory), 'start again = same paper (no new attempt)');
  const r1 = await ac('exam/submit', { id: x1.data.id, theory: theoryRight(x1.data), practical: [] }, T);
  check(r1.status === 200 && r1.data.score === 60 && !r1.data.passed && r1.data.attemptsLeft === 1 && !r1.data.cert, 'theory only: 60, fails, one attempt left');
  check((await ac('exam/submit', { id: x1.data.id, theory: theoryRight(x1.data), practical: x1.data.practical.map((t: any) => String(solve(t))) }, T)).data.already, 'cannot resubmit a graded paper');

  const x2 = await ac('exam/start', { course: 'l1' }, T);
  check(x2.data.id !== x1.data.id && JSON.stringify(x2.data.practical) !== JSON.stringify(x1.data.practical), 'second attempt: new paper, new numbers');
  const right2 = theoryRight(x2.data);
  right2[0] = (right2[0] + 1) % 4; // سؤال غلط
  const r2 = await ac('exam/submit', { id: x2.data.id, theory: right2, practical: x2.data.practical.map((t: any) => String(solve(t))) }, T);
  check(r2.data.passed && r2.data.score === 97 && /^W1-[A-Z2-9]{6}$/.test(r2.data.cert) && r2.data.grade === 'ممتاز', 'passes with 97, certificate number, grade');
  me = await ac('me', undefined, T);
  check(me.data.courses[0].passed?.cert === r2.data.cert && me.data.courses[0].attempts === 0, 'passed saved on the trainee');
  check((await ac('exam/start', { course: 'l1' }, T)).data.error?.includes('ناجح'), 'no exam after passing');
  check((await ac('profile', { nid: '01020304051', mother: 'فاطمة', birth: '1996-09-21', sex: 'm' }, T)).data.error?.includes('بعد النجاح'), 'official info locked after passing');

  const v = await ac(`verify?c=${r2.data.cert.toLowerCase()}`);
  check(v.data.ok && v.data.name === 'سامر العلي' && v.data.grade === 'ممتاز' && !JSON.stringify(v.data).includes('933'), 'verify: name and grade, no phone');
  check(!(await ac('verify?c=W1-AAAAAA')).data.ok, 'verify: wrong code');

  const cert = await admin('/api/courses/cert', { phone: '963933222111', course: 'l1' });
  check(cert.cert === r2.data.cert && cert.qr.startsWith('<svg') && cert.url.includes(`#cert=${r2.data.cert}&s=`) && /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(cert.seal) && cert.logo.startsWith('data:image/png'), 'panel: certificate data with QR, seal and logo');
  const sv = await ac(`verify?c=${cert.cert}&s=${cert.seal}`);
  check(sv.data.seal === true && (await ac(`verify?c=${cert.cert}&s=AAAA-AAAA`)).data.seal === false, 'verify: seal matches, a wrong seal is flagged');
  check((await admin('/api/courses/pending', undefined)).certs === 1, 'panel alert: one certificate waiting');
  check((await ac('ship', { course: 'l1', name: 'سامر', phone: '0933222111', gov: 'حلب', city: 'حلب', address: 'x' }, T)).data.error?.includes('بالتفصيل'), 'ship: address detail required');
  const sh = await ac('ship', { course: 'l1', name: 'سامر العلي', phone: '0933222111', gov: 'حلب', city: 'الحمدانية', address: 'شارع المدارس، جنب الفرن' }, T);
  check(sh.status === 200 && sh.data.courses[0].passed.ship.gov === 'حلب', 'trainee sends the shipping address');
  await p.getByRole('button', { name: /الدورات/ }).click();
  await p.locator('[data-certs]').waitFor();
  await p.getByText('1 لازم تنطبع وتنبعت').waitFor();
  check((await p.locator('[data-cs]').innerText()).includes('الحمدانية'), 'panel: certificate queue shows the address');
  const [w] = await Promise.all([p.waitForEvent('popup'), p.locator('[data-cert]').click()]);
  await w.waitForLoadState();
  await w.evaluate(() => (window.print = () => {}));
  await w.locator('.name', { hasText: 'سامر العلي' }).waitFor();
  const sheet = await w.locator('.sheet').innerText();
  check(await w.locator('.check svg').count() === 1 && sheet.includes(r2.data.cert) && sheet.includes(cert.seal), 'printable certificate: name, QR, number, seal');
  check(await w.locator('svg.sec path').count() > 30 && (await w.locator('svg.sec').innerHTML()).includes(r2.data.cert) && await w.locator('.brand img').count() === 1, 'certificate: logo, watermark, guilloche and microtext');
  check(sheet.includes('بكلّ فخر') && sheet.includes('ابن السيدة فاطمة') && sheet.includes('01020304050') && sheet.includes('المولود'), 'certificate: mother, birth, national number');
  await w.screenshot({ path: `${OUT}/exam-certificate.png` });
  await w.close();
  await p.getByRole('button', { name: 'طبعتها وبروزتها' }).click();
  await p.getByText('انطبعت، لازم تنبعت').first().waitFor();
  await p.getByRole('button', { name: 'انبعتت بالشحن' }).click();
  await p.locator('.modal input[name=company]').fill('الهرم');
  await p.locator('.modal input[name=ref]').fill('H-5521');
  await p.locator('.modal button.primary').click();
  await p.getByText('خبّرو إنها انبعتت').waitFor();
  check((await p.locator('.modal textarea').inputValue()).includes('H-5521'), 'panel: WhatsApp message with the shipping receipt');
  await p.locator('.modal #x').click();
  check((await admin('/api/courses/pending', undefined)).certs === 0, 'panel alert cleared after shipping');
  me = await ac('me', undefined, T);
  check(me.data.courses[0].passed.shipped?.company === 'الهرم', 'trainee sees it shipped');
  check((await ac('ship', { course: 'l1', name: 'سامر العلي', phone: '0933222111', gov: 'حلب', city: 'حلب', address: 'عنوان تاني طويل' }, T)).data.error?.includes('انبعتت'), 'no address change after shipping');
  await p.getByRole('button', { name: 'وصلت', exact: true }).click();
  await p.getByText('وصلت ✓').first().waitFor();
  me = await ac('me', undefined, T);
  check(!!me.data.courses[0].passed.delivered, 'delivered saved, trainee sees it');
  await p.screenshot({ path: `${OUT}/exam-panel.png`, fullPage: true });

  if (process.env['SITE']) {
    const nt2 = await admin('/api/courses/trainee', { name: 'رنا الحمصي', phone: '0944555666', offer: 'l1' });
    const s = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    s.on('dialog', (d) => d.accept());
    await s.addInitScript((panel) => { (window as any).WAZN_PANEL = panel; }, BASE);
    await s.goto(`${process.env['SITE']}/academy.html`);
    await s.locator('#auth input[name=phone]').fill('0944555666');
    await s.locator('#auth input[name=password]').fill(nt2.password);
    await s.locator('#auth button.primary').click();
    await s.locator('#prof').waitFor();
    await s.locator('#prof input[name=nid]').fill('05050505050');
    await s.locator('#prof input[name=mother]').fill('مريم');
    await s.locator('#prof input[name=birth]').fill('2000-02-10');
    await s.locator('#prof select[name=sex]').selectOption('f');
    await s.screenshot({ path: `${OUT}/exam-site-profile.png`, fullPage: true });
    await s.getByRole('button', { name: 'حفظ البيانات' }).click();
    await s.getByText('ابنة مريم').waitFor();
    check(true, 'site: official info card');
    await s.getByRole('button', { name: 'ابدأ الامتحان' }).click();
    await s.locator('#exam').waitFor();
    await s.screenshot({ path: `${OUT}/exam-site-paper.png`, fullPage: true });
    const paper = await (await ac('exam/start', { course: 'l1' }, (await ac('login', { phone: '0944555666', password: nt2.password })).data.token)).data;
    const right = theoryRight(paper);
    for (let i = 0; i < right.length; i++) await s.locator(`input[name="t${i}"]`).nth(right[i]).check();
    for (let i = 0; i < paper.practical.length; i++) await s.locator(`input[name="p${i}"]`).fill(String(solve(paper.practical[i])));
    await s.reload();
    await s.getByRole('button', { name: 'كمّل الامتحان' }).click();
    check(await s.locator(`input[name="p0"]`).inputValue() === String(solve(paper.practical[0])), 'site: answers kept after reload');
    await s.getByRole('button', { name: 'تسليم الامتحان' }).click();
    await s.getByText('مبروك، نجحت').first().waitFor();
    check((await s.locator('.big').innerText()).includes('100'), 'site: result 100%');
    await s.screenshot({ path: `${OUT}/exam-site-result.png`, fullPage: true });
    await s.getByRole('button', { name: 'رجوع لدوراتي' }).click();
    await s.locator('form[data-ship]').waitFor();
    await s.locator('form[data-ship] select[name=gov]').selectOption('حمص');
    await s.locator('form[data-ship] input[name=city]').fill('الوعر');
    await s.locator('form[data-ship] textarea[name=address]').fill('شارع الجامعة، بناية 4');
    await s.screenshot({ path: `${OUT}/exam-site-ship.png`, fullPage: true });
    await s.getByRole('button', { name: 'حفظ العنوان' }).click();
    await s.getByText('شارع الجامعة، بناية 4').waitFor();
    check(true, 'site: shipping address form');
    const code = (await ac('me', undefined, (await ac('login', { phone: '0944555666', password: nt2.password })).data.token)).data.courses[0].passed.cert;
    const v2 = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await v2.addInitScript((panel) => { (window as any).WAZN_PANEL = panel; }, BASE);
    const c2 = await admin('/api/courses/cert', { phone: '963944555666', course: 'l1' });
    await v2.goto(`${process.env['SITE']}/academy.html#cert=${code}&s=${c2.seal.replace('-', '')}`);
    await v2.getByText('شهادة صحيحة صادرة عن وزن').waitFor();
    await v2.getByText('رمز الأمان مطابق').waitFor();
    check((await v2.locator('.verify').innerText()).includes('رنا الحمصي'), 'site: QR link verifies the certificate');
    await v2.screenshot({ path: `${OUT}/exam-site-verify.png`, fullPage: true });
  }
} catch (e) {
  fails.push(String(e));
  console.log('✗', e);
  await p.screenshot({ path: `${OUT}/exam-fail.png` }).catch(() => {});
} finally {
  await b.close();
}
console.log(fails.length ? `\n${fails.length} فشل` : '\nكلو تمام');
process.exit(fails.length ? 1 : 0);
