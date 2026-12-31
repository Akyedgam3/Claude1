// دورات وزن: cd panel && npx wrangler dev --port 8789 --persist-to /tmp/acad ؛ بعدين npx tsx panel/test/academy.mts [مجلد الصور]
// (اختياري SITE=http://127.0.0.1:8792 لصفحة الموقع مع WAZN_PANEL)
import fs from 'node:fs';
import { chromium } from 'playwright';
import { publicKeyFromPrivate, verifyText } from '../../src/license/format';

const BASE = process.env['PANEL_URL'] ?? 'http://127.0.0.1:8789';
const OUT = process.argv[2] ?? '/tmp';
const PEM = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const PUB = publicKeyFromPrivate(PEM);
const fails: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) fails.push(what); console.log(ok ? '✓' : '✗', what); };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const ac = async (path: string, body?: unknown, token?: string) => {
  const r = await fetch(`${BASE}/api/academy/${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, data: (await r.json()) as any };
};

const b = await chromium.launch({ executablePath: process.env['PW_EXE'] ?? '/opt/pw-browsers/chromium' });
const p = await (await b.newContext({ viewport: { width: 1300, height: 1000 } })).newPage();
p.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'المبلغ ما وصل' : undefined));
try {
  const cfg = await ac('config');
  check(cfg.data.offers.length === 3 && cfg.data.offers[0].usd === 25 && cfg.data.offers[2].usd === 55 && cfg.data.shamCode.length > 10, 'config: offers, prices and the Sham Cash code');
  check(cfg.data.courses[0].episodes.length === 8 && cfg.data.courses[1].episodes.length === 10, 'episode titles listed');

  check((await ac('register', { name: 'أحمد', phone: '0944123456', password: '123456' })).data.error?.includes('الكامل'), 'full name required');
  check((await ac('register', { name: 'أحمد الخطيب', phone: '0944 123 456', password: 'secret1', nid: '123', mother: 'هند', birth: '1995-04-02', sex: 'm' })).data.error?.includes('الرقم الوطني'), 'national number must be 11 digits');
  check((await ac('register', { name: 'أحمد الخطيب', phone: '0944 123 456', password: 'secret1', nid: '٠١٢٣٤٥٦٧٨٩٠', mother: 'هند', birth: '2024-04-02', sex: 'm' })).data.error?.includes('الميلاد'), 'birth date checked');
  const reg = await ac('register', { name: 'أحمد الخطيب', phone: '0944 123 456', password: 'secret1', nid: '٠١٢٣٤٥٦٧٨٩٠', mother: 'هند', birth: '1995-04-02', sex: 'm' });
  check(reg.status === 200 && /^[0-9a-f]{64}$/.test(reg.data.token), 'register gives a session');
  check((await ac('register', { name: 'أحمد الخطيب', phone: '+963944123456', password: 'x123456' })).data.error?.includes('مسجّل'), 'same number (other format) refused');
  check((await ac('login', { phone: '944123456', password: 'bad' })).status === 400, 'wrong password refused');
  const login = await ac('login', { phone: '944123456', password: 'secret1' });
  const T = login.data.token;
  check(login.status === 200, 'login by phone in another format');
  check((await ac('register', { name: 'سعيد الخطيب', phone: '0944000999', password: 'secret1', nid: '01234567890', mother: 'هند', birth: '1990-01-01', sex: 'm' })).data.error?.includes('الرقم الوطني'), 'same national number refused on another account');
  let me = await ac('me', undefined, T);
  check(me.data.profile?.nid === '01234567890' && me.data.profile.mother === 'هند', 'profile saved (Arabic digits normalised)');
  check(me.data.name === 'أحمد الخطيب' && me.data.courses.every((c: any) => !c.enrolled) && !me.data.courses[0].episodes[0].url, 'me: not enrolled, no links');
  check((await ac('me')).status === 401, 'me needs a session');
  check((await ac('train', {}, T)).data.error?.includes('ما عندك'), 'no training before payment');

  check((await ac('order', { offer: 'l1', txn: '12', file: PNG }, T)).data.error?.includes('رقم العملية'), 'transaction number required');
  check((await ac('order', { offer: 'l1', txn: 'TX-5544-01', file: 'data:text/html;base64,PGI+' }, T)).data.error?.includes('صورة'), 'only images and PDFs');
  const o1 = await ac('order', { offer: 'l1', txn: 'TX-5544-01', file: PNG }, T);
  check(o1.status === 200 && o1.data.orders[0].status === 'pending' && o1.data.orders[0].usd === 25, 'order pending with the price');
  check((await ac('order', { offer: 'l2', txn: 'tx 554401', file: PNG }, T)).data.error?.includes('مستعمل'), 'same transaction number refused');
  const o2 = await ac('order', { offer: 'l2', txn: 'TX-9999', file: PNG }, T);
  check(o2.status === 200, 'second order (the same receipt file is flagged, not refused)');

  // المدير
  await p.goto(BASE);
  await p.locator('input[name=code]').fill('SETUP-1234');
  await p.locator('input[name=username]').fill('owner');
  await p.locator('input[name=password]').fill('StrongPass123');
  await p.getByRole('button', { name: 'إنشاء الحساب' }).click();
  await p.getByText('لوحة المدير').waitFor();
  await p.getByRole('button', { name: 'الإعدادات' }).click();
  await p.locator('#pem').setInputFiles({ name: 'k.pem', mimeType: 'text/plain', buffer: Buffer.from(PEM) });
  await p.locator('.toast', { hasText: 'انحفظ مفتاح التوقيع' }).first().waitFor();
  await p.getByRole('button', { name: /الدورات/ }).click();
  await p.locator('tr[data-o]').first().waitFor();
  check(await p.locator('[data-cpend]').innerText() === '2', 'pending badge on the tab');
  check(await p.locator('tr[data-o]', { hasText: 'إيصال مكرر' }).count() === 1, 'duplicate receipt flagged');
  await p.screenshot({ path: `${OUT}/academy-panel.png`, fullPage: true });
  await p.locator('tr[data-o]', { hasText: 'TX9999' }).getByRole('button', { name: 'الإيصال' }).click();
  await p.locator('.modal img').waitFor();
  check(await p.locator('.modal').getByText('TX9999').count() > 0, 'receipt opens with the transaction number');
  await p.locator('.modal').getByRole('button', { name: 'سكّر' }).click();
  await p.locator('tr[data-o]', { hasText: 'TX9999' }).getByRole('button', { name: 'رفض' }).click();
  await p.locator('.modal textarea').waitFor();
  check((await p.locator('.modal textarea').inputValue()).includes('المبلغ ما وصل'), 'reject gives a WhatsApp text with the reason');
  await p.locator('.modal').getByRole('button', { name: 'سكّر' }).click();
  await p.locator('tr[data-o]', { hasText: 'TX554401' }).getByRole('button', { name: 'قبول' }).click();
  await p.locator('.modal textarea').waitFor();
  check((await p.locator('.modal textarea').inputValue()).includes('academy.html'), 'approve gives a WhatsApp welcome');
  await p.locator('.modal').getByRole('button', { name: 'سكّر' }).click();

  me = await ac('me', undefined, T);
  const l1 = me.data.courses.find((c: any) => c.id === 'l1');
  check(l1.active && l1.daysLeft === 15 && l1.attempts === 2, 'approved: 15 days and 2 attempts');
  check(me.data.orders.find((o: any) => o.status === 'rejected')?.reason === 'المبلغ ما وصل', 'trainee sees the rejection reason');
  const tr = await ac('train', {}, T);
  const tok = verifyText<any>(tr.data.token, PUB);
  check(tok?.t === 'train' && tok.c.join() === 'l1' && tok.name === 'أحمد الخطيب' && Date.parse(tok.exp) > Date.now() + 14 * 86400000, 'training token signed with the license key');
  check((await ac('order', { offer: 'retake', course: 'l2', txn: 'TX-777', file: PNG }, T)).data.error?.includes('ما إلك'), 'retake needs an enrollment');

  // متدرب من اللوحة + إعدادات
  await p.getByRole('button', { name: /متدرب جديد/ }).click();
  await p.locator('.modal input[name=name]').fill('سامر العلي');
  await p.locator('.modal input[name=phone]').fill('0933000111');
  await p.locator('.modal select[name=offer]').selectOption('both');
  await p.locator('.modal').getByRole('button', { name: 'تسجيل' }).click();
  await p.locator('.modal textarea').waitFor();
  const wa = await p.locator('.modal textarea').inputValue();
  const pw = /كلمة السر: (\w+)/.exec(wa)?.[1];
  check(!!pw, 'manual trainee gets a password in the WhatsApp text');
  await p.locator('.modal').getByRole('button', { name: 'سكّر' }).click();
  const l2 = await ac('login', { phone: '0933000111', password: pw });
  const me2 = await ac('me', undefined, l2.data.token);
  check(me2.data.courses.every((c: any) => c.active), 'manual trainee enrolled in both levels');
  await p.locator('#cs input[name=rate]').fill('130');
  await p.locator('#cs input[data-epu="l1"]').first().fill('https://youtu.be/abc');
  await p.locator('#cs').getByRole('button', { name: 'حفظ' }).click();
  await p.locator('.toast', { hasText: 'انحفظت' }).first().waitFor();
  const cfg2 = await ac('config');
  check(cfg2.data.offers[0].syp === 3250, 'price in SYP from the rate');
  me = await ac('me', undefined, T);
  check(me.data.courses[0].episodes[0].url === 'https://youtu.be/abc' && !JSON.stringify(cfg2.data).includes('youtu'), 'video links only for enrolled trainees');

  // صفحة الموقع
  if (process.env['SITE']) {
    const s = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await s.addInitScript((panel) => { (window as any).WAZN_PANEL = panel; }, BASE);
    await s.goto(`${process.env['SITE']}/academy.html`);
    await s.getByRole('button', { name: 'حساب جديد' }).click();
    await s.locator('#auth input[name=name]').fill('ليلى حسن');
    await s.locator('#auth input[name=phone]').fill('0955777888');
    await s.locator('#auth input[name=password]').fill('pass1234');
    await s.locator('#auth input[name=nid]').fill('09876543210');
    await s.locator('#auth input[name=mother]').fill('سعاد');
    await s.locator('#auth input[name=birth]').fill('1998-07-15');
    await s.locator('#auth select[name=sex]').selectOption('f');
    await s.getByRole('button', { name: 'إنشاء الحساب' }).click();
    await s.locator('[data-offer=both]').click();
    await s.locator('#pay input[name=txn]').fill('SC-123456');
    await s.screenshot({ path: `${OUT}/academy-site-pay.png`, fullPage: true });
    await s.locator('#pay input[name=file]').setInputFiles({ name: 'r.png', mimeType: 'image/png', buffer: Buffer.from(PNG.split(',')[1]!, 'base64') });
    await s.getByRole('button', { name: 'إرسال الإيصال' }).click();
    await s.getByText('عم يتراجع').waitFor();
    check(true, 'site: register, pick, upload the receipt');
    await s.screenshot({ path: `${OUT}/academy-site-pending.png`, fullPage: true });
  }
} catch (e) {
  fails.push(String(e));
  console.log('✗', e);
  await p.screenshot({ path: `${OUT}/academy-fail.png` }).catch(() => {});
} finally {
  await b.close();
}
console.log(fails.length ? `\n${fails.length} فشل` : '\nكلو تمام');
process.exit(fails.length ? 1 : 0);
