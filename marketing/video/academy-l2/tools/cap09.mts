import { openTraining, createCompany, nav, Shooter } from './lib.mts';
const { b, p } = await openTraining('a1d0e0000209');
const S = new Shooter(p, process.argv[2]);
await createCompany(p, { demo: true });
const side = (t: string) => p.locator('.sidebar').getByText(t, { exact: true });
const tab = (t: string) => p.locator('main').getByRole('button', { name: t, exact: true }).first();
const sec = (t: string) => p.locator('main section, main .card').filter({ hasText: t }).first();
await nav(p, 'التقارير'); await p.waitForTimeout(600);
await tab('الأرباح والخسائر').click(); await p.waitForTimeout(900);
const rows = (t: string) => p.locator('main tr, main .row-between, main li').filter({ hasText: t }).first();
await S.shot('pl', { side: side('التقارير'), tab: tab('الأرباح والخسائر'), stats: 'main .stats', period: p.locator('main .field', { hasText: 'من' }).first().locator('..'), rev: p.locator('main table').first(), exp: p.locator('main table').nth(1), cogs: rows('تكلفة البضاعة'), net: p.locator('main .stat', { hasText: 'صافي' }).first() });
await tab('الميزانية').click(); await p.waitForTimeout(900);
await S.shot('bs', { tab: tab('الميزانية'), stats: 'main .stats', ok: p.locator('main .stat', { hasText: 'التوازن' }).first(), assets: p.locator('main table').first(), liab: p.locator('main table').nth(1), cash: p.locator('main tr', { hasText: 'الصندوق' }).first(), stock: p.locator('main tr', { hasText: 'المخزون' }).first(), cust: p.locator('main tr', { hasText: 'العملاء' }).first() });
const acc = p.locator('main .clickable, main tr.clickable').filter({ hasText: 'الصندوق' }).first();
if (await acc.count()) { await acc.click(); await p.waitForTimeout(900); await S.shot('bsAcc', { table: 'main table, .modal table' }); await p.keyboard.press('Escape'); await p.waitForTimeout(400); }
await nav(p, 'التقارير'); await p.waitForTimeout(500);
await tab('ميزان المراجعة').click(); await p.waitForTimeout(900);
await S.shot('tb', { tab: tab('ميزان المراجعة'), table: 'main table' });
await b.close();
