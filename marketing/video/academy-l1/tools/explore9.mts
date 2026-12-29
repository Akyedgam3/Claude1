import { openTraining, createCompany, nav } from './lib.mts';
const O = process.argv[2];
const { b, p } = await openTraining('a1d0e0000009');
await createCompany(p, { demo: true });
for (const [n, s] of [['المصاريف الثابتة', 'e1'], ['يومية الصندوق', 'e2']]) {
  await nav(p, n); await p.waitForTimeout(700);
  await p.screenshot({ path: `${O}/${s}.png` });
  console.log(n, JSON.stringify(await p.locator('main button, main label, main th').allInnerTexts()).slice(0, 900));
}
await nav(p, 'الصندوق'); await p.waitForTimeout(500);
await p.getByRole('button', { name: /تصفير الصندوق \/ تحويل/ }).click(); await p.waitForTimeout(700);
await p.screenshot({ path: `${O}/e3.png` });
console.log(JSON.stringify(await p.locator('.modal label, .modal button').allInnerTexts()));
await p.keyboard.press('Escape'); await p.waitForTimeout(300);
if (await p.locator('.modal').isVisible()) await p.locator('.modal header button').first().click();
await p.getByRole('button', { name: /صرف عملة/ }).click(); await p.waitForTimeout(700);
await p.screenshot({ path: `${O}/e4.png` });
console.log(JSON.stringify(await p.locator('.modal label, .modal button').allInnerTexts()));
await b.close();
