// هوية البناء: WAZN_BRAND=wazn (الافتراضي) أو dukan. مشترك بين electron.vite.config.ts و vite.mobile.config.ts.
import { existsSync } from 'node:fs';
import { basename, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { brandOf, type Brand, type BrandId } from '../src/brand';
import { brandColors, brandText } from './text';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** درجة لون دكان (0–360). مؤقتة لحد ما يختار صاحب المشروع؛ للتجربة: DUKAN_HUE=... */
export const DUKAN_HUE = 292;

const hueFromEnv = () => Number(process.env['DUKAN_HUE']) || DUKAN_HUE;

export function brandFromEnv(): Brand {
  const id = process.env['WAZN_BRAND'] || 'wazn';
  if (id !== 'wazn' && id !== 'dukan') throw new Error(`WAZN_BRAND غير معروف: ${id}`);
  return brandOf(id as BrandId);
}

/** مجلد البناء: وزن بمكانو المعروف، ودكان بمجلد لحالو حتى يضلّوا التنين مبنيين. */
export const brandDir = (dir: string, brand: Brand): string => (brand.id === 'wazn' ? dir : `${dir}-${brand.id}`);

export const brandDefine = (brand: Brand) => ({ __BRAND__: JSON.stringify(brand.id) });

/** لون هوية وزن ← لون البرنامج اللي عم ينبنى. */
export const brandColor = (c: string): string => (brandFromEnv().id === 'wazn' ? c : brandColors(c, hueFromEnv()));

export function brandPlugins(brand: Brand): Plugin[] {
  if (brand.id === 'wazn') return [];
  const hue = hueFromEnv();
  const src = resolve(root, 'src') + sep;
  const assets = resolve(src, 'renderer/src/assets');
  const swap = (s: string) => brandColors(brandText(s, brand), hue);
  return [
    {
      name: 'brand',
      enforce: 'pre',
      // الصور: نفس الاسم بـ brand/dukan/
      async resolveId(id, importer, opts) {
        if (!/\.(png|jpg|svg)$/.test(id)) return null;
        const r = await this.resolve(id, importer, { ...opts, skipSelf: true });
        if (!r || dirname(r.id) !== assets) return null;
        const mine = resolve(root, 'brand', brand.id, basename(r.id));
        if (!existsSync(mine)) throw new Error(`ناقص ${mine}`);
        return mine;
      },
      transform(code, id) {
        const file = id.split('?')[0]!;
        if (!file.startsWith(src) || !/\.(tsx?|css|json)$/.test(file) || file === resolve(src, 'brand.ts')) return null;
        // تصميم دكان: بيتحمّل بعد ملفات وزن فبياخد مكانها، وما بيدخل بناء وزن أبداً
        const theme =
          file === resolve(src, 'renderer/src/main.tsx') ? "\nimport './dukan/theme';\n"
          : file === resolve(src, 'mobile/intro.ts') ? "\nimport '../renderer/src/dukan/intro.css';\n"
          : '';
        return { code: swap(code) + theme, map: null };
      },
      transformIndexHtml: { order: 'pre', handler: (html) => swap(html) },
    },
  ];
}
