// بوستر العيد الوطني السوري + خصم 30%، واحد لكل وكيل (من agent-posters/agents.json) وواحد عام لوزن.
// node marketing/national-day/build.mjs [outdir]   (KIND=prices ← جدول الأسعار بعد الخصم، SCALE=3 ← 4K، ONLY=زاجل ← وكيل واحد)
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire('/workspace/Claude1/package.json');
const { chromium } = require('@playwright/test');
const D = path.dirname(new URL(import.meta.url).pathname);
const M = path.resolve(D, '..');
const out = path.resolve(process.argv[2] ?? path.join(D, 'out'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'natday-'));
// الأيقونات والخطوط والشعار والـQR متل بوسترات الوكلاء
const shots = fs.mkdtempSync(path.join(os.tmpdir(), 'natday-shots-'));
execFileSync('python3', ['-I', path.join(M, 'agent-posters/build.py'), tmp, shots]);
const icons = /const ICONS = (\{.*?\});\n/s.exec(fs.readFileSync(path.join(tmp, 'index.html'), 'utf8'))[1];
const KIND = process.env.KIND === 'prices' ? 'prices' : 'poster';
fs.writeFileSync(path.join(tmp, 'nd.html'), fs.readFileSync(path.join(D, KIND + '.html'), 'utf8').replace('__ICONS__', icons));
fs.copyFileSync(path.join(M, 'poster-agent-hama/shot-desktop.png'), path.join(tmp, 'desk.png'));
fs.copyFileSync(path.join(M, 'poster-agent-hama/shot-phone.png'), path.join(tmp, 'phone.png'));
const agents = JSON.parse(fs.readFileSync(path.join(M, 'agent-posters/agents.json'), 'utf8'));
const list = [{ file: 'وزن', general: true, name: 'وزن للمحاسبة', phone: '+963 968 037 609', city: 'إدلب · waznsy.com' }, ...agents.map((a) => ({ ...a, file: a.name }))];
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME ?? (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined) });
const p = await b.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: Number(process.env.SCALE || 1) });
p.on('pageerror', (e) => console.log('ERR', e.message));
for (const a of list.filter((x) => !process.env.ONLY || x.file.includes(process.env.ONLY))) {
  await p.goto(`file://${tmp}/nd.html?a=${encodeURIComponent(JSON.stringify(a))}`);
  await p.waitForFunction(() => window.READY === true);
  await p.screenshot({ path: path.join(out, `${KIND === 'prices' ? 'أسعار-العيد-الوطني' : 'العيد-الوطني'}-${a.file}.png`) });
}
await b.close();
console.log('ok', out, list.length);
