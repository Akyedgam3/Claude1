// شاشة التنبيهات + مربعات بطاقات التنبيه
import fs from 'node:fs';
import { open, menu } from './_adx_setup.mts';
const OUT = process.argv[2]!;
const { b, p } = await open({ cur: 'SYP', name: 'ماركت الخير' });
await p.evaluate(`(async () => {
  const { state } = await window.mizan.invoke('company:state');
  for (const it of Object.values(state.items)) if (/رز|سكر|زيت/.test(it.name)) await window.mizan.invoke('company:call', 'saveItem', [{ ...it, minStock: 60 }]);
})()`);
await p.waitForTimeout(800);
await menu(p, 'التنبيهات'); await p.waitForTimeout(800);
await p.screenshot({ path: `${OUT}/alerts.png` });
const boxes = await p.evaluate(`(() => Array.from(document.querySelectorAll('article.alert-card')).map((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, t: (el.textContent || '').trim().slice(0, 60) }; }))()`);
fs.writeFileSync(`${OUT}/alerts.json`, JSON.stringify(boxes, null, 1));
console.log(JSON.stringify(boxes));
await b.close();
