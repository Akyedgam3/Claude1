import { chromium } from 'playwright';
const [, , out, ...pages] = process.argv;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
for (const [w, h, tag] of [[1440, 900, 'd'], [390, 844, 'm']]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  for (const pg of pages) {
    await p.goto(`http://127.0.0.1:8796/${pg}`); await p.evaluate(() => localStorage.setItem('wazn.siteLang', 'ar'));
    await p.goto(`http://127.0.0.1:8796/${pg}`); await p.waitForTimeout(800);
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await p.screenshot({ path: `${out}/${tag}-${pg.replace(/\W/g, '_') || 'index'}.png`, fullPage: tag === 'd' ? false : false });
    await p.screenshot({ path: `${out}/${tag}-${pg.replace(/\W/g, '_') || 'index'}-full.jpg`, fullPage: true, quality: 50, type: 'jpeg' });
  }
}
await b.close();
