import { openTraining, createCompany, nav } from './lib.mts';
const O = process.argv[2];
const { b, p } = await openTraining('a1d0e0000010');
await createCompany(p, { demo: true });
for (const [n, s] of [['التقارير', 'r1'], ['الجرد وعمليات المخزون', 'r2'], ['لوحة الإدارة', 'r3'], ['التنبيهات', 'r4'], ['الإعدادات', 'r5']]) {
  await nav(p, n); await p.waitForTimeout(900);
  await p.screenshot({ path: `${O}/${s}.png` });
  console.log(n, JSON.stringify(await p.locator('main button, main [role=tab], main .tab').allInnerTexts()).slice(0, 1200));
}
await b.close();
