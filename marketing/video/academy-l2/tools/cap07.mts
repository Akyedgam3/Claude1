import { openTraining, createCompany, nav, Shooter } from './lib.mts';
const { b, p } = await openTraining('a1d0e0000207');
const S = new Shooter(p, process.argv[2]);
await createCompany(p, { demo: true });
const side = (t: string) => p.locator('.sidebar').getByText(t, { exact: true });
const btn = (n: string | RegExp) => p.getByRole('button', { name: n });
const mf = (t: string) => p.locator('.modal .field', { hasText: t }).first();
const modal = () => p.locator('.modal').last();
const closeAll = async () => { for (let i = 0; i < 3 && await p.locator('.modal').count(); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); } };
await nav(p, 'الشركاء والموظفين'); await p.waitForTimeout(700);
const ptab = p.locator('main').getByRole('button', { name: 'الشركاء والمساهمين', exact: true }).first();
if (await ptab.count()) { await ptab.click(); await p.waitForTimeout(500); }
await S.shot('partners0', { side: side('الشركاء والموظفين'), tab: ptab, add: btn(/شريك جديد/) });
const addPartner = async (name: string, pct: string, cap: string, shot?: string) => {
  await btn(/شريك جديد/).click(); await p.waitForTimeout(600);
  await mf('الاسم').locator('input').fill(name);
  await mf('نسبة الأرباح').locator('input').fill(pct);
  await mf('رأس المال').locator('input').fill(cap);
  if (shot) await S.shot(shot, { modal: modal(), name: mf('الاسم'), pct: mf('نسبة الأرباح'), cap: mf('رأس المال'), box: mf('انحط بالصندوق'), save: modal().locator('button.primary') });
  await modal().locator('button.primary').click(); await p.waitForTimeout(1000); await closeAll();
};
await addPartner('أبو خالد', '60', '30000000', 'newPartner');
await addPartner('أبو سمير', '40', '20000000');
const row = p.locator('main tbody tr', { hasText: 'أبو خالد' }).first();
await S.shot('partners', { table: 'main table', row, dep: row.getByRole('button', { name: 'إيداع' }), wp: row.getByRole('button', { name: 'سحب أرباح' }), wc: row.getByRole('button', { name: 'سحب رأس مال' }), dist: btn(/توزيع أرباح الفترة/) });
await row.getByRole('button', { name: 'إيداع' }).click(); await p.waitForTimeout(600);
await mf('المبلغ').locator('input').fill('5000000');
await S.shot('deposit', { modal: modal(), kind: mf('الحركة'), amount: mf('المبلغ'), box: mf('انحط بالصندوق'), save: modal().locator('button.primary') });
await modal().locator('button.primary').click(); await p.waitForTimeout(1000); await closeAll();
await row.getByRole('button', { name: 'سحب أرباح' }).click(); await p.waitForTimeout(600);
await mf('المبلغ').locator('input').fill('500000');
const kinds = await mf('الحركة').locator('option').allInnerTexts(); console.log(JSON.stringify(kinds));
await S.shot('withdraw', { modal: modal(), kind: mf('الحركة'), amount: mf('المبلغ'), box: mf('طلع من الصندوق'), save: modal().locator('button.primary') });
await modal().locator('button.primary').click(); await p.waitForTimeout(1000); await closeAll();
if (await btn(/توزيع أرباح الفترة/).count()) {
  await btn(/توزيع أرباح الفترة/).click(); await p.waitForTimeout(700);
  await S.shot('dist', { modal: modal() });
  await closeAll();
}
await row.click(); await p.waitForTimeout(800);
await S.shot('card', { modal: modal(), table: modal().locator('table').last() });
await closeAll();
await S.shot('partners2', { table: 'main table', row });
await b.close();
