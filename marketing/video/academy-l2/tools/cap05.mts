import { openTraining, createCompany, nav, Shooter } from './lib.mts';
const { b, p } = await openTraining('a1d0e0000205');
const S = new Shooter(p, process.argv[2]);
await createCompany(p, { demo: true });
const side = (t: string) => p.locator('.sidebar').getByText(t, { exact: true });
const btn = (n: string | RegExp) => p.getByRole('button', { name: n });
const pick = async (loc: any, q: string) => { await loc.click(); await loc.pressSequentially(q, { delay: 60 }); await p.waitForTimeout(700); await p.keyboard.press('Enter'); await p.waitForTimeout(500); };
const toEnd = async () => { await p.mouse.move(700, 500); await p.mouse.wheel(0, 1500); await p.waitForTimeout(500); };
const toTop = async () => { await p.mouse.move(700, 400); await p.mouse.wheel(0, -3000); await p.waitForTimeout(400); };
const party = () => p.getByPlaceholder(/زبون نقدي/).first();
const search = () => p.getByPlaceholder('ابحث عن مادة...').first();
// a sale to work on
await nav(p, 'فاتورة مبيع');
await pick(party(), 'م'); await pick(search(), 'زي'); await p.keyboard.type('3'); await p.waitForTimeout(300);
await toEnd(); await btn(/حفظ الفاتورة/).click(); await p.waitForTimeout(1500);
await p.keyboard.press('Escape'); await p.waitForTimeout(500);
// sale return
await nav(p, 'فاتورة مبيع'); await toTop();
await S.shot('sale', { ret: btn('مرتجع مبيع') });
await btn('مرتجع مبيع').click(); await p.waitForTimeout(800);
await pick(party(), 'م'); await pick(search(), 'زي'); await p.keyboard.type('1'); await p.waitForTimeout(300);
await S.shot('ret', { party: party(), lines: 'main table.lines' });
await toEnd();
await S.shot('retPay', { pay: btn(/الصندوق/).first().locator('..'), save: btn(/حفظ/).first() });
await btn(/حفظ الفاتورة/).click(); await p.waitForTimeout(1500);
await p.keyboard.press('Escape'); await p.waitForTimeout(500);
// POS exchange
await nav(p, 'نقطة البيع'); await p.waitForTimeout(800);
await p.locator('[data-ret-mode]').click(); await p.waitForTimeout(400);
await S.shot('pos', { ret: '[data-ret-mode]' });
await p.locator('[data-ret-mode]').click(); await p.waitForTimeout(300);
// purchase return
await nav(p, 'فاتورة شراء'); await toTop();
await S.shot('pur', { ret: btn('مرتجع شراء') });
// edit
await nav(p, 'سجل الفواتير'); await p.waitForTimeout(700);
await S.shot('log', { side: side('سجل الفواتير'), row: p.locator('main tbody tr').filter({ hasNotText: 'مرتجع' }).first() });
await p.locator('main tbody tr').filter({ hasNotText: 'مرتجع' }).first().click(); await p.waitForTimeout(1200);
const more = btn('المزيد'); if (await more.count()) { await more.first().click(); await p.waitForTimeout(600); }
await S.shot('view', { edit: btn('تعديل').first(), del: p.getByText('حذف الفاتورة').first() });
await p.keyboard.press('Escape'); await p.waitForTimeout(300);
await btn('تعديل').first().click(); await p.waitForTimeout(1200);
const q = p.locator('main table.lines tbody tr').first().locator('input').first();
await q.fill('4'); await p.waitForTimeout(400);
await S.shot('edit', { line: p.locator('main table.lines tbody tr').first(), qty: q });
await toEnd(); await btn(/حفظ/).first().click(); await p.waitForTimeout(1500);
await p.keyboard.press('Escape'); await p.waitForTimeout(500);
// void
await nav(p, 'سجل الفواتير'); await p.waitForTimeout(700);
await p.locator('main tbody tr').filter({ hasNotText: 'مرتجع' }).first().click(); await p.waitForTimeout(1200);
if (await more.count()) { await more.first().click(); await p.waitForTimeout(600); }
await p.getByText('حذف الفاتورة').first().click(); await p.waitForTimeout(800);
await S.shot('voidAsk', { confirm: btn('تأكيد الحذف').first() });
await btn('تأكيد الحذف').first().click(); await p.waitForTimeout(1500);
await p.keyboard.press('Escape'); await p.waitForTimeout(500);
await nav(p, 'سجل الفواتير'); await p.waitForTimeout(700);
await S.shot('log2', { voided: btn(/الملغاة/).first(), drafts: btn(/المسودات/).first() });
await btn(/الملغاة/).first().click(); await p.waitForTimeout(700);
await S.shot('voided', { table: 'main table', row: p.locator('main tbody tr').first() });
// draft
await nav(p, 'فاتورة مبيع');
await pick(search(), 'سك'); await p.keyboard.type('2'); await p.waitForTimeout(300);
await toEnd();
await S.shot('draft', { draft: btn(/حفظ كمسودة/), save: btn(/حفظ الفاتورة/) });
await btn(/حفظ كمسودة/).click(); await p.waitForTimeout(1200);
await p.keyboard.press('Escape'); await p.waitForTimeout(400);
await nav(p, 'سجل الفواتير'); await p.waitForTimeout(700);
await btn(/المسودات/).first().click(); await p.waitForTimeout(700);
await S.shot('drafts', { tab: btn(/المسودات/).first(), row: p.locator('main tbody tr').first() });
await p.locator('main tbody tr').first().locator('button').first().click().catch(() => {}); await p.waitForTimeout(1200);
await S.shot('draftOpen', { note: p.getByText(/عم تشتغل على/).first() });
await b.close();
