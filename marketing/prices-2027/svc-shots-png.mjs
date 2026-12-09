import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const b = await chromium.launch({ executablePath: process.env.PW_EXE ?? '/opt/pw-browsers/chromium', args: ['--allow-file-access-from-files', '--no-sandbox'] });
for (let i = 1; i <= 5; i++) {
  const p = await b.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 2 });
  await p.goto(`file://${here}/svc-g${i}.html`);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  const over = await p.evaluate(() => document.querySelector('.wrap').scrollHeight > 1352 || document.querySelector('.foot').getBoundingClientRect().bottom > 1350);
  if (over) console.log('OVERFLOW', i);
  await p.screenshot({ path: `${here}/out/Wazn-Cloud-Service-${i}.png`, clip: { x: 0, y: 0, width: 1080, height: 1350 } });
}
await b.close();
