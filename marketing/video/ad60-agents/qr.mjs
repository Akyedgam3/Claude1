// بيولّد qr.svg لرابط الموقع: node marketing/video/ad60-agents/qr.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const qrcode = require('qrcode-generator');
const q = qrcode(0, 'M'); q.addData('https://waznsy.com'); q.make();
fs.writeFileSync(new URL('./qr.svg', import.meta.url), q.createSvgTag({ cellSize: 8, margin: 2, scalable: true }));
