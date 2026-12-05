// خانة الزبون بفاتورة المبيع عالجوال: «ر» لازم تقترح «رنا» فوراً (كتابة عادية، كيبورد بيركّب، وسامسونج الصامت)
// npx tsx tests/mobile/picker-typing.mts <مجلد> (www على 8790)
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { issueLicense } from '../../src/license/license';
const devKey = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
await p.addInitScript(() => localStorage.setItem('mizan.tour.off', '1'));
await p.goto('http://127.0.0.1:8790/index.html');
await p.getByText('بصمة الجهاز', { exact: true }).waitFor({ timeout: 20000 });
const machineId = (await p.locator('.big-code').first().innerText()).trim();
await p.locator('textarea').first().fill(issueLicense({ customer: 'تجربة', machineId, plan: 'annual' }, devKey));
await p.getByRole('button', { name: 'تفعيل', exact: true }).click();
await p.getByText('شركة جديدة').first().click();
await p.locator('.act-choose').click();
await p.locator('.act-search input').fill('سوبرماركت');
await p.locator('.act-card').first().click();
await p.locator('.act-modal-foot .primary').click();
await p.locator('.field', { hasText: 'اسم الشركة' }).locator('input').fill('ماركت');
await p.getByRole('button', { name: 'التالي' }).click();
await p.locator('.field', { hasText: 'اسمك' }).locator('input').fill('المالك');
await p.locator('.field', { hasText: 'كلمة السر (6' }).locator('input').fill('secret123');
await p.locator('.field', { hasText: 'تأكيد كلمة السر' }).locator('input').fill('secret123');
await p.getByRole('button', { name: 'إنشاء الشركة' }).click();
await p.getByRole('button', { name: 'حفظته، تابع' }).click();
await p.waitForTimeout(800);
await p.evaluate(async () => {
  const m = (window as any).mizan;
  await m.invoke('company:call', 'saveParty', [{ id: 'p1', kind: 'customer', name: 'علي' }]);
  await m.invoke('company:call', 'saveParty', [{ id: 'p2', kind: 'customer', name: 'رنا' }]);
});
await p.locator('.mobile-bar .menu').click();
await p.locator('.sidebar nav button', { hasText: 'فاتورة مبيع' }).first().click();
await p.waitForTimeout(600);
await p.setViewportSize({ width: 390, height: 480 }); // الكيبورد مفتوح
const inp = p.locator('.picker input').first();
// الكيبورد بلا اقتراحات/تصحيح: بيسلّم كل حرف لحالو (سامسونج)
const attrs = await inp.evaluate((el) => ['autocomplete', 'autocorrect', 'autocapitalize', 'spellcheck'].map((a) => el.getAttribute(a)).join(','));
console.log('attrs', attrs);
if (attrs !== 'off,off,off,false') process.exitCode = 1;
const S = process.argv[2]!;
const report = async (tag: string) => {
  const items = await p.locator('.picker-list li').allInnerTexts();
  const vis = await p.evaluate(() => { const ul = document.querySelector('.picker-list'); if (!ul) return 'none'; const r = ul.getBoundingClientRect(); return `top=${Math.round(r.top)} bottom=${Math.round(r.bottom)} vh=${innerHeight}`; });
  console.log(tag, JSON.stringify(items.map((x) => x.split('\n')[0])), vis);
};
// 1) كتابة عادية
await inp.click(); await p.keyboard.type('ر'); await p.waitForTimeout(250); await report('typed');
await inp.fill(''); await p.waitForTimeout(150);
// 2) composition
const cdp = await p.context().newCDPSession(p);
await inp.click();
console.log('before ime', JSON.stringify(await inp.inputValue())); await cdp.send('Input.imeSetComposition', { text: 'ر', selectionStart: 1, selectionEnd: 1 }); await p.waitForTimeout(250); const afterIme = await inp.inputValue(); console.log('after ime', JSON.stringify(afterIme)); if (afterIme !== 'ر') { console.log('FAIL doubled'); process.exitCode = 1; } await report('ime');
await cdp.send('Input.insertText', { text: 'ر' });
await inp.fill(''); await p.waitForTimeout(150);
// 3) صامت (سامسونج)
await inp.click();
await inp.evaluate((el: HTMLInputElement) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, 'ر'); });
await p.waitForTimeout(300); await report('silent');
// 4) كيبورد بيركّب الكلمة كلها وما بيحدّث الخانة لحد ما تخلص (اللي عند الزبون): بس compositionupdate فيها الكلمة
await inp.fill(''); await p.waitForTimeout(150);
await inp.click();
await inp.evaluate((el: HTMLInputElement) => {
  el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
  el.dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true, data: 'رن' }));
});
await p.waitForTimeout(300); await report('stale');
const stale = await p.locator('.picker-list li').allInnerTexts();
if (!stale.some((x) => x.startsWith('رنا')) || stale.some((x) => x.startsWith('علي'))) { console.log('FAIL stale picker'); process.exitCode = 1; }
await inp.evaluate((el: HTMLInputElement) => el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'رن' })));
// خانة البحث بشاشة الزباين (SearchBox): نفس الشي
await p.setViewportSize({ width: 390, height: 844 });
await p.locator('.mobile-bar .menu').click();
await p.locator('.sidebar nav button', { hasText: 'العملاء' }).first().click();
await p.waitForTimeout(500);
const sb = p.locator('.content input.search').first();
await sb.click();
await sb.evaluate((el: HTMLInputElement) => {
  el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
  el.dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true, data: 'ر' }));
});
await p.waitForTimeout(400);
const txt = (await p.locator('.content table').allInnerTexts().catch(() => [])).join(' ') || (await p.locator('.content').innerText());
console.log('search stale', txt.includes('رنا'), txt.includes('علي'));
if (!txt.includes('رنا') || txt.includes('علي')) { console.log('FAIL stale search'); process.exitCode = 1; }
await p.screenshot({ path: `${S}/picker-mobile.png` });
await b.close();
