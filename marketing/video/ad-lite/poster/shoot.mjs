import { createRequire } from 'node:module'; const require = createRequire(import.meta.url + '/../');
const { chromium } = require('/tmp/claude-0/s/857421917749/scratchpad/lite/node_modules/playwright');
const b = await chromium.launch({ args: ['--allow-file-access-from-files'] });
for (const [m, h] of [['story', 1920], ['feed', 1350], ['square', 1080]]) {
  const p = await b.newPage({ viewport: { width: 1080, height: h }, deviceScaleFactor: 1 });
  await p.goto('file://' + process.cwd() + '/p.html#' + m); await p.waitForFunction(() => window.READY); await p.waitForTimeout(600);
  await p.screenshot({ path: `Wazn-Lite-${m}.png` }); await p.close();
}
await b.close(); console.log('ok');
