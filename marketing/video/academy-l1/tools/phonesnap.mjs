import { chromium } from 'playwright';
const out = process.argv[2];
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
for (const [w, h, tag] of [[1440, 900, 'd'], [390, 844, 'm']]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => localStorage.setItem('wazn.siteLang', 'ar'));
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8796/index.html#devices'); await p.waitForTimeout(400);
  const el = p.locator('#devices .devs');
  await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(1200);
  await el.screenshot({ path: `${out}/phone-${tag}.png` });
  if (tag === 'd') { await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(500); await p.locator('.hero-vis').screenshot({ path: `${out}/phone-hero.png` }); }
}
await b.close();
