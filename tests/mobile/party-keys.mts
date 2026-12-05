// خانة الاسم بـ«إضافة عميل» عالجوال: مسافة وحذف (كيبورد سامسونج بيبعتهن كبسات، والحروف كتابة أو تركيب)
// npx tsx tests/mobile/party-keys.mts (www على 8790)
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
await p.locator('.mobile-bar .menu').click();
await p.locator('.sidebar nav button', { hasText: 'العملاء' }).first().click();
await p.waitForTimeout(500);
await p.getByRole('button', { name: /إضافة|جديد/ }).first().click();
await p.waitForTimeout(400);
const inp = p.locator('.modal input').first();
const cdp = await ctx.newCDPSession(p);
await inp.click();
let fail = false;
const check = async (tag: string, want: string) => { await p.waitForTimeout(250); const v = await inp.inputValue(); console.log(tag, JSON.stringify(v)); if (v !== want) fail = true; };
// أ) كتابة عادية
await cdp.send('Input.insertText', { text: 'محمد' }); await p.keyboard.press('Space'); await cdp.send('Input.insertText', { text: 'علي' });
await check('typed', 'محمد علي');
await p.keyboard.press('Backspace'); await check('bs1', 'محمد عل');
await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace'); await check('bs3', 'محمد ');
// ب) تركيب (اقتراحات) وبعدين مسافة وحذف
await cdp.send('Input.imeSetComposition', { text: 'سا', selectionStart: 2, selectionEnd: 2 });
await cdp.send('Input.imeSetComposition', { text: 'سامر', selectionStart: 4, selectionEnd: 4 });
await p.waitForTimeout(250);
await cdp.send('Input.imeSetComposition', { text: 'سام', selectionStart: 3, selectionEnd: 3 }); // حذف وهي عم تتركّب
await check('ime-del', 'محمد سام');
await cdp.send('Input.insertText', { text: 'سام' }); await p.keyboard.press('Space');
await check('ime-commit', 'محمد سام ');
for (let i = 0; i < 4; i++) await p.keyboard.press('Backspace');
await check('bs-after', 'محمد ');
// ج) كبسات بتوصل بس ما بتعمل شي لحالها (سامسونج): لازم تنعمل
const dead = (key: string, keyCode: number) => inp.evaluate((el, [key, keyCode]) => { el.dispatchEvent(new KeyboardEvent('keydown', { key: key as string, keyCode: keyCode as number, bubbles: true })); el.dispatchEvent(new KeyboardEvent('keyup', { key: key as string, keyCode: keyCode as number, bubbles: true })); }, [key, keyCode] as const);
await cdp.send('Input.insertText', { text: 'عمران' }); await dead(' ', 32); await cdp.send('Input.insertText', { text: 'و' });
await check('dead-space', 'محمد عمران و');
await dead('Backspace', 8); await dead('Backspace', 8);
await check('dead-bs', 'محمد عمران');
await b.close();
console.log(fail ? 'FAIL' : 'OK');
if (fail) process.exitCode = 1;
