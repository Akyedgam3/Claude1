// بيبني ملف تنصيب برنامج تاني (دكان) من نفس إعدادات وزن بـ package.json ونفس build/installer.nsh والاتفاقية،
// والنصوص بتتبدّل لحالها. الاستعمال (بعد build:dukan): tsx brand/package.ts dukan [--ia32] [--config-only] [--release]
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brandOf } from '../src/brand';
import { brandDir } from './plugin';
import { brandText } from './text';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [id, ...flags] = process.argv.slice(2);
if (id !== 'dukan') throw new Error('الاستعمال: tsx brand/package.ts dukan');
const brand = brandOf(id);
if (flags.includes('--release') && brand.pending.length) {
  console.error(`ممنوع النشر: لسا مؤقت بـ src/brand.ts: ${brand.pending.join('، ')}`);
  process.exit(1);
}

const ia32 = flags.includes('--ia32');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const res = resolve(root, `.brand-${id}`);
rmSync(res, { recursive: true, force: true });
mkdirSync(res, { recursive: true });
cpSync(resolve(root, `brand/${id}/build`), res, { recursive: true });
for (const f of ['installer.nsh', 'license_ar.txt', 'license_tr.txt']) writeFileSync(resolve(res, f), brandText(readFileSync(resolve(root, 'build', f), 'utf8'), brand));

const out = brandDir('out', brand);
const at = (f: string) => `.brand-${id}/${f}`;
const { nsis, linux, ...base } = pkg.build;
const config = {
  ...base,
  // لا تغيّر appId بعد أول نسخة منشورة: ويندوز بيعرف التحديث منو
  appId: `app.${id}.desktop`,
  productName: brand.nameEn,
  extraMetadata: { name: id, main: `${out}/main/index.js`, author: brand.nameEn, description: brandText(pkg.description, brand) },
  directories: { output: brandDir(ia32 ? 'dist32' : 'dist', brand), buildResources: `.brand-${id}` },
  files: [`${out}/**/*`, '!**/*.map'],
  icon: at('icon.png'),
  win: { ...base.win, icon: at('icon.ico') },
  linux: { ...linux, executableName: id, icon: at('icon.png'), artifactName: `${brand.nameEn}-\${version}-linux.\${ext}` },
  nsis: {
    ...nsis,
    artifactName: `${brand.nameEn}-Setup${ia32 ? '-32bit' : ''}.\${ext}`,
    shortcutName: brand.name,
    include: at('installer.nsh'),
    installerSidebar: at('installerSidebar.bmp'),
    uninstallerSidebar: at('installerSidebar.bmp'),
    installerHeader: at('installerHeader.bmp'),
    installerIcon: at('icon.ico'),
    uninstallerIcon: at('icon.ico'),
    installerHeaderIcon: at('icon.ico'),
  },
};
const file = resolve(res, 'builder.json');
writeFileSync(file, JSON.stringify(config, null, 2));
if (!flags.includes('--config-only')) {
  const r = spawnSync('node', ['scripts/eb-nowine.cjs', '--win', 'nsis', ia32 ? '--ia32' : '--x64', '--publish', 'never', '--config', file], { cwd: root, stdio: 'inherit', env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false' } });
  process.exit(r.status ?? 1);
}
