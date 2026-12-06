// تكاليف غير مخزنية على الإنتاج (كهربا، غاز، أجار، أجور): بتنضاف لتكلفة المنتج.
// الحساب: مصروف (بيتحمّل عالمنتج بدل ما يضل مصروف) أو صندوق (دفعتها هلق).
import type { CompanyState, ProductionExtra } from '../../../core';
import { cashBoxes } from '../../../core';
import { money, parseAmount, toInput, uid } from '../api';
import { Icon } from './icons';

export interface ExtraCostRow {
  key: string;
  accountId: string;
  amount: string;
  memo: string;
}

const SKIP = ['5101', '5301', '5402', '5403', '5404'];

export function productionExtraAccounts(state: CompanyState) {
  const expenses = Object.values(state.accounts)
    .filter((a) => a.type === 'expense' && !a.isGroup && !a.archived && !SKIP.includes(a.id))
    .sort((a, b) => a.id.localeCompare(b.id));
  const boxes = cashBoxes(state).filter((a) => !a.archived && !a.isGroup);
  return { expenses, boxes };
}

function defaultAccount(state: CompanyState): string {
  const { expenses, boxes } = productionExtraAccounts(state);
  return (expenses.find((a) => /تشغيل|إنتاج|انتاج|صناعي/.test(a.name)) ?? expenses.find((a) => /عامة|متفرقة|أخرى/.test(a.name)) ?? expenses[0] ?? boxes[0])?.id ?? '';
}

export const extraRowsOf = (state: CompanyState, extras: ProductionExtra[] | undefined): ExtraCostRow[] =>
  (extras ?? []).map((x) => ({ key: uid(), accountId: x.accountId, amount: toInput(state, x.amount, state.info!.baseCurrency), memo: x.memo ?? '' }));

/** الصفوف المعبّاية ← تكاليف الإنتاج (والمبلغ الغلط بيرمي خطأ مفهوم) */
export function productionExtrasOf(state: CompanyState, rows: ExtraCostRow[]): ProductionExtra[] {
  const out: ProductionExtra[] = [];
  rows.forEach((r, i) => {
    if (!r.amount.trim()) return;
    let amount: number;
    try {
      amount = parseAmount(state, r.amount, state.info!.baseCurrency);
    } catch {
      throw new Error(`التكلفة الإضافية ${i + 1}: المبلغ مش مفهوم`);
    }
    if (!(amount > 0)) return;
    if (!r.accountId) throw new Error(`التكلفة الإضافية ${i + 1}: اختار الحساب`);
    out.push({ accountId: r.accountId, amount, ...(r.memo.trim() ? { memo: r.memo.trim() } : {}) });
  });
  return out;
}

export function extrasTotal(state: CompanyState, rows: ExtraCostRow[]): number {
  let t = 0;
  for (const r of rows) {
    try {
      if (r.amount.trim()) t += Math.max(0, parseAmount(state, r.amount, state.info!.baseCurrency));
    } catch {
      /* بيبيّن الخطأ وقت الحفظ */
    }
  }
  return t;
}

export function ProductionExtrasEditor({ state, rows, onChange }: { state: CompanyState; rows: ExtraCostRow[]; onChange: (rows: ExtraCostRow[]) => void }) {
  const { expenses, boxes } = productionExtraAccounts(state);
  const on = rows.length > 0;
  const set = (key: string, patch: Partial<ExtraCostRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const add = () => onChange([...rows, { key: uid(), accountId: defaultAccount(state), amount: '', memo: '' }]);
  const total = extrasTotal(state, rows);
  return (
    <div className="production-extras">
      <label className="check">
        <input type="checkbox" checked={on} onChange={(e) => (e.target.checked ? add() : onChange([]))} /> إضافة تكاليف غير مخزنية للإنتاج (كهربا، غاز، أجار، أجور)
      </label>
      {on && (
        <>
          <p className="muted">بتنضاف على تكلفة المنتج. إذا المصروف مسجّل قبل (فاتورة كهربا مثلاً) اختار حسابه وبيتحمّل عالمنتج؛ وإذا دفعتها هلق اختار الصندوق.</p>
          <table className="table compact">
            <thead>
              <tr>
                <th>البيان</th>
                <th>الحساب</th>
                <th className="num">المبلغ</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td>
                    <input value={r.memo} onChange={(e) => set(r.key, { memo: e.target.value })} placeholder="مثلاً: كهربا" />
                  </td>
                  <td>
                    <select value={r.accountId} onChange={(e) => set(r.key, { accountId: e.target.value })} aria-label="الحساب">
                      <optgroup label="من مصروف (بيتحمّل عالمنتج)">
                        {expenses.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </optgroup>
                      {boxes.length > 0 && (
                        <optgroup label="دفعتها هلق من صندوق">
                          {boxes.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </td>
                  <td className="num">
                    <input className="num-input" inputMode="decimal" value={r.amount} onChange={(e) => set(r.key, { amount: e.target.value })} aria-label="المبلغ" autoFocus={!r.amount} />
                  </td>
                  <td>
                    <button type="button" className="icon" title="حذف" onClick={() => onChange(rows.filter((x) => x.key !== r.key))}>
                      <Icon name="close" size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            {rows.length > 1 && (
              <tfoot>
                <tr>
                  <td colSpan={2}>المجموع</td>
                  <td className="num">{money(state, total)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
          <button type="button" className="small" onClick={add}>
            <Icon name="plus" size={14} /> تكلفة تانية
          </button>
        </>
      )}
    </div>
  );
}
