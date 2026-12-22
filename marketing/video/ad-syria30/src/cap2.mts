// لقطة عرضية (لابتوب) من نفس النسخة
import { open, top } from './_adx_setup.mts';
const OUT = process.argv[2]!;
const { b, p } = await open({ cur: 'SYP', name: 'ماركت الخير', w: 1280, h: 800 });
await p.setViewportSize({ width: 1280, height: 800 });
await p.waitForTimeout(1500); await top(p);
await p.screenshot({ path: `${OUT}/desk.png` });
await b.close(); console.log('ok');
