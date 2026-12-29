import { openTraining, createCompany, nav } from './lib.mts';
const O = process.argv[2];
const { b, p } = await openTraining('a1d0e0000008');
await createCompany(p, { demo: true });
for (const [n, s] of [['العملاء والموردون', 'c1'], ['الديون', 'c2'], ['سندات القبض والدفع', 'c3'], ['كشف الحساب', 'c4']]) {
  await nav(p, n); await p.waitForTimeout(700);
  await p.screenshot({ path: `${O}/${s}.png` });
  console.log(n, JSON.stringify(await p.locator('main button, main label').allInnerTexts()).slice(0, 900));
}
await nav(p, 'العملاء والموردون'); await p.waitForTimeout(500);
await p.locator('main button').filter({ hasText: /جديد|إضافة|\+/ }).first().click(); await p.waitForTimeout(700);
await p.screenshot({ path: `${O}/c5.png` });
console.log(JSON.stringify(await p.locator('.modal label').allInnerTexts()));
await b.close();
