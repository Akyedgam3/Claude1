import { openTraining, createCompany, nav, Shooter } from './lib.mts';
const { b, p } = await openTraining('a1d0e0000108');
const S = new Shooter(p, process.argv[2]);
await createCompany(p, { demo: true });
const btn = (n: string | RegExp) => typeof n === 'string' ? p.locator('main').getByRole('button', { name: n, exact: true }) : p.locator('main').getByRole('button', { name: n });
const side = (t: string) => p.locator('.sidebar').getByText(t, { exact: true });
for (const it of ['شاي أسود', 'مسحوق غسيل']) {
  await nav(p, 'المواد'); await p.waitForTimeout(500);
  await p.locator('tbody tr', { hasText: it }).first().click(); await p.waitForTimeout(700);
  const m = p.locator('.modal');
  if (!(await m.isVisible())) { await p.locator('tbody tr', { hasText: it }).first().getByRole('button').first().click(); await p.waitForTimeout(700); }
  await m.getByText('الأسعار والوحدات', { exact: true }).click(); await p.waitForTimeout(400);
  await m.locator('xpath=.//*[normalize-space(text())="الحد الأدنى للتنبيه"]/following::input[1]').first().fill('40');
  await m.getByRole('button', { name: 'حفظ', exact: true }).click(); await p.waitForTimeout(700);
}
await nav(p, 'التقارير'); await p.waitForTimeout(800);
await S.shot('rep0', { side: side('التقارير'), tabs: btn('الأرباح والخسائر').locator('..'), day: btn('إغلاق اليوم'), pl: btn('الأرباح والخسائر'), stock: btn('المخزون'), main: 'main' });
await btn('الأرباح والخسائر').click(); await p.waitForTimeout(800);
await S.shot('pl', { tab: btn('الأرباح والخسائر'), table: 'main table' });
await btn('المخزون').click(); await p.waitForTimeout(800);
await S.shot('stock', { tab: btn('المخزون'), table: 'main table', low: p.locator('main tr', { hasText: /ناقص|تحت الحد|خلص/ }).first() });
await nav(p, 'الجرد وعمليات المخزون'); await p.waitForTimeout(500);
await btn('طلبية النواقص').click(); await p.waitForTimeout(800);
console.log(JSON.stringify(await p.locator('main button').allInnerTexts()));
await S.shot('reorder', { side: side('الجرد وعمليات المخزون'), tab: btn('طلبية النواقص'), wa: btn(/واتساب/).first(), buy: btn(/فاتورة شراء/).first(), body: 'main' });
await nav(p, 'لوحة الإدارة'); await p.waitForTimeout(900);
await S.shot('mgmt', { side: side('لوحة الإدارة'), kpis: p.getByText('صافي المبيعات').first().locator('xpath=ancestor::*[3]'), periods: btn('هالشهر') });
await p.mouse.move(700, 500); await p.mouse.wheel(0, 900); await p.waitForTimeout(600);
await S.shot('mgmt2', {});
await p.locator('.sidebar button', { hasText: 'التنبيهات' }).first().click(); await p.waitForTimeout(800);
await S.shot('alerts', { side: p.locator('.sidebar button', { hasText: 'التنبيهات' }).first(), main: 'main', first: p.locator('main .alert, main li, main .card').first() });
await nav(p, 'الإعدادات'); await p.waitForTimeout(600);
await btn('النسخ الاحتياطي').click(); await p.waitForTimeout(900);
console.log(JSON.stringify(await p.locator('main button, main label').allInnerTexts()).slice(0, 1500));
await S.shot('backup', { side: side('الإعدادات'), tab: btn('النسخ الاحتياطي'), now: btn(/نسخة احتياطية الآن/).first(), body: 'main' });
await b.close();
