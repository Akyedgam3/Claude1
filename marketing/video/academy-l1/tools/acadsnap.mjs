// صور صفحة الدورات (اللوحة المحلية على 8789 والموقع على 8796)
import { chromium } from 'playwright';
const out = process.argv[2];
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
for (const [w, h, tag] of [[1440, 900, 'd'], [390, 844, 'm']]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: tag === 'm' ? 2 : 1 });
  await ctx.addInitScript(() => { window.WAZN_PANEL = 'http://127.0.0.1:8789'; localStorage.setItem('wazn.siteLang', 'ar'); });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8796/academy.html');
  await p.waitForSelector('#google', { timeout: 15000 });
  await p.waitForTimeout(1800);
  if (tag === 'd') { await p.mouse.move(1100, 300); await p.waitForTimeout(700); }
  await p.screenshot({ path: `${out}/acad-${tag}.png` });
  if (tag === 'd') {
    await p.click('[data-v=register]'); await p.waitForTimeout(500);
    await p.mouse.move(600, 780); await p.waitForTimeout(500);
    await p.evaluate(() => scrollTo(0, 260)); await p.waitForTimeout(300);
    await p.screenshot({ path: `${out}/acad-d-reg.png` });
  }
}
await b.close();
