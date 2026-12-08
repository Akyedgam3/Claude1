// نماذج PDF لاختبار «استيراد من PDF» بكل الأشكال: node tests/fixtures/pdf/make.mjs
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const D = path.dirname(new URL(import.meta.url).pathname);
const css = `body{font-family:'DejaVu Sans',Arial,sans-serif;margin:40px;font-size:14px} td,th{padding:6px 14px;text-align:start} h2{margin:18px 0 6px}`;
const pages = {
  // قائمة بلا خطوط ولا عناوين، والتصنيفات عناوين بين الأسطر
  'list-plain': `<div dir="rtl"><h1>نشرة أسعار محل الأمانة</h1><h2>معلبات</h2><table>
    <tr><td>تونا الذهبي 160غ</td><td>24.5</td></tr><tr><td>فطر مقطع 400غ</td><td>11</td></tr><tr><td>ذرة حلوة 340غ</td><td>13.5</td></tr></table>
    <h2>منظفات</h2><table><tr><td>مسحوق غسيل 3كغ</td><td>65</td></tr><tr><td>صابون سائل 1ل</td><td>18.25</td></tr></table></div>`,
  // فاتورة/جدول بأعمدة أرقام كتيرة وعناوين غير معروفة
  'multi-cols': `<div dir="rtl"><h1>عرض سعر</h1><table><tr><th>م</th><th>البيان</th><th>الكمية</th><th>الإفرادي</th><th>الإجمالي</th></tr>
    <tr><td>1</td><td>كابل شحن تايب سي</td><td>10</td><td>3.5</td><td>35</td></tr>
    <tr><td>2</td><td>سماعة بلوتوث</td><td>4</td><td>12</td><td>48</td></tr>
    <tr><td>3</td><td>شاحن سيارة</td><td>6</td><td>7.25</td><td>43.5</td></tr>
    <tr><td>4</td><td>غطاء جوال</td><td>20</td><td>2</td><td>40</td></tr></table></div>`,
  // كل مادة بسطر واحد (اسم ونقاط وسعر)
  'inline': `<div dir="rtl"><h1>أسعار اليوم</h1><p>زيت دوار الشمس 1.5ل ........ 32,000 ل.س</p><p>سكر ناعم 1كغ ........ 9,500 ل.س</p><p>رز مصري 1كغ - 14,250 ل.س</p><p>طحين زيرو 5كغ : 41,000 ل.س</p></div>`,
  // إنكليزي مع باركود
  'english': `<h1>Price list</h1><table><tr><th>Barcode</th><th>Item</th><th>Unit price</th></tr>
    <tr><td>6281234567890</td><td>Olive oil 1L</td><td>$8.90</td></tr>
    <tr><td>6289876543210</td><td>Green tea 25 bags</td><td>$2.40</td></tr>
    <tr><td>6280000000017</td><td>Rice basmati 5kg</td><td>$11.75</td></tr></table>`,
};
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/opt/pw-browsers/chromium' });
const p = await b.newPage();
for (const [name, html] of Object.entries(pages)) {
  await p.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style>${html}`);
  await p.pdf({ path: path.join(D, name + '.pdf'), format: 'A4' });
}
// نسخة ممسوحة (صورة بس، بلا نص)
const shot = await b.newPage({ viewport: { width: 794, height: 1100 }, deviceScaleFactor: 2 });
await shot.setContent(`<!doctype html><meta charset="utf-8"><style>${css} body{font-size:20px}</style>${pages['list-plain']}`);
const png = await shot.screenshot();
await p.setContent(`<!doctype html><style>@page{margin:0}body{margin:0}img{width:200mm;display:block}</style><img src="data:image/png;base64,${png.toString('base64')}">`);
await p.pdf({ path: path.join(D, 'scanned.pdf'), format: 'A4', printBackground: true });
await b.close();
// بكلمة سر (1234)
execFileSync('python3', ['-I', '-c', `import pypdf,sys
r=pypdf.PdfReader(sys.argv[1]);w=pypdf.PdfWriter()
[w.add_page(x) for x in r.pages];w.encrypt('1234');w.write(sys.argv[2])`, path.join(D, 'list-plain.pdf'), path.join(D, 'locked.pdf')]);
console.log('ok');
