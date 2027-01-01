import { useState, type ReactNode } from 'react';
import { barcodeText, type Paper } from '../../../core';
import { api, IS_MOBILE, moneyMask, useCompany, type ExportSheet } from '../api';
import { Icon } from './icons';
import { applyExportColumns, ExportColumnsButton } from './columns';

export type DocKind = 'invoice' | 'receipt' | 'kitchen' | 'label' | 'report';

const PAGE_CSS: Record<Paper, string> = {
  a4: '@page { size: A4; margin: 12mm; } html, body { background: #fff !important; }',
  a5: '@page { size: A5; margin: 8mm; } html, body { background: #fff !important; }',
  a6: '@page { size: A6; margin: 5mm; } html, body { background: #fff !important; }',
  '80mm': '@page { size: 80mm auto; margin: 2mm 0; }',
  '58mm': '@page { size: 58mm auto; margin: 2mm 0; }',
};

export const PAPER_NAMES: Record<Paper, string> = { a4: 'A4', a5: 'A5', a6: 'A6 (ربع A4)', '80mm': 'حراري 80mm', '58mm': 'حراري 58mm' };

/** يجهز الصفحة للطباعة بحجم الورق المطلوب، ينفذ العملية، ثم يعيدها كما كانت. */
async function withPaper<T>(paper: Paper, fn: () => Promise<T>): Promise<T> {
  const style = document.createElement('style');
  style.textContent = PAGE_CSS[paper];
  document.head.appendChild(style);
  document.body.dataset['paper'] = paper;
  // الأرقام مخفية عالشاشة؟ الورقة لازم تطلع بالأرقام الحقيقية
  const hidden = moneyMask.get();
  if (hidden) {
    moneyMask.set(false, false);
    await new Promise((r) => setTimeout(r, 150));
  }
  try {
    return await fn();
  } finally {
    style.remove();
    delete document.body.dataset['paper'];
    if (hidden) moneyMask.set(true, false);
  }
}

export function usePrinter() {
  const { state, notify } = useCompany();
  const settings = state.info?.print ?? {};
  const defaultPaper = (kind: DocKind): Paper =>
    kind === 'receipt' || kind === 'kitchen' ? (settings.receiptPaper ?? '80mm') : kind === 'label' ? '58mm' : kind === 'report' ? 'a4' : (settings.invoicePaper ?? 'a4');

  return {
    defaultPaper,
    /** درج النقود (كمبيوتر بس): button = زر بنقطة البيع، cash = وبيفتح لحالو مع البيع النقدي */
    drawer: (IS_MOBILE ? 'off' : (settings.drawer ?? 'button')) as 'button' | 'cash' | 'off',
    async openDrawer(quiet = false) {
      try {
        await api.openDrawer(settings.printers?.receipt);
      } catch (e) {
        if (!quiet) notify((e as Error).message, 'error');
      }
    },
    async print(kind: DocKind, paper = defaultPaper(kind)) {
      try {
        const printer = settings.printers?.[kind === 'report' ? 'invoice' : kind];
        const fit = kind !== 'report' && settings.fitOnePage !== false;
        await withPaper(paper, () => api.print({ paper, ...(printer ? { printer } : {}), ...(settings.thermalRoll && (paper === '80mm' || paper === '58mm') ? { roll: true } : {}), ...(paper === '80mm' || paper === '58mm' ? { direct: settings.thermalDirect ?? 'auto' } : {}), copies: kind === 'invoice' ? (settings.copies ?? 1) : 1, fit }));
      } catch (e) {
        notify((e as Error).message, 'error');
      }
    },
    /** ملصقات بمقاس الورقة الحقيقي (كل ملصق صفحة لحالها بدون هوامش). */
    async printLabels(size: { w: number; h: number }) {
      const style = document.createElement('style');
      style.textContent = `@page { size: ${size.w}mm ${size.h}mm; margin: 0; }`;
      document.head.appendChild(style);
      document.body.dataset['paper'] = 'label';
      const hidden = moneyMask.get();
      if (hidden) {
        moneyMask.set(false, false);
        await new Promise((r) => setTimeout(r, 150));
      }
      try {
        const printer = settings.printers?.['label'];
        await api.print({ paper: 'label', size, ...(printer ? { printer } : {}) });
      } catch (e) {
        notify((e as Error).message, 'error');
      } finally {
        style.remove();
        delete document.body.dataset['paper'];
        if (hidden) moneyMask.set(true, false);
      }
    },
    async pdf(name: string, paper: Paper = 'a4') {
      if (document.body.classList.contains('pdf-busy')) return; // كبستين = نافذتين حفظ
      // بياخد كم ثانية: مؤشر حتى ما يكبس مرة تانية ويفكّر ما صار شي
      document.body.classList.add('pdf-busy');
      notify('عم يجهّز ملف PDF…');
      try {
        // اسم الملف فيه القياس (فاتورة 11 - حراري 80mm) حتى ما تنكتب نسخة فوق التانية
        const file = await withPaper(paper, () => api.exportPdf({ paper, name: paper === 'a4' ? name : `${name} - ${PAPER_NAMES[paper]}` }));
        if (file) notify(`تم حفظ الملف: ${file}`);
      } catch (e) {
        notify((e as Error).message, 'error');
      } finally {
        document.body.classList.remove('pdf-busy');
      }
    },
  };
}

