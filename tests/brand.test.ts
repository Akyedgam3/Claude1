import { generateKeyPairSync } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { brandColors, brandText } from '../brand/text';
import { BRAND, brandOf } from '../src/brand';
import * as format from '../src/license/format';
import { checkLicense, issueLicense, parseLicense, updateFor } from '../src/license/license';

const root = resolve(__dirname, '..');
const dukan = brandOf('dukan');
const t = (s: string) => brandText(s, dukan);
const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : [join(d, f)]));

describe('الهوية', () => {
  it('الافتراضي وزن، وقيمو الداخلية ما بتتغيّر أبداً (بيانات الزباين عليها)', () => {
    expect(BRAND).toMatchObject({ id: 'wazn', dataDir: 'Mizan', oldDataDir: 'Miyar', backupExt: 'wazn', vfsDb: 'wazn-vfs', site: 'https://waznsy.com', panel: 'https://wazn-panel.wazn.workers.dev' });
    expect(BRAND.lockedFeatures).toEqual([]);
    expect(BRAND.pending).toEqual([]);
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    expect(pkg.build.appId).toBe('sy.mizan.accounting');
  });

  it('دكان ما بيشارك وزن بأي مكان عالجهاز', () => {
    const wazn = brandOf('wazn');
    for (const k of ['name', 'nameEn', 'dataDir', 'backupExt', 'vfsDb', 'site', 'apkFile', 'playId'] as const) expect(dukan[k]).not.toBe(wazn[k]);
  });
});

describe('تبديل الاسم وقت البناء', () => {
  it.each([
    ['في نسخة جديدة من وزن', 'في نسخة جديدة من دكان'],
    ['أهلاً فيك بوزن', 'أهلاً فيك بدكان'],
    ['اختار نشاطك، ووزن بيجهّزلك الشاشات', 'اختار نشاطك، ودكان بيجهّزلك الشاشات'],
    ['لوزن.', 'لدكان.'],
    ['«تعلّم وزن»', '«تعلّم دكان»'],
    ["Wazn'a hoş geldiniz", "Dukan'a hoş geldiniz"],
    ['Documents/Wazn', 'Documents/Dukan'],
    ['نسخة احتياطية (.wazn)', 'نسخة احتياطية (.dukan)'],
    ['`Wazn-${name}.wazn`', '`Dukan-${name}.dukan`'],
    ["localStorage.getItem('wazn.lang')", "localStorage.getItem('dukan.lang')"],
    ['وزن بياخد الوزن منه لحالو', 'دكان بياخد الوزن منه لحالو'],
  ])('%s', (from, to) => expect(t(from)).toBe(to));

  it.each([
    'الوزن (كغ)', 'بيع بالوزن وباركود الميزان', 'ميزان المراجعة', 'الوزنات (قفص قفص)', 'عدد الأقفاص الفاضية ووزنها', 'وزن القفص الفاضي', 'أو وزن الفارغ كله', 'وسطي وزن الطير',
    'اكتب وزن كل دفعة عالقبان', 'وطرح وزن الأقفاص', 'عدد أو وزن غير صالح', 'ما وصل وزن من الميزان: تأكد', 'ما وصل وزن مفهوم', 'بدون وزن، مصاريف المعمل', '(بدون وزن)', 'بدون وزن ولا كمية',
    'وحدة «{0}» مش وزن: الميزان', "registerPlugin('WaznPrint')", 'restoreWazn(bytes)', "app: 'wazn-backup'", "'wazn-discover-v1'", '`wazn-room|${c}`', "replace(/^wazn:\\/\\/connect/)",
  ])('بيضل متل ما هو: %s', (s) => expect(t(s)).toBe(s));

  it('كل «وزن» بقيت بالكود معناها الثقل: إذا زادت وحدة تأكد إنها مش اسم البرنامج', () => {
    const kept = new Set<string>();
    for (const f of files(join(root, 'src')).filter((f) => /\.(tsx?|html)$/.test(f) && !f.endsWith('src/brand.ts')))
      for (const line of t(readFileSync(f, 'utf8')).split('\n')) {
        if (/^\s*(\/\/|\/?\*)/.test(line)) continue;
        for (const m of line.replace(/\/\/ .*$/, '').matchAll(/(?<!\p{Script=Arabic})[وبلف]?وزن(?!\p{Script=Arabic})(?: \p{Script=Arabic}+)?/gu)) kept.add(m[0]);
      }
    expect([...kept].sort()).toEqual(['وزن', 'وزن الأقفاص', 'وزن الطير', 'وزن الفارغ', 'وزن القفص', 'وزن بالوزن', 'وزن غير', 'وزن كل', 'وزن مفهوم', 'وزن من', 'وزن ولا'].sort());
  });

  it('مفاتيح الترجمة التركية بتضل تطابق الشاشات وما بتتكرر', () => {
    const dir = join(root, 'src/renderer/src/i18n/tr');
    for (const f of readdirSync(dir)) {
      const raw = readFileSync(join(dir, f), 'utf8');
      const after = JSON.parse(t(raw)) as Record<string, string>;
      expect(Object.keys(after).length, f).toBe(Object.keys(JSON.parse(raw)).length);
      expect(JSON.stringify(after), f).not.toMatch(/\bWazn\b|waznsy/);
    }
  });

  it('ملف التنصيب والاتفاقية', () => {
    for (const f of ['installer.nsh', 'license_ar.txt', 'license_tr.txt']) {
      const body = t(readFileSync(join(root, 'build', f), 'utf8')).split('\n').filter((l) => !l.trimStart().startsWith(';')).join('\n');
      expect(body, f).not.toMatch(/wazn|mizan|akyedgam/i);
      expect(body, f).not.toMatch(/(?<!\p{Script=Arabic})[وبلف]?وزن(?!\p{Script=Arabic})/u);
    }
  });

  it('أخضر الهوية بيتغيّر، وأخضر الربح والأحمر والرمادي لأ', () => {
    expect(brandColors('#0f6e5c', 222)).not.toBe('#0f6e5c');
    expect(brandColors('rgba(61, 255, 197, 0.4)', 222)).not.toContain('61, 255, 197');
    for (const c of ['#1e8a4c', '#15803d', '#c0392b', '#c2671c', '#ffffff', '#1d2433', '#25d366', '&#1234567;', '#root']) expect(brandColors(c, 222)).toBe(c);
  });
});

