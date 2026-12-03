// node render.mjs <builtdir> <outdir>: مجلد لكل وكيل فيه 5 بوسترات PNG
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire('/workspace/Claude1/package.json');
const { chromium } = require('@playwright/test');
const [dir, out] = process.argv.slice(2);
const agents = JSON.parse(fs.readFileSync(dir + '/agents.json', 'utf8'));
const names = ['1-الوكيل المعتمد', '2-ميزات البرنامج', '3-جرّب 7 أيام ببلاش', '4-كشف الحساب', '5-الكمبيوتر والجوال'];
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1080, height: 1350 } });
p.on('pageerror', (e) => console.log('ERR', e.message));
for (const a of agents) {
  fs.mkdirSync(`${out}/${a.dir}`, { recursive: true });
  for (let n = 1; n <= 5; n++) {
    await p.goto(`file://${dir}/index.html?n=${n}&a=${encodeURIComponent(JSON.stringify(a))}`);
    await p.waitForFunction(() => window.READY === true);
    await p.screenshot({ path: `${out}/${a.dir}/${names[n - 1]}.png` });
  }
}
await b.close();
console.log('ok');