/** أزرار الطباعة وحفظ PDF مع اختيار حجم الورق. */
export function PrintButtons({ kind, name, papers }: { kind: DocKind; name: string; papers?: Paper[] }) {
  const printer = usePrinter();
  const [paper, setPaper] = useState<Paper>(printer.defaultPaper(kind));
  const options = papers ?? (['a4', 'a5', 'a6', '80mm', '58mm'] as Paper[]);
  return (
    <span className="button-row">
      {options.length > 1 && (
        <select className="paper-select" value={paper} onChange={(e) => setPaper(e.target.value as Paper)}>
          {options.map((p) => (
            <option key={p} value={p}>
              {PAPER_NAMES[p]}
            </option>
          ))}
        </select>
      )}
      <button onClick={() => printer.print(kind, paper)}><Icon name="printer" size={16} /> طباعة</button>
      <button onClick={() => printer.pdf(name, paper)}>PDF</button>
    </span>
  );
}

/** أزرار تصدير جدول إلى Excel أو CSV. */
export function ExportButtons({ name, sheets }: { name: string; sheets: () => ExportSheet[] }) {
  const { notify, can } = useCompany();
  if (!can('backup.manage') && !can('reports.financial') && !can('reports.stock')) return null;
  const run = async (format: 'xlsx' | 'csv') => {
    try {
      const file = await api.exportExcel(name, applyExportColumns(name, sheets()), format);
      if (file) notify(`تم حفظ الملف: ${file}`);
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };
  return (
    <span className="button-row" data-export>
      <button onClick={() => run('xlsx')}>Excel</button>
      <ExportColumnsButton name={name} sheets={sheets} />
      <button className="ghost" onClick={() => run('csv')}>
        CSV
      </button>
    </span>
  );
}

/** ترويسة المستندات المطبوعة: الشعار واسم الشركة وبياناتها. */
export function DocHeader({ title, children }: { title: string; children?: ReactNode }) {
  const { state } = useCompany();
  const c = state.info!;
  const p = c.print ?? {};
  return (
    <header className="doc-header">
      <div className="doc-company">
        {p.logo && <img src={p.logo} alt="" className="doc-logo" />}
        <div>
          <h1>{c.name}</h1>
          {p.header && <div>{p.header}</div>}
          {c.address && <div>{c.address}</div>}
          {c.phone && <div className="ltr">{c.phone}</div>}
          {c.vatNumber && <div>الرقم الضريبي: <span className="ltr">{c.vatNumber}</span></div>}
          {c.taxNumber && <div>السجل التجاري: <span className="ltr">{c.taxNumber}</span></div>}
        </div>
      </div>
      <div className="doc-title">
        <h2>{title}</h2>
        {children}
      </div>
    </header>
  );
}

// ───────────── باركود Code 128 (بدون مكتبات خارجية) ─────────────

const CODE128 = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222',
  '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321',
  '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121',
  '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', '314111', '221411', '431111', '111224',
  '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113',
  '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

// ───────────── EAN-13 / EAN-8 ─────────────
// رمز المصنع (13 أو 8 أرقام برقم تحقق صحيح) بينطبع EAN متل اللي عالعلبة: كل القارئات بتقراه، وخطوطه أعرض
// من Code128 لنفس الرقم (زبون بتركيا: «باركود العلبة بينقرا والمطبوع من البرنامج لا»).
const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const EAN_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const eanR = (d: number) => [...EAN_L[d]!].map((b) => (b === '1' ? '0' : '1')).join('');
const eanG = (d: number) => [...eanR(d)].reverse().join('');

/** رقم EAN صحيح (8 أو 13 رقم) حسب رقم التحقق. (12 رقم بتضل Code128: القارئ بيرجّع UPC-A أحياناً بصفر زيادة) */
export function eanValid(text: string): boolean {
  if (!/^(\d{8}|\d{13})$/.test(text)) return false;
  const d = [...text].map(Number);
  const check = d.pop()!;
  // الوزن 3 لآخر رقم قبل التحقق وبالتناوب لورا
  const sum = d.reverse().reduce((s, x, i) => s + x * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

function eanBits(text: string): string {
  const d = [...text].map(Number);
  if (d.length === 8) return '101' + d.slice(0, 4).map((x) => EAN_L[x]).join('') + '01010' + d.slice(4).map(eanR).join('') + '101';
  const parity = EAN_PARITY[d[0]!]!;
  const left = d.slice(1, 7).map((x, i) => (parity[i] === 'L' ? EAN_L[x] : eanG(x))).join('');
  return '101' + left + '01010' + d.slice(7).map(eanR).join('') + '101';
}

/** بتات (1 = خط) ← عرض الخطوط والفراغات بالتناوب، بلّش بخط. */
function runs(bits: string): string {
  let out = '';
  let n = 1;
  for (let i = 1; i <= bits.length; i++) {
    if (bits[i] === bits[i - 1]) n++;
    else {
      out += String(n);
      n = 1;
    }
  }
  return out;
}

/** نمط الباركود للطباعة: EAN إذا الرقم رمز مصنع صحيح، وإلا Code128. */
export function barcodePattern(value: string): { text: string; pattern: string; kind: 'ean' | 'code128' } {
  const text = barcodeText(value);
  if (eanValid(text)) return { text, pattern: runs(eanBits(text)), kind: 'ean' };
  return { ...code128Pattern(value), kind: 'code128' };
}

/** Code128-B: عرض كل خط وفراغ بالتناوب (بالوحدات)، والنص اللي انكتب فعلاً. */
export function code128Pattern(value: string): { text: string; pattern: string } {
  const text = barcodeText(value);
  // الأرقام بـ Code C (كل رقمين خط وحدة): الباركود أقصر بالنص وخطوطه أعرض، فالقارئ بيقراه أسهل
  const digits = /^\d+$/.test(text) && text.length >= 4;
  let codes: number[];
  if (digits && text.length % 2 === 0) codes = [105, ...pairs(text)];
  else if (digits) codes = [104, text.charCodeAt(0) - 32, 99, ...pairs(text.slice(1))];
  else codes = [104, ...[...text].map((c) => c.charCodeAt(0) - 32)];
  const check = codes.reduce((s, c, i) => s + c * (i === 0 ? 1 : i), 0) % 103;
  return { text, pattern: [...codes, check, 106].map((c) => CODE128[c]).join('') };
}

function pairs(d: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < d.length; i += 2) out.push(Number(d.slice(i, i + 2)));
  return out;
}

export function Barcode({ value, height = 40 }: { value: string; height?: number }) {
  const { text, pattern } = barcodePattern(value);
  let x = 10;
  const bars: ReactNode[] = [];
  [...pattern].forEach((w, i) => {
    const width = Number(w);
    if (i % 2 === 0) bars.push(<rect key={i} x={x} y={0} width={width} height={height} />);
    x += width;
  });
  return (
    <svg className="barcode" viewBox={`0 0 ${x + 10} ${height}`} preserveAspectRatio="none" role="img" aria-label={text}>
      {bars}
    </svg>
  );
}