describe('ترخيص دكان ووزن', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const PRIV = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const PUB = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const base = { customer: 'محل', machineId: 'AAAA-BBBB-CCCC-DDDD', plan: 'annual' as const, id: 'x', issuedAt: new Date('2026-12-01T00:00:00Z') };
  const wazn = issueLicense(base, PRIV);
  const duk = issueLicense({ ...base, brand: 'dukan' }, PRIV);

  it('مفتاح وزن ما تغيّر ولا حرف، ومفتاح دكان نفسو من اللوحة ومن البرنامج', () => {
    expect(issueLicense({ ...base, brand: 'wazn' }, PRIV)).toBe(wazn);
    expect(parseLicense(wazn, PUB)).toEqual({ v: 2, id: 'x', customer: 'محل', machineId: base.machineId, plan: 'annual', devices: 1, issuedAt: '2026-12-01T00:00:00.000Z', expiresAt: '2027-12-01T00:00:00.000Z', offlineDays: 7 });
    expect(format.issueLicense({ ...base, brand: 'dukan' }, PRIV)).toBe(duk);
    expect(format.parseLicense(duk, PUB)?.brand).toBe('dukan');
  });

  it('رخصة دكان مرفوضة على وزن (والنسخ القديمة بتقبل v2 بس)، ورخصة وزن بتمشي على دكان', () => {
    expect(parseLicense(duk, PUB)).toBeNull();
    expect(checkLicense(duk, PUB, { machineId: base.machineId, now: new Date('2026-12-05') })).toMatchObject({ status: 'locked', reason: 'invalid' });
    expect(format.parseLicense(duk, PUB)?.v).toBe(3);
    expect(parseLicense(duk, PUB, 'dukan')?.customer).toBe('محل');
    expect(parseLicense(wazn, PUB, 'dukan')?.customer).toBe('محل');
  });

  it('إعلان تحديث وزن ما بيطلع بدكان والعكس', () => {
    const u = (version: string) => ({ version, url: 'https://x.test/a.exe', notes: [], date: '2026-12-01' });
    const feed = { v: 1 as const, issuedAt: 'x', entries: {}, update: u('3.0.0') };
    expect(updateFor(feed, '2.0.0')?.version).toBe('3.0.0');
    expect(updateFor(feed, '2.0.0', 'dukan')).toBeNull();
    expect(updateFor({ ...feed, updates: { dukan: u('4.0.0') } }, '2.0.0', 'dukan')?.version).toBe('4.0.0');
    expect(updateFor({ ...feed, updates: { dukan: u('4.0.0') } }, '2.0.0')?.version).toBe('3.0.0');
  });
});
