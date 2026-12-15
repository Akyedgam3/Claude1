// صورة البوستر: node shot.mjs poster.html out.png [scale] [height]
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(path.resolve(import.meta.dirname, '../../package.json'));
const { chromium } = require('playwright');
const [file, out, scale, h] = process.argv.slice(2);
const height = Number(h || 1350);
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--allow-file-access-from-files'] });
const p = await b.newPage({ viewport: { width: 1080, height }, deviceScaleFactor: Number(scale || 1) });
const [f, q] = file.split('?'); await p.goto('file://' + path.resolve(f) + (q !== undefined ? '?' + q : '')); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400);
await p.screenshot({ path: out, clip: { x: 0, y: 0, width: 1080, height } }); await b.close();
