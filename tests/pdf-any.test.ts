// «استيراد من PDF» لأي ملف: قائمة بلا خطوط، أعمدة أرقام كتيرة، إنكليزي وباركود، سعر بنفس سطر الاسم، كلمة سر.
// النماذج من tests/fixtures/pdf/make.mjs (الممسوحة كصورة بتنجرّب بـ tests/e2e/pdf-import.e2e.ts لأن القراءة كصورة بالواجهة).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { parseNum, readPdfTable } from '../src/renderer/src/pdf-import/table';

const require = createRequire(import.meta.url);
/* eslint-disable @typescript-eslint/no-explicit-any */
const read = async (name: string, password?: string) => {
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(`tests/fixtures/pdf/${name}.pdf`)), verbosity: 0, ...(password ? { password } : {}) }).promise;
  return readPdfTable(pdfjs, doc);
};
/* eslint-enable @typescript-eslint/no-explicit-any */
const pick = (rows: Record<string, unknown>[], ...keys: string[]) => rows.map((r) => keys.map((k) => r[k]));

describe('pdf import: any price list', () => {
  it('reads numbers in every shape', () => {
    expect([['9,500 ل.س'], ['ل.س 9,500'], ['$8.90'], ['12,5'], ['1.250,50'], ['٢٤٫٥'], ['160غ'], ['شاي']].map(([s]) => parseNum(s!))).toEqual([9500, 9500, 8.9, 12.5, 1250.5, 24.5, null, null]);
  });
  it('plain list without lines or headers, with category headings', async () => {
    const t = await read('list-plain');
    expect(pick(t.rows, 'الاسم', 'التصنيف', 'سعر المبيع')).toEqual([
      ['تونا الذهبي 160غ', 'معلبات', 24.5],
      ['فطر مقطع 400غ', 'معلبات', 11],
      ['ذرة حلوة 340غ', 'معلبات', 13.5],
      ['مسحوق غسيل 3كغ', 'منظفات', 65],
      ['صابون سائل 1ل', 'منظفات', 18.25],
    ]);
    expect(t.title).toBe('نشرة أسعار محل الأمانة');
  });
  it('many number columns: picks the unit price, skips the serial, offers the others', async () => {
    const t = await read('multi-cols');
    expect(pick(t.rows, 'الاسم', 'سعر المبيع', 'الكمية', 'الإجمالي')).toEqual([
      ['كابل شحن تايب سي', 3.5, '10', '35'],
      ['سماعة بلوتوث', 12, '4', '48'],
      ['شاحن سيارة', 7.25, '6', '43.5'],
      ['غطاء جوال', 2, '20', '40'],
    ]);
    expect(t.priceCols).toEqual(['الكمية', 'الإجمالي']);
  });
  it('English list with barcodes and $ prices', async () => {
    const t = await read('english');
    expect(pick(t.rows, 'الاسم', 'الباركود', 'سعر المبيع')).toEqual([
      ['Olive oil 1L', '6281234567890', 8.9],
      ['Green tea 25 bags', '6289876543210', 2.4],
      ['Rice basmati 5kg', '6280000000017', 11.75],
    ]);
  });
  it('name and price in one line with dots or a dash', async () => {
    const t = await read('inline');
    expect(t.rows.map((r) => r['سعر المبيع'])).toEqual([32000, 9500, 14250, 41000]);
    expect(t.rows.map((r) => String(r['الاسم']).replace(/\s/g, ''))).toEqual(['زيتدوارالشمس1.5ل', 'سكرناعم1كغ', 'رزمصري1كغ', 'طحينزيرو5كغ']);
  });
  it('password protected file opens with its password', async () => {
    await expect(read('locked')).rejects.toMatchObject({ name: 'PasswordException' });
    expect((await read('locked', '1234')).rows).toHaveLength(5);
  });
  it('the table reader still handles the original price list', async () => {
    const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs'); // eslint-disable-line @typescript-eslint/no-explicit-any
    const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync('tests/fixtures/price-list.pdf')), verbosity: 0 }).promise;
    const t = await readPdfTable(pdfjs, doc);
    expect(t.loose).toBeUndefined();
    expect(t.rows.map((r) => r['سعر المبيع'])).toEqual([24.5, 11, 13.5, 40, 42]);
  });
});
