import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brandText } from '../../brand/text';
import { brandOf } from '../../src/brand';
import { issueLicense } from '../../src/license/license';
import { BACKUP_FILES, packBackup } from '../../src/app/backup-pack';
import { activate, createCompany, launch } from './helpers';

// «دكان» = نفس الكود بهوية تانية. قبل: MIZAN_TEST_BUILD=1 npm run build && MIZAN_TEST_BUILD=1 npm run build:dukan
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
test.skip(!fs.existsSync(path.join(root, 'out-dukan/main/index.js')), 'دكان مش مبني');

/** أي نص ظاهر (أو خاصية) لسا فيه اسم وزن: نص بيتغيّر إذا مرقناه بالتبديل = فيه الاسم. */
async function leaks(page: Page): Promise<string[]> {
  const texts = await page.evaluate(() => {
    const out = new Set<string>([document.title]);
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue?.trim()) out.add(n.nodeValue);
    for (const el of Array.from(document.querySelectorAll('*'))) for (const a of ['title', 'placeholder', 'aria-label', 'alt', 'value', 'data-label']) if (el.getAttribute(a)) out.add(el.getAttribute(a)!);
    return [...out];
  });
  return texts.filter((s) => brandText(s, brandOf('dukan')) !== s || /wazn|mizan/i.test(s));
}

for (const act of ['سوبرماركت', 'مطعم', 'فروج'])
  test(`دكان: ولا كلمة «وزن» بأي شاشة (${act})`, async () => {
    const { page, app, close } = await launch({ brand: 'dukan' });
    const found: string[] = [];
    const scan = async (where: string) => found.push(...(await leaks(page)).map((s) => `${where}: ${s.trim().slice(0, 120)}`));
    try {
      expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getTitle())).toBe('دكان');
      await scan('القفل');
      await activate(page);
      await scan('البداية');
      await createCompany(page, { name: 'محل الفحص', activity: act, demo: true });
      const nav = page.locator('.sidebar nav button');
      for (let i = 0; i < (await nav.count()); i++) {
        if (!(await nav.nth(i).isVisible())) continue;
        const name = (await nav.nth(i).innerText()).replace(/\s+/g, ' ').trim();
        await nav.nth(i).click();
        await page.waitForTimeout(150);
        await scan(name);
        if (/الإعدادات/.test(name)) {
          const tabs = page.locator('.content .tabs button');
          expect(await tabs.count()).toBeGreaterThan(5);
          for (let k = 0; k < (await tabs.count()); k++) {
            await tabs.nth(k).click();
            await page.waitForTimeout(150);
            await scan(`${name} ← ${await tabs.nth(k).innerText()}`);
          }
        }
      }
      expect(found).toEqual([]);
    } finally {
      await close();
    }
  });

test('دكان ووزن مع بعض على نفس الجهاز: مجلدين، رخصتين، وكل واحد بيفتح نسخة التاني', async () => {
  const w = await launch();
  const d = await launch({ home: w.home, brand: 'dukan' });
  try {
    const id = (await d.page.locator('.big-code').first().innerText()).trim();
    // رخصة دكان على وزن مرفوضة
    const key = issueLicense({ customer: 'محل', machineId: id, plan: 'annual', brand: 'dukan' }, fs.readFileSync(path.join(root, 'dev-keys/license-private.dev.pem'), 'utf8'));
    await w.page.locator('textarea').fill(key);
    await w.page.getByRole('button', { name: 'تفعيل', exact: true }).click();
    await expect(w.page.getByText('مفتاح الترخيص غير صالح').first()).toBeVisible();
    await expect(w.page.getByText('شركة جديدة')).toHaveCount(0);
    // وعلى دكان بتمشي
    await d.page.locator('textarea').fill(key);
    await d.page.getByRole('button', { name: 'تفعيل', exact: true }).click();
    await expect(d.page.getByText('شركة جديدة')).toBeVisible();
    await activate(w.page);

    await createCompany(w.page, { name: 'محل وزن', activity: 'سوبرماركت' });
    await createCompany(d.page, { name: 'محل دكان', activity: 'سوبرماركت' });
    const dirs = async (x: typeof w) => x.app.evaluate(({ app }) => ({ data: app.getPath('userData'), docs: app.getPath('documents') }));
    const [wd, dd] = [await dirs(w), await dirs(d)];
    expect(path.basename(wd.data)).toBe('Mizan');
    expect(path.basename(dd.data)).toBe('Dukan');
    expect(fs.readdirSync(path.join(wd.docs, 'Mizan'))).toEqual(['محل وزن']);
    expect(fs.readdirSync(path.join(dd.docs, 'Dukan'))).toEqual(['محل دكان']);

    // نسخة احتياطية بملف واحد من كل برنامج ← التاني
    const pack = (dir: string, file: string) => {
      fs.writeFileSync(file, packBackup(Object.fromEntries(BACKUP_FILES.filter((f) => fs.existsSync(path.join(dir, f))).map((f) => [f, new Uint8Array(fs.readFileSync(path.join(dir, f)))]))));
      return file;
    };
    const fromWazn = pack(path.join(wd.docs, 'Mizan/محل وزن'), path.join(w.home, 'a.wazn'));
    const fromDukan = pack(path.join(dd.docs, 'Dukan/محل دكان'), path.join(w.home, 'b.dukan'));
    for (const [x, file, name] of [[d, fromWazn, 'محل وزن'], [w, fromDukan, 'محل دكان']] as const) {
      await x.app.evaluate(({ dialog }, f) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as never), file);
      const r = (await x.page.evaluate(() => (window as unknown as { mizan: { invoke(c: string): Promise<unknown> } }).mizan.invoke('company:restore'))) as { name: string; dir: string };
      expect(r.name).toContain(name);
      const opened = await x.page.evaluate((dir) => (window as unknown as { mizan: { invoke(c: string, ...a: unknown[]): Promise<unknown> } }).mizan.invoke('company:login', dir, { username: 'admin', password: 'secret123' }), r.dir);
      expect(opened).toBeTruthy();
    }
  } finally {
    await d.close();
    await w.close();
  }
});
