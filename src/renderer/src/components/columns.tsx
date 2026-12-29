// اختيار الأعمدة: لملفات Excel (لكل ملف لحالو) ولجدول المواد بالفاتورة وعرض السعر المطبوعين.
// الاختيار محفوظ على هالجهاز (localStorage)، وما بيغيّر شي بالبيانات.
import { useEffect, useState } from 'react';
import type { Item } from '../../../core';
import type { ExportSheet } from '../api';
import { Modal } from './ui';

const EVT = 'wazn-columns';
const read = <T,>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* ما في تخزين: بيضل الاختيار لهالمرة */
  }
  window.dispatchEvent(new Event(EVT));
};
function useStored<T>(key: string, fallback: T): T {
  const [v, setV] = useState<T>(() => read(key, fallback));
  useEffect(() => {
    const on = () => setV(read(key, fallback));
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return v;
}

// ===== Excel =====

const exportKey = (name: string) => `wazn.exportCols.${name.replace(/\s+\d+$/, '')}`;

/** بيشيل الأعمدة اللي انشالت من «الأعمدة» لهالملف. */
export function applyExportColumns(name: string, sheets: ExportSheet[]): ExportSheet[] {
  const hidden = new Set(read<string[]>(exportKey(name), []));
  if (!hidden.size) return sheets;
  return sheets.map((s) => {
    const columns = s.columns.filter((c) => !hidden.has(c.header));
    return { ...s, columns: columns.length ? columns : s.columns };
  });
}

/** زر «الأعمدة» جنب Excel: كل عمود بالملف مع صح، والمشال ما بيطلع بالملف. */
export function ExportColumnsButton({ name, sheets }: { name: string; sheets: () => ExportSheet[] }) {
  const [open, setOpen] = useState<string[] | null>(null);
  const hidden = useStored<string[]>(exportKey(name), []);
  const show = () => {
    const seen = new Set<string>();
    const all: string[] = [];
    for (const s of sheets()) for (const c of s.columns) if (!seen.has(c.header)) seen.add(c.header), all.push(c.header);
    setOpen(all);
  };
  return (
    <>
      <button type="button" className="ghost" onClick={show} data-export-cols title="اختار الأعمدة اللي بتطلع بملف Excel">
        الأعمدة{hidden.length ? ` (−${hidden.length})` : ''}
      </button>
      {open && (
        <ColumnsModal
          title="أعمدة ملف Excel"
          options={open.map((h) => ({ key: h, label: h }))}
          isOn={(k) => !hidden.includes(k)}
          onToggle={(k, on) => write(exportKey(name), on ? hidden.filter((h) => h !== k) : [...hidden, k])}
          onAll={(on) => write(exportKey(name), on ? [] : open.slice(1))}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

// ===== الطباعة (الفاتورة وعرض السعر) =====

export type DocColumn = 'code' | 'partNumber' | 'barcode' | 'brand' | 'category' | 'unit' | 'qty' | 'price' | 'discount' | 'consumer' | 'total' | 'image' | 'details';

export const DOC_COLUMNS: { key: DocColumn; label: string; extra?: boolean }[] = [
  { key: 'code', label: 'الرمز', extra: true },
  { key: 'partNumber', label: 'رقم القطعة', extra: true },
  { key: 'barcode', label: 'الباركود', extra: true },
  { key: 'brand', label: 'الماركة', extra: true },
  { key: 'category', label: 'التصنيف', extra: true },
  { key: 'unit', label: 'الوحدة', extra: true },
  { key: 'qty', label: 'الكمية' },
  { key: 'price', label: 'السعر' },
  { key: 'discount', label: 'الخصم', extra: true },
  { key: 'consumer', label: 'سعر المستهلك' },
  { key: 'total', label: 'المجموع' },
  { key: 'image', label: 'صورة المادة' },
  { key: 'details', label: 'التفاصيل تحت المادة (رقم القطعة، الدفعة، الأرقام التسلسلية، الملاحظة)' },
];

/** الأعمدة الإضافية بتنطفي بالأول، والأساسية شغّالة؛ المحفوظ = اللي تغيّر عن هيك. */
interface DocCols {
  on: DocColumn[];
  off: DocColumn[];
}
const DOC_KEY = 'wazn.docCols';

export function docColumnOn(cols: DocCols, key: DocColumn): boolean {
  const extra = DOC_COLUMNS.find((c) => c.key === key)?.extra;
  return extra ? cols.on.includes(key) : !cols.off.includes(key);
}

export function useDocColumns(): (key: DocColumn) => boolean {
  const cols = useStored<DocCols>(DOC_KEY, { on: [], off: [] });
  return (key) => docColumnOn(cols, key);
}

/** قيم الأعمدة الإضافية لمادة السطر. */
export function itemColumns(item: Item | null | undefined, unit?: string): Partial<Record<DocColumn, string>> {
  return {
    ...(item?.code ? { code: item.code } : {}),
    ...(item?.partNumber ? { partNumber: item.partNumber } : {}),
    ...(item?.barcode ? { barcode: item.barcode } : {}),
    ...(item?.brand ? { brand: item.brand } : {}),
    ...(item?.category ? { category: item.category } : {}),
    ...(unit || item?.unit ? { unit: unit || item!.unit } : {}),
  };
}

/** زر «أعمدة الطباعة» بشاشة الفاتورة وعرض السعر. */
export function DocColumnsButton() {
  const [open, setOpen] = useState(false);
  const cols = useStored<DocCols>(DOC_KEY, { on: [], off: [] });
  const set = (key: DocColumn, on: boolean) => {
    const extra = DOC_COLUMNS.find((c) => c.key === key)?.extra;
    const next = extra ? { ...cols, on: on ? [...cols.on.filter((k) => k !== key), key] : cols.on.filter((k) => k !== key) } : { ...cols, off: on ? cols.off.filter((k) => k !== key) : [...cols.off.filter((k) => k !== key), key] };
    write(DOC_KEY, next);
  };
  return (
    <>
      <button type="button" className="ghost" onClick={() => setOpen(true)} data-doc-cols title="اختار الأعمدة اللي بتنطبع بجدول المواد">
        أعمدة الطباعة
      </button>
      {open && (
        <ColumnsModal
          title="أعمدة جدول المواد بالطباعة"
          hint="بيمشي على كل الفواتير وعروض الأسعار على هالجهاز. اسم المادة دايماً بينطبع."
          options={DOC_COLUMNS}
          isOn={(k) => docColumnOn(cols, k as DocColumn)}
          onToggle={(k, on) => set(k as DocColumn, on)}
          onAll={(on) => write(DOC_KEY, on ? { on: DOC_COLUMNS.filter((c) => c.extra).map((c) => c.key), off: [] } : { on: [], off: [] })}
          allLabel={['كلهن', 'الافتراضي']}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function ColumnsModal({ title, hint, options, isOn, onToggle, onAll, allLabel = ['كلهن', 'بس الأول'], onClose }: { title: string; hint?: string; options: { key: string; label: string }[]; isOn: (k: string) => boolean; onToggle: (k: string, on: boolean) => void; onAll: (on: boolean) => void; allLabel?: [string, string]; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose} width={460}>
      {hint && <p className="muted">{hint}</p>}
      <div className="columns-pick" data-columns-pick>
        {options.map((o) => (
          <label key={o.key} className="check">
            <input type="checkbox" checked={isOn(o.key)} onChange={(e) => onToggle(o.key, e.target.checked)} data-col={o.key} /> {o.label}
          </label>
        ))}
      </div>
      <div className="button-row">
        <button type="button" className="ghost" onClick={() => onAll(true)}>
          {allLabel[0]}
        </button>
        <button type="button" className="ghost" onClick={() => onAll(false)}>
          {allLabel[1]}
        </button>
        <button type="button" className="primary" onClick={onClose}>
          تم
        </button>
      </div>
    </Modal>
  );
}
