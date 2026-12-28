// تصوير شاشات الجوال الحقيقية: لقطة عادية (844) + شريط طويل للمحتوى + مربعات العناصر (boxes.json)
import fs from 'node:fs';
import { open, top, menu, outline } from './_adx_setup.mts';
const OUT = process.argv[2]!;
const MODE = process.argv[3] || 'lite';
const { b, p } = await open({ cur: 'SYP', name: 'دكانة أبو خالد', lite: MODE === 'lite' });
await p.waitForTimeout(2500);
const boxes: Record<string, any> = {};
const wait = (ms: number) => p.waitForTimeout(ms);
const shot = async (n: string) => { await wait(650); await p.screenshot({ path: `${OUT}/${n}.png` }); console.log('shot', n); };
// spec: "selector" أو "selector@@نص" (فلترة بالنص) أو "A >> B" (B جوّا A)
const rects = (spec: Record<string, string>, offY = 0) => p.evaluate(`(() => {
  const spec = ${JSON.stringify(spec)}; const out = {};
  function pick(root, s) { const [sel, txt] = s.split('@@'); let els = Array.from(root.querySelectorAll(sel.trim())); if (txt) els = els.filter((e) => (e.textContent || '').includes(txt.trim())); return els; }
  for (const k in spec) {
    const parts = spec[k].split('>>'); let els = pick(document, parts[0]);
    for (let i = 1; i < parts.length; i++) els = els.flatMap((e) => pick(e, parts[i]));
    out[k] = els.map((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { x: +r.left.toFixed(2), y: +(r.top - ${offY}).toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2), r: parseFloat(cs.borderTopLeftRadius) || 0, t: (el.textContent || '').trim().slice(0, 48) }; });
  }
  return out; })()`) as Promise<Record<string, any[]>>;
const navVis = (v: string) => p.evaluate(`(() => { const n = document.querySelector('.bottom-nav'); if (n) n.style.visibility = '${v}'; })()`);
async function strip(name: string, spec: Record<string, string>, cap = 2600) {
  await top(p);
  const h = (await p.evaluate(`document.querySelector('.content').scrollHeight`)) as number;
  const H = Math.min(h, cap);
  await navVis('hidden');
  await p.setViewportSize({ width: 390, height: 66 + H });
  await wait(800); await top(p); await wait(200);
  await p.screenshot({ path: `${OUT}/${name}-tall.png` });
  boxes[name] = { H, full: h, ...(await rects(spec, 66)) };
  await p.setViewportSize({ width: 390, height: 844 });
  await navVis(''); await wait(500); await top(p);
  console.log('strip', name, H, '/', h);
}
const safe = async (n: string, fn: () => Promise<void>) => { try { await fn(); } catch (e) { console.log('FAIL', n, (e as Error).message.split('\n')[0]); } };
const HOME = { hero: '.activity-hero', qa: '.quick-actions button', stat: '.stats .stat', dp: '.daily-profit', dpnet: '.dp-net', dpkv: '.dp-kv', low: 'section.card@@نواقص', lowrow: 'section.card@@نواقص >> tr' };


async function sidebar(name: string) {
  await p.locator('.mobile-bar .menu').click(); await wait(600);
  const h = (await p.evaluate(`document.querySelector('.sidebar nav').scrollHeight + document.querySelector('.sidebar nav').getBoundingClientRect().top`)) as number;
  await p.setViewportSize({ width: 390, height: Math.ceil(h) + 40 }); await wait(700);
  await p.locator('.sidebar').screenshot({ path: `${OUT}/${name}.png` });
  boxes[name] = await rects({ btn: '.sidebar nav button', side: '.sidebar' });
  await p.setViewportSize({ width: 390, height: 844 }); await wait(400);
  await p.keyboard.press('Escape'); await p.mouse.click(30, 400); await wait(500);
  console.log('sidebar', name, h);
}
if (MODE !== 'lite') { await sidebar('menu-full'); fs.writeFileSync(`${OUT}/boxes-full.json`, JSON.stringify(boxes, null, 1)); await b.close(); process.exit(0); }
await p.evaluate(() => (window as any).mizan.invoke('company:call', 'importParties', [[
  { name: 'أبو سمير', kind: 'customer', phone: '0933 111 222', balance: 12500000 },
  { name: 'أم علي', kind: 'customer', phone: '0944 222 333', balance: 4850000 },
  { name: 'محل الأمانة', kind: 'customer', phone: '0955 333 444', balance: 23000000 },
  { name: 'أبو جميل', kind: 'customer', phone: '0966 444 555', balance: 1725000 },
  { name: 'سامر الحلبي', kind: 'customer', phone: '0988 555 666', balance: 6400000 },
], '2026-12-14']));
await p.waitForTimeout(1500);
await top(p); await shot('home'); boxes.home = await rects({ qa: '.quick-actions button', hero: '.activity-hero' });
boxes.chrome = await rects({ bar: '.mobile-bar', nav: '.bottom-nav', content: '.content' });
await sidebar('menu-lite');
await safe('debts', async () => { await p.locator('.bottom-nav button', { hasText: 'الديون' }).click(); await wait(900); await top(p); await shot('debts'); await strip('debts', { stat: '.debt-stats .stat', row: 'table.debt-table tr.clickable', debit: 'table.debt-table .debit', tools: '.debt-toolbar', intro: '.page-intro' }, 2000); });
await safe('pos', async () => {
  await p.locator('.bottom-nav button', { hasText: 'البيع' }).click(); await wait(900);
  await shot('pos0'); boxes.pos0 = await rects({ tile: '.pos-item' });
  const tiles = p.locator('.pos-item');
  await tiles.nth(0).click(); await shot('pos1');
  await tiles.nth(2).click(); await shot('pos2');
  boxes.pos2 = await rects({ tile: '.pos-item', bar: 'button@@عرض السلة والدفع' });
  await p.getByText('عرض السلة والدفع').click(); await wait(500);
  await shot('cart'); boxes.cart = await rects({ pay: '.pos-pay button', grand: 'strong.grand', card: '.pos-cart' });
  await p.getByRole('button', { name: 'دفع نقداً' }).click(); await wait(1500);
  await shot('paid');
});
await safe('cash', async () => { await menu(p, 'الصندوق'); await shot('cash'); await strip('cash', { card: '.cash-card', stat: '.stats .stat', head: '.cash-head', row: 'table.statement tbody tr' }, 2100); });
await safe('stmt', async () => {
  await menu(p, 'كشف الحساب'); await wait(800); await shot('stmt0');
  await p.locator('.statement-target input').click(); await p.keyboard.type('أبو سمير'); await wait(500); await p.keyboard.press('Enter'); await wait(1200); await top(p);
  await shot('stmt');
  await strip('stmt', { stat: '.stats .stat', wa: 'button.whatsapp', table: '.print-area', target: '.statement-target' }, 1300);
});
fs.writeFileSync(`${OUT}/boxes.json`, JSON.stringify(boxes, null, 1));
await b.close(); console.log('ok');
