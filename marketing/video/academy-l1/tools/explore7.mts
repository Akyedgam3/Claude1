import { openTraining, createCompany, nav } from './lib.mts';
const O = process.argv[2];
const { b, p } = await openTraining('a1d0e0000007');
await createCompany(p, { demo: true });
await nav(p, 'فاتورة شراء'); await p.waitForTimeout(600);
await p.screenshot({ path: `${O}/b1.png` });
console.log(JSON.stringify(await p.locator('main input, main select').evaluateAll(es => es.map(e => (e as any).placeholder || e.tagName))));
console.log(JSON.stringify(await p.locator('main button, .content button, main label').allInnerTexts()));
await b.close();
