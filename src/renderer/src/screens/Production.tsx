import { useMemo, useState } from 'react';
import { dateText, money, qtyText, today, uid, useCompany } from '../api';
import { askConfirm, Empty, Field, itemOptions, Modal, normalize, PageHeader, Picker } from '../components/ui';
import { DocHeader, PrintButtons } from '../components/print';
import type { Production as ProductionRec } from '../../../core';
import { Icon } from '../components/icons';
import { extraRowsOf, ProductionExtrasEditor, productionExtrasOf, type ExtraCostRow } from '../components/ProductionExtras';

/** الإنتاج (أفران، حلويات، تصنيع بسيط): مواد أولية ← منتج جاهز بتكلفته الحقيقية. */
export function Production() {
  const { state, call, notify, can } = useCompany();
  const [date, setDate] = useState(today());
  const [rows, setRows] = useState<{ key: string; itemId: string; qty: string }[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  // البيان (تفاصيل الطبخة) والتكاليف غير المخزنية (كهربا، أجار...)
  const [memo, setMemo] = useState('');
  const [search, setSearch] = useState('');
  const [extras, setExtras] = useState<ExtraCostRow[]>([]);
  // الكميات الحقيقية اللي دخلت بالطبخة (null = حسب الوصفة)
  const [custom, setCustom] = useState<{ key: string; itemId: string; qty: string }[] | null>(null);
  const rawOptions = useMemo(() => itemOptions(state, (i) => i.kind === 'stock'), [state]);
  const canManage = can('production.manage');
  const products = useMemo(() => itemOptions(state, (i) => i.kind === 'stock' && !!i.recipe?.length), [state]);
  const showCost = can('costs.view');

  // المواد الأولية المطلوبة حسب الوصفات
  const needs = new Map<string, number>();
  for (const r of rows) {
    for (const line of state.items[r.itemId]?.recipe ?? []) needs.set(line.itemId, (needs.get(line.itemId) ?? 0) + line.qty * (Number(r.qty) || 0));
  }
  const fromRecipe = () => [...needs].map(([itemId, q]) => ({ key: `r:${itemId}`, itemId, qty: String(Math.round(q * 1000) / 1000) }));
  const inputs = custom ?? fromRecipe();
  const editInputs = (next: { key: string; itemId: string; qty: string }[]) => setCustom(next);
  const reset = () => {
    setRows([]);
    setCustom(null);
    setEditing(null);
    setMemo('');
    setExtras([]);
  };

  return (
    <div className="page">
      <PageHeader title="الإنتاج" />
      <section className="card">
        {products.length === 0 ? (
          <Empty>أضف وصفة إنتاج للمنتجات من شاشة المواد (تبويب "وصفة الإنتاج")</Empty>
        ) : (
          <>
            {editing && (
              <p className="notice">
                عم تعدّل عملية الإنتاج رقم {state.productions.find((p) => p.id === editing)?.number}: القديمة بتنلغى (المواد الأولية بترجع) وبتنسجّل الجديدة.{' '}
                <button className="link" onClick={() => { reset(); setDate(today()); }}>
                  إلغاء التعديل
                </button>
              </p>
            )}
            <div className="form-grid four">
              <Field label="التاريخ">
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="البيان" wide>
                <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="تفاصيل وشرح الطبخة (اختياري)" />
              </Field>
            </div>
            <table className="table lines">
              <thead>
                <tr>
                  <th>المنتج</th>
                  <th>الكمية المنتجة</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td>{state.items[r.itemId]?.name}</td>
                    <td>
                      <input className="num-input" value={r.qty} onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, qty: e.target.value } : x)))} inputMode="decimal" />{' '}
                      {state.items[r.itemId]?.unit}
                    </td>
                    <td>
                      <button className="icon" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
                        <Icon name="close" size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Picker options={products} value={null} placeholder="+ أضف منتجاً" onChange={(id) => id && setRows([...rows, { key: uid(), itemId: id, qty: '1' }])} />
            {(inputs.length > 0 || rows.length > 0) && (
              <>
                <h4>المواد الأولية {custom ? '(الكميات الحقيقية بالطبخة)' : 'حسب الوصفة'}</h4>
                <p className="muted">فيك تعدّل كمية أي مادة حسب شو دخل فعلاً بالطبخة، أو تضيف مادة ما كانت بالوصفة.</p>
                <table className="table compact production-inputs">
                  <thead>
                    <tr>
                      <th>المادة</th>
                      <th className="num">الكمية</th>
                      <th className="num">المتوفر</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {inputs.map((r) => {
                      const have = state.stock[r.itemId]?.totalQty ?? 0;
                      return (
                        <tr key={r.key}>
                          <td>{state.items[r.itemId]?.name}</td>
                          <td className="num">
                            <input className="num-input" aria-label={`كمية ${state.items[r.itemId]?.name ?? ''}`} value={r.qty} inputMode="decimal" onChange={(e) => editInputs(inputs.map((x) => (x.key === r.key ? { ...x, qty: e.target.value } : x)))} />{' '}
                            {state.items[r.itemId]?.unit}
                          </td>
                          <td className={`num ${have < (Number(r.qty) || 0) ? 'bad' : ''}`}>{qtyText(have)}</td>
                          <td>
                            <button className="icon" title="شيل المادة" onClick={() => editInputs(inputs.filter((x) => x.key !== r.key))}>
                              <Icon name="close" size={16} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div className="button-row">
                  <Picker options={rawOptions} value={null} placeholder="+ مادة أولية" onChange={(id) => id && editInputs([...inputs, { key: uid(), itemId: id, qty: '1' }])} />
                  {custom && needs.size > 0 && (
                    <button type="button" className="link" onClick={() => setCustom(null)}>
                      رجّع الكميات حسب الوصفة
                    </button>
                  )}
                </div>
              </>
            )}
            {rows.length > 0 && <ProductionExtrasEditor state={state} rows={extras} onChange={setExtras} />}
            <div className="form-actions">
              <button
                className="primary"
                disabled={!rows.length}
                onClick={async () => {
                  const manual = custom ? inputs.filter((x) => Number(x.qty) > 0).map((x) => ({ itemId: x.itemId, qty: Number(x.qty) })) : null;
                  if (custom && !manual!.length) return notify('حط كمية لمادة أولية وحدة على الأقل', 'error');
                  let extraCosts;
                  try {
                    extraCosts = productionExtrasOf(state, extras);
                  } catch (e) {
                    return notify((e as Error).message, 'error');
                  }
                  const draft = { date, outputs: rows.map((r) => ({ itemId: r.itemId, qty: Number(r.qty) })), ...(manual ? { inputs: manual } : {}), ...(memo.trim() ? { memo: memo.trim() } : {}), ...(extraCosts.length ? { extras: extraCosts } : {}) };
                  const res = editing ? await call('editProduction', editing, draft) : await call('postProduction', draft);
                  if (res) {
                    notify(editing ? 'تم تعديل الإنتاج' : 'تم تسجيل الإنتاج');
                    reset();
                  }
                }}
              >
                {editing ? 'حفظ التعديل' : 'تسجيل الإنتاج'}
              </button>
            </div>
          </>
        )}
      </section>
      <section className="card">
        <h3>آخر عمليات الإنتاج</h3>
        {state.productions.length > 0 && <input className="production-search" data-production-search type="search" placeholder="ابحث برقم العملية أو المنتج أو المادة الخام أو البيان..." value={search} onChange={(e) => setSearch(e.target.value)} />}
        {state.productions.length === 0 ? (
          <p className="muted">لا يوجد</p>
        ) : (
          <table className="table compact">
            <thead>
              <tr>
                <th>رقم</th>
                <th>التاريخ</th>
                <th>المنتجات</th>
                {showCost && <th className="num">التكلفة</th>}
                <th />
              </tr>
            </thead>
            <tbody>
              {[...state.productions].filter((p) => !(p.voided && state.productions.some((x) => x.replaces === p.id))).filter((p) => productionMatches(state, p, search)).sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number).slice(0, search.trim() ? 500 : 100).map((p) => (
                <tr key={p.id} className={p.voided ? 'voided' : ''}>
                  <td>{p.number}</td>
                  <td>{dateText(p.date)}</td>
                  <td>
                    {p.outputs.map((o) => `${state.items[o.itemId]?.name} × ${qtyText(o.qty)}`).join('، ')}
                    {p.voided && <small className="muted"> (ملغاة)</small>}
                    {p.memo && !/^إنتاج رقم \d+$/.test(p.memo) && <small className="muted production-memo"><br />{p.memo}</small>}
                  </td>
                  {showCost && <td className="num">{money(state, p.outputs.reduce((s, o) => s + o.cost, 0))}</td>}
                  <td className="row-actions">
                      <button className="link" onClick={() => setViewing(p.id)}>
                        معاينة
                      </button>{' '}
                      {canManage && !p.voided && (
                        <>
                          <button
                            className="link"
                            onClick={() => {
                              setEditing(p.id);
                              setDate(p.date);
                              setMemo(/^إنتاج رقم \d+$/.test(p.memo) ? '' : p.memo);
                              setExtras(extraRowsOf(state, p.extras));
                              setRows(p.outputs.map((o) => ({ key: uid(), itemId: o.itemId, qty: String(o.qty) })));
                              // إذا الكميات انعدّلت يدوياً وقتها منرجّعها متل ما هي، وإلا منضل على الوصفة (فتغيير كمية المنتج بيغيّرها)
                              const byRecipe = new Map<string, number>();
                              for (const o of p.outputs) for (const l of state.items[o.itemId]?.recipe ?? []) byRecipe.set(l.itemId, (byRecipe.get(l.itemId) ?? 0) + l.qty * o.qty);
                              const same = p.inputs.length === byRecipe.size && p.inputs.every((i) => Math.abs((byRecipe.get(i.itemId) ?? -1) - i.qty) < 1e-6);
                              setCustom(same ? null : p.inputs.map((i) => ({ key: uid(), itemId: i.itemId, qty: String(i.qty) })));
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                          >
                            تعديل
                          </button>{' '}
                          <button
                            className="link danger"
                            onClick={async () => {
                              if (!(await askConfirm(`إلغاء عملية الإنتاج رقم ${p.number}؟ المواد الأولية بترجع للمخزون والمنتج بيطلع منه.`))) return;
                              if (await call('voidProduction', p.id)) notify('انلغت عملية الإنتاج');
                            }}
                          >
                            إلغاء
                          </button>
                        </>
                      )}
                    </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {viewing && state.productions.find((p) => p.id === viewing) && (
        <ProductionView p={state.productions.find((p) => p.id === viewing)!} showCost={showCost} onClose={() => setViewing(null)} />
      )}
    </div>
  );
}

/** معاينة عملية إنتاج: المنتجات والمواد الأولية اللي انصرفت وتكلفتها، مع طباعة وPDF. */
function ProductionView({ p, showCost, onClose }: { p: ProductionRec; showCost: boolean; onClose: () => void }) {
  const { state } = useCompany();
  const name = (id: string) => state.items[id]?.name ?? '—';
  const unit = (id: string) => state.items[id]?.unit ?? '';
  const total = p.outputs.reduce((s, o) => s + o.cost, 0);
  const inputsCost = p.inputs.reduce((s, i) => s + i.cost, 0);
  const wh = Object.keys(state.warehouses).length > 1 ? state.warehouses[p.warehouseId]?.name : undefined;
  return (
    <Modal title={`عملية الإنتاج رقم ${p.number}`} onClose={onClose} width={760}>
      <div className="toolbar no-print">
        <PrintButtons kind="report" name={`عملية إنتاج ${p.number}`} papers={['a4', 'a5', 'a6', '80mm']} />
      </div>
      <div className="print-area">
        <DocHeader title={`عملية إنتاج رقم ${p.number}`}>
          <div>التاريخ: {dateText(p.date)}</div>
          {wh && <div>المستودع: {wh}</div>}
          {p.voided && <div className="danger">ملغاة بتاريخ {dateText(p.voided.date)}</div>}
        </DocHeader>
        <h3>المنتجات</h3>
        <table className="table compact">
          <thead>
            <tr>
              <th>المنتج</th>
              <th className="num">الكمية</th>
              {showCost && <th className="num">تكلفة الوحدة</th>}
              {showCost && <th className="num">التكلفة</th>}
            </tr>
          </thead>
          <tbody>
            {p.outputs.map((o, i) => (
              <tr key={i}>
                <td>
                  {name(o.itemId)}
                  {(o.batch || o.expiry) && <small className="muted"> · {o.expiry ? `صلاحية ${dateText(o.expiry)}` : o.batch}</small>}
                </td>
                <td className="num">
                  {qtyText(o.qty)} {unit(o.itemId)}
                </td>
                {showCost && <td className="num">{money(state, o.qty ? Math.round(o.cost / o.qty) : 0)}</td>}
                {showCost && <td className="num">{money(state, o.cost)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        <h3>المواد الأولية اللي انصرفت</h3>
        <table className="table compact">
          <thead>
            <tr>
              <th>المادة</th>
              <th className="num">الكمية</th>
              {showCost && <th className="num">التكلفة</th>}
            </tr>
          </thead>
          <tbody>
            {p.inputs.map((i, k) => (
              <tr key={k}>
                <td>{name(i.itemId)}</td>
                <td className="num">
                  {qtyText(i.qty)} {unit(i.itemId)}
                </td>
                {showCost && <td className="num">{money(state, i.cost)}</td>}
              </tr>
            ))}
          </tbody>
          {showCost && (
            <tfoot>
              <tr>
                <td>المجموع</td>
                <td />
                <td className="num">{money(state, inputsCost)}</td>
              </tr>
            </tfoot>
          )}
        </table>
        {p.extras?.length ? (
          <>
            <h3>تكاليف غير مخزنية</h3>
            <table className="table compact">
              <tbody>
                {p.extras.map((x, k) => (
                  <tr key={k}>
                    <td>{x.memo || state.accounts[x.accountId]?.name}</td>
                    <td className="muted">{x.memo ? state.accounts[x.accountId]?.name : ''}</td>
                    {showCost && <td className="num">{money(state, x.amount)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : null}
        {showCost && (
          <p style={{ marginTop: 12 }}>
            <strong>تكلفة الإنتاج الكلية: {money(state, total)}</strong>
          </p>
        )}
        {p.memo && <p className="muted">{p.memo}</p>}
      </div>
    </Modal>
  );
}

/** البحث بعمليات الإنتاج: الرقم، التاريخ، المنتجات، المواد الخام، البيان (كل الكلمات لازم تكون موجودة) */
function productionMatches(state: ReturnType<typeof useCompany>['state'], p: ProductionRec, q: string): boolean {
  const words = q.split(/\s+/).map(normalize).filter(Boolean);
  if (!words.length) return true;
  const names = [...p.outputs, ...p.inputs].map((x) => { const it = state.items[x.itemId]; return `${it?.name ?? ''} ${it?.code ?? ''}`; });
  const hay = normalize([String(p.number), p.date, dateText(p.date), p.memo ?? '', ...names].join(' '));
  return words.every((w) => hay.includes(w));
}
