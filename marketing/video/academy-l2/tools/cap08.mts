import { openTraining, createCompany, nav, Shooter } from './lib.mts';
const { b, p } = await openTraining('a1d0e0000208');
const S = new Shooter(p, process.argv[2]);
await createCompany(p, { demo: true });
const side = (t: string) => p.locator('.sidebar').getByText(t, { exact: true });
const btn = (n: string | RegExp) => p.getByRole('button', { name: n });
const closeAll = async () => { for (let i = 0; i < 3 && await p.locator('.modal').count(); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); } };
const pick = async (loc: any, q: string) => { await loc.click(); await loc.pressSequentially(q, { delay: 60 }); await p.waitForTimeout(700); await p.keyboard.press('Enter'); await p.waitForTimeout(600); };
const toEnd = async () => { await p.mouse.move(700, 500); await p.mouse.wheel(0, 1500); await p.waitForTimeout(500); };
// a couple of credit sales so the statement has content
for (const q of ['3', '5']) {
  await nav(p, 'فاتورة مبيع');
  await pick(p.getByPlaceholder(/زبون نقدي/).first(), 'م');
  await pick(p.getByPlaceholder('ابحث عن مادة...').first(), 'زي'); await p.keyboard.type(q); await p.waitForTimeout(300);
  await toEnd(); await btn(/دين عليه/).first().click(); await p.waitForTimeout(300);
  await btn(/حفظ الفاتورة/).click(); await p.waitForTimeout(1500); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
}
await nav(p, 'كشف الحساب'); await p.waitForTimeout(600);
const who = p.getByPlaceholder('اكتب الاسم...').first();
await pick(who, 'ميني');
await p.locator('.period-picker button', { hasText: 'السنة' }).first().click().catch(() => {}); await p.waitForTimeout(600);
const tb = p.locator('main .toolbar').filter({ hasText: 'تفاصيل المواد' }).first();
await S.shot('st', { side: side('كشف الحساب'), who, period: '.period-picker', stats: 'main .stats', table: 'main table', hide: tb.locator('label', { hasText: 'خبّي' }), items: tb.locator('label', { hasText: 'تفاصيل المواد' }), open: btn('الفواتير غير المسددة بس'), wa: tb.getByRole('button', { name: /واتساب/ }), print: tb.getByRole('button', { name: /طباعة/ }).first(), pdf: tb.getByRole('button', { name: /PDF/ }).first(), row: p.locator('main tbody tr.clickable, main tbody tr').nth(1) });
await p.locator('[data-show-items]').check(); await p.waitForTimeout(600);
await S.shot('stItems', { table: 'main table', items: p.locator('main tr.st-items').first() });
await p.locator('[data-show-items]').uncheck(); await p.waitForTimeout(300);
await btn('الفواتير غير المسددة بس').click(); await p.waitForTimeout(700);
await S.shot('stOpen', { open: btn('الفواتير غير المسددة بس'), table: 'main table' });
await nav(p, 'التقارير'); await p.waitForTimeout(600);
const at = p.locator('main').getByRole('button', { name: 'أعمار الديون', exact: true }).first();
await at.click(); await p.waitForTimeout(800);
await S.shot('aging', { side: side('التقارير'), tab: at, table: 'main table' });
await nav(p, 'العملاء والموردون'); await p.waitForTimeout(600);
await p.locator('main tbody tr', { hasText: 'ميني' }).first().click(); await p.waitForTimeout(600);
await p.locator('main').getByRole('button', { name: 'تعديل', exact: true }).first().click(); await p.waitForTimeout(800);
const pd = p.locator('.modal .field', { hasText: 'مهلة الدفع' }).first();
if (await pd.count()) { await pd.evaluate((e) => e.scrollIntoView({ block: 'center' })); await pd.locator('input').fill('15'); await p.waitForTimeout(300); }
await S.shot('payDays', { field: pd, modal: '.modal' });
await closeAll();
await nav(p, 'الديون'); await p.waitForTimeout(600);
await S.shot('debts', { side: side('الديون'), collect: btn(/المطالبة الجماعية/) });
await btn(/المطالبة الجماعية/).click(); await p.waitForTimeout(800);
await p.locator('.modal').getByRole('button', { name: /كل اللي إلنا/ }).click(); await p.waitForTimeout(600);
await S.shot('collect', { modal: '.modal', all: p.locator('.modal').getByRole('button', { name: /كل اللي إلنا/ }), start: p.locator('.modal').getByRole('button', { name: /ابدأ|التالي/ }).first() });
await b.close();
