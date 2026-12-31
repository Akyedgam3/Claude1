import { openTraining, createCompany, nav } from './lib.mts';
const { b, p } = await openTraining('a1d0e0000201');
await createCompany(p, { demo: true });
const out = process.argv[2];
const list = process.argv.slice(3);
for (const s of list) {
  await nav(p, s).catch((e) => console.log('nav fail', s));
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}/${s.replace(/\s+/g, '_')}.png` });
  console.log(s, JSON.stringify((await p.locator('main button').allInnerTexts()).filter(Boolean).slice(0, 40)));
}
await b.close();
