// «استيراد من PDF» بالمواد: نشرة أسعار PDF ← أسطر بيراجعها الزبون ← نفس «استيراد من Excel».
import { useRef, useState } from 'react';
import { useCompany } from '../api';
import { CurrencySelect, Field, Modal } from './ui';
import type { PdfProgress } from '../pdf-import/read';

type Row = { on: boolean; name: string; category: string; price: string; extra: Record<string, string>; /** قيم أعمدة الأرقام (لتغيير عمود السعر) */ nums: Record<string, string> };
const AUTO = '__auto';
const PRICE_FIELDS = { 'سعر المبيع': 'سعر المبيع', 'سعر الجملة': 'سعر الجملة', 'سعر جملة الجملة': 'سعر جملة الجملة', 'سعر الوكيل': 'سعر الوكيل' } as const;
type PriceField = keyof typeof PRICE_FIELDS;

/** «32,000 ل.س» ← «32000» */
function numText(s: string): string {
  const t = s.replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[^\d.,-]/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return t.replace(/,/g, '');
  return t.replace(',', '.');
}

export function PdfImport({ onClose, onImport }: { onClose: () => void; onImport: (rows: Record<string, string | number>[]) => Promise<boolean> }) {
  const { state } = useCompany();
  const [progress, setProgress] = useState<PdfProgress | null>(null);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [extraCols, setExtraCols] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [currency, setCurrency] = useState(state.info!.baseCurrency);
  const [unit, setUnit] = useState('');
  const [priceField, setPriceField] = useState<PriceField>('سعر المبيع');
  const [busy, setBusy] = useState(false);
  const [diag, setDiag] = useState('');
  const [priceCols, setPriceCols] = useState<string[]>([]);
  const [priceCol, setPriceCol] = useState(AUTO);
  const [autoName, setAutoName] = useState('');
  const [locked, setLocked] = useState<{ file: File; wrong: boolean } | null>(null);
  const [password, setPassword] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const choose = () => {
    if (fileRef.current) fileRef.current.value = '';
    fileRef.current?.click();
  };

  const pick = async (file: File | undefined, pass?: string) => {
    if (!file) return;
    setError('');
    setDiag('');
    setRows(null);
    setLocked(null);
    setProgress({ stage: 'read', done: 0, total: 1 });
    try {
      const { readPdfFile, PdfPasswordError } = await import('../pdf-import/read');
      const { guessDefaults } = await import('../pdf-import/table');
      let t;
      try {
        t = await readPdfFile(new Uint8Array(await file.arrayBuffer()), setProgress, pass);
      } catch (e) {
        if (e instanceof PdfPasswordError) {
          setLocked({ file, wrong: e.wrong });
          return;
        }
        throw e;
      }
      if (!t.rows.length) {
        setError(t.ocrUsed || !t.diag || / t0 /.test(t.diag)
          ? 'ما قدرت إقرا مواد من الملف. إذا هو صورة ممسوحة، جرّب نسخة أوضح، أو صدّر النشرة لـ Excel واستوردها من «استيراد من Excel».'
          : 'ما لقيت مواد بالملف: لازم كل مادة يكون إلها اسم وسعر (رقم) بنفس السطر.');
        setDiag(t.diag ?? '');
        return;
      }
      const d = guessDefaults(t);
      if (d.currency && state.currencies[d.currency]) setCurrency(d.currency);
      setUnit(d.unit);
      setTitle(t.title.replace(/#UNKNOWN!?/g, '').trim());
      const extras = t.columns.filter((c) => !['الاسم', 'التصنيف', 'سعر المبيع'].includes(c) && t.rows.some((r) => String(r[c] ?? '').trim()));
      setExtraCols(extras);
      const pcs = (t.priceCols ?? []).filter((c) => extras.includes(c));
      setPriceCols(pcs);
      setPriceCol(AUTO);
      setAutoName(t.loose ? (t.headers[t.headers.length - 1] ?? '') : '');
      setRows(
        t.rows.map((r) => ({
          on: true,
          name: String(r['الاسم'] ?? ''),
          category: String(r['التصنيف'] ?? ''),
          price: r['سعر المبيع'] === undefined ? '' : String(r['سعر المبيع']),
          extra: Object.fromEntries(extras.map((c) => [c, String(r[c] ?? '')])),
          nums: Object.fromEntries([[AUTO, r['سعر المبيع'] === undefined ? '' : String(r['سعر المبيع'])], ...pcs.map((c) => [c, numText(String(r[c] ?? ''))])]),
        })),
      );
    } catch (e) {
      setError('ما قدرت إقرا الملف: ' + (e as Error).message);
    } finally {
      setProgress(null);
    }
  };

  const choosePriceCol = (col: string) => {
    setPriceCol(col);
    setRows((rs) => rs && rs.map((r) => ({ ...r, price: r.nums[col] ?? '' })));
  };
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs && rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const chosen = rows?.filter((r) => r.on && r.name.trim()) ?? [];

  const doImport = async () => {
    setBusy(true);
    try {
      const out = chosen.map((r) => ({
        الاسم: r.name.trim(),
        ...(r.category.trim() ? { التصنيف: r.category.trim() } : {}),
        ...(r.price.trim() ? { [PRICE_FIELDS[priceField]]: r.price.trim() } : {}),
        العملة: currency,
        ...(unit.trim() ? { الوحدة: unit.trim() } : {}),
      }));
      if (await onImport(out)) onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="استيراد مواد من PDF" onClose={onClose} width={rows ? 1100 : 560}>
      <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      {!rows && (
        <div className="pdf-import">
          <p className="muted">
            اختار أي نشرة أسعار PDF: جدول، أو قائمة (اسم وسعر بكل سطر)، أو نشرة ممسوحة كصورة. وزن بيقرا المواد والأسعار والتصنيفات، وبعدها بتراجعها
            قبل ما تنضاف.
          </p>
          <button className="primary pdf-pick" disabled={!!progress} onClick={choose}>
            اختيار ملف PDF
          </button>
          {progress && (
            <div className="pdf-progress">
              {progress.stage === 'read'
                ? 'عم إقرا الملف…'
                : progress.stage === 'scan'
                  ? `الملف صورة ممسوحة، عم إقرا الصفحات… ${progress.done} من ${progress.total}`
                  : `عم إقرا الحروف الناقصة كصورة… ${progress.done} من ${progress.total}`}
              <progress value={progress.stage === 'read' ? undefined : progress.done} max={progress.total || 1} />
            </div>
          )}
          {locked && !progress && (
            <form
              className="pdf-pass button-row"
              onSubmit={(e) => {
                e.preventDefault();
                void pick(locked.file, password);
              }}
            >
              <Field label={locked.wrong ? 'كلمة السر غلط، جرّب مرة تانية' : 'الملف محمي بكلمة سر، اكتبها'}>
                <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
              <button className="primary" disabled={!password}>
                فتح الملف
              </button>
            </form>
          )}
          {error && <p className="error-text">{error}</p>}
          {error && diag && <p className="muted small" dir="ltr" data-no-tr style={{ userSelect: 'text' }}>{diag}</p>}
        </div>
      )}
      {rows && (
        <div className="pdf-import">
          {title && <p className="muted">{title}</p>}
          <div className="form-grid">
            <Field label="السعر بالملف هو">
              <select value={priceField} onChange={(e) => setPriceField(e.target.value as PriceField)}>
                {Object.keys(PRICE_FIELDS).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </Field>
            <Field label="العملة">
              <CurrencySelect value={currency} onChange={setCurrency} />
            </Field>
            {priceCols.length > 0 && (
              <Field label="السعر من عمود">
                <select className="pdf-price-col" value={priceCol} onChange={(e) => choosePriceCol(e.target.value)}>
                  <option value={AUTO}>{autoName || 'السعر (تلقائي)'}</option>
                  {priceCols.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="الوحدة لكل المواد">
              <input value={unit} placeholder="قطعة" onChange={(e) => setUnit(e.target.value)} />
            </Field>
          </div>
          <p className="muted">
            {rows.length} سطر · راجع الأسماء (القراءة كصورة ممكن تغلط بحرف) وشيل الصح عن اللي ما بدك ياه. المواد الموجودة بنفس الاسم بتتحدّث أسعارها.
          </p>
          <div className="table-wrap pdf-rows">
            <table className="table">
              <thead>
                <tr>
                  <th>
                    <input type="checkbox" checked={rows.every((r) => r.on)} onChange={(e) => setRows(rows.map((r) => ({ ...r, on: e.target.checked })))} />
                  </th>
                  <th>الاسم</th>
                  <th>التصنيف</th>
                  <th>{priceField}</th>
                  {extraCols.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className={r.on ? '' : 'muted'}>
                    <td>
                      <input type="checkbox" checked={r.on} onChange={(e) => set(i, { on: e.target.checked })} />
                    </td>
                    <td>
                      <input className="pdf-name" value={r.name} onChange={(e) => set(i, { name: e.target.value })} />
                    </td>
                    <td>
                      <input className="pdf-cat" value={r.category} onChange={(e) => set(i, { category: e.target.value })} />
                    </td>
                    <td>
                      <input className="num-input pdf-price" inputMode="decimal" value={r.price} onChange={(e) => set(i, { price: e.target.value })} />
                    </td>
                    {extraCols.map((c) => (
                      <td key={c} className="muted">
                        {r.extra[c]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="button-row">
            <button className="primary" disabled={busy || !chosen.length} onClick={() => void doImport()}>
              استيراد {chosen.length} مادة
            </button>
            <button onClick={choose}>ملف تاني</button>
            <button onClick={onClose}>إلغاء</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
