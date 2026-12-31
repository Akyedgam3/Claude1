// أدوات مشتركة لتصوير حلقات الدورة: نسخة التدريب على الويب (بناء الاختبار على 8795)
import { chromium, type Page, type Locator } from '@playwright/test';
import fs from 'node:fs';
import { signText } from '../../../../src/license/format';
const key = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
export const W = 1600, H = 900;
export async function openTraining(id: string) {
  const tok = signText({ t: 'train', id, name: 'متدرب وزن', c: ['l2'], exp: new Date(Date.now() + 15 * 864e5).toISOString() }, key);
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const p = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
  await p.addInitScript(() => { localStorage.setItem('mizan.tour.off', '1'); });
  await p.goto(`http://127.0.0.1:8795/index.html?train#t=${tok}`);
  await p.getByText('شركة جديدة').first().waitFor({ timeout: 30000 });
  await p.addStyleTag({ content: '.training-ribbon{display:none!important} *{caret-color:transparent}' }).catch(() => {});
  return { b, p };
}
export async function createCompany(p: Page, opts: { demo: boolean; name?: string }) {
  await p.getByText('شركة جديدة').first().click();
  await p.locator('.act-choose').click();
  await p.locator('.act-search input').fill('سوبرماركت');
  await p.locator('.act-card').first().click();
  await p.locator('.act-modal-foot .primary').click();
  await p.locator('.field', { hasText: 'اسم الشركة' }).locator('input').fill(opts.name ?? 'سوبرماركت الياسمين');
  await p.getByRole('button', { name: 'التالي' }).click();
  await p.locator('.field', { hasText: 'اسمك' }).locator('input').fill('أحمد');
  await p.locator('.field', { hasText: 'كلمة السر (6' }).locator('input').fill('secret123');
  await p.locator('.field', { hasText: 'تأكيد كلمة السر' }).locator('input').fill('secret123');
  if (opts.demo) await p.locator('.demo-check input').check();
  await p.getByRole('button', { name: 'إنشاء الشركة' }).click();
  await p.getByRole('button', { name: 'حفظته، تابع' }).click();
  await p.waitForTimeout(1500);
  await p.addStyleTag({ content: '.training-ribbon{display:none!important}' });
}
export async function nav(p: Page, label: string) {
  await p.locator('.sidebar, nav').getByText(label, { exact: true }).first().click();
  await p.waitForTimeout(900);
}
/** مصوّر: كل لقطة صورة + مربعات العناصر المسمّاة */
export class Shooter {
  boxes: Record<string, Record<string, number[]>> = {};
  constructor(public p: Page, public dir: string) { fs.mkdirSync(dir, { recursive: true }); }
  async shot(name: string, els: Record<string, Locator | string> = {}) {
    await this.p.waitForTimeout(400);
    await this.p.mouse.move(W - 2, H - 2);
    await this.p.screenshot({ path: `${this.dir}/${name}.png` });
    const bx: Record<string, number[]> = {};
    for (const [k, v] of Object.entries(els)) {
      const loc = typeof v === 'string' ? this.p.locator(v).first() : v.first();
      const r = await loc.boundingBox().catch(() => null);
      if (r) bx[k] = [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
      else console.log('  ! no box', name, k);
    }
    this.boxes[name] = bx;
    fs.writeFileSync(`${this.dir}/boxes.json`, JSON.stringify(this.boxes, null, 1));
    console.log('shot', name, Object.keys(bx).join(','));
  }
}
