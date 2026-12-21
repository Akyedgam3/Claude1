// نقطة البيع والرئيسية بعملة كل بلد
import fs from 'node:fs';
import { open, top } from './_adx_setup.mts';
const OUT = process.argv[2]!;
const LIST: [string, string, string][] = [['SAR', 'riyadh', 'ماركت الرياض'], ['EGP', 'cairo', 'ماركت القاهرة'], ['AED', 'dubai', 'ماركت دبي'], ['JOD', 'amman', 'ماركت عمّان'], ['IQD', 'baghdad', 'ماركت بغداد'], ['SYP', 'damascus', 'ماركت الشام']];
const only = process.argv[3];
for (const [cur, key, name] of LIST) {
  if (only && only !== key) continue;
  try {
    const { b, p } = await open({ cur, name });
    await top(p); await p.screenshot({ path: `${OUT}/home-${key}.png` });
    await p.locator('.content button', { hasText: 'نقطة البيع' }).first().click(); await p.waitForTimeout(900);
    const tiles = p.locator('.pos-item');
    await tiles.nth(0).click(); await tiles.nth(2).click(); await tiles.nth(2).click(); await p.waitForTimeout(600);
    await p.screenshot({ path: `${OUT}/pos-${key}.png` });
    console.log('ok', key);
    await b.close();
  } catch (e) { console.log('FAIL', key, (e as Error).message.split('\n')[0]); }
}
