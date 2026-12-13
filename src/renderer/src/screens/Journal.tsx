import { Fragment, useEffect, useMemo, useState } from 'react';
import type { JournalEntry } from '../../../core';
import { dateText, major, money, parseAmount, toInput, today, uid, useCompany } from '../api';
import { ExportButtons } from '../components/print';
import { ConfirmButton, CurrencySelect, Field, matches, PageHeader, partyOptions, Picker, SearchBox } from '../components/ui';
import { Icon } from '../components/icons';
import { useSticky } from '../components/sticky';

interface Row {
  key: string;
  accountId: string | null;
  partyId: string | null;
  debit: string;
  credit: string;
  memo: string;
}

const emptyRow = (): Row => ({ key: uid(), accountId: null, partyId: null, debit: '', credit: '', memo: '' });

/** القيود اليدوية (تسويات، رواتب، استهلاك...) وسجل كل القيود. */
export function Journal({ editId }: { editId?: string } = {}) {
  const { state, call, notify, can, navigate } = useCompany();
  const base = state.info!.baseCurrency;
  const [date, setDate] = useState(today());
  const [memo, setMemo] = useState('');
  const [currency, setCurrency] = useState(base);
  const [rows, setRows] = useState<Row[]>([emptyRow(), emptyRow()]);
  const [query, setQuery] = useSticky('journal.query', '', undefined, false, true);
  const [openId, setOpenId] = useState<string | null>(null);
  // تعديل قيد يدوي: بيتعبّى بالفورم، والحفظ بيلغي القديم بتاريخه وبيسجّل الجديد
  const [editing, setEditing] = useState<JournalEntry | null>(null);
  const startEdit = (e: JournalEntry) => {
    const cur = e.lines[0]?.currency ?? base;
    setEditing(e);
    setDate(e.date);
    setMemo(e.memo);
    setCurrency(cur);
    setRows([
      ...e.lines.map((l) => ({ key: uid(), accountId: l.accountId, partyId: l.partyId ?? null, debit: l.debit ? toInput(state, l.debit, l.currency) : '', credit: l.credit ? toInput(state, l.credit, l.currency) : '', memo: l.memo ?? '' })),
      emptyRow(),
    ]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  useEffect(() => {
    if (!editId) return;
    const e = state.entries.find((x) => x.id === editId);
    if (e && e.source?.type === 'manual' && !state.voided[e.id] && !e.voidOf) startEdit(e);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);
  const invoicesById = useMemo(() => Object.fromEntries(state.invoices.map((i) => [i.id, i])), [state.invoices]);
  /** مبلغ القيد متل ما بيعرفه الزبون: قيد الفاتورة = إجمالي الفاتورة (بدون سطور التكلفة والمخزون). */
  const amountOf = (e: JournalEntry): { text: string; hint?: string } => {
    const inv = e.source?.type === 'invoice' ? invoicesById[e.source.id] : undefined;
    if (inv) {
      const cost = e.lines.filter((l) => /^5101/.test(l.accountId)).reduce((x, l) => x + l.baseDebit - l.baseCredit, 0);
      return { text: money(state, inv.total, inv.currency), ...(cost ? { hint: `تكلفة البضاعة: ${money(state, Math.abs(cost))}` } : {}) };
    }
    return { text: money(state, e.lines.reduce((x, l) => x + l.baseDebit, 0)) };
  };

  const accountOpts = useMemo(
    () =>
      Object.values(state.accounts)
        .filter((a) => !a.isGroup && !a.archived)
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((a) => ({ id: a.id, label: `${a.id} — ${a.name}`, ...(a.currency ? { hint: a.currency } : {}) })),
    [state.accounts],
  );
  const parse = (v: string) => {
    try {
      return parseAmount(state, v, currency);
    } catch {
      return NaN;
    }
  };
  const totalDebit = rows.reduce((s, r) => s + (parse(r.debit) || 0), 0);
  const totalCredit = rows.reduce((s, r) => s + (parse(r.credit) || 0), 0);
  const setRow = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const entries = useMemo(
    () =>
      // من الأحدث بالتاريخ، وبنفس اليوم الأحدث تسجيلاً (حتى القيد بتاريخ قديم ما يطلع فوق)
      [...state.entries]
        .sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number)
        .filter((e) =>
          matches(
            query,
            e.number,
            e.memo,
            e.date,
            // أي اسم (زبون، مورد، صندوق، حساب)، وبيان السطر، والمبلغ بالأرقام العادية
            ...e.lines.flatMap((l) => [state.accounts[l.accountId]?.name, l.accountId, l.partyId ? state.parties[l.partyId]?.name : undefined, l.memo, l.debit ? toInput(state, l.debit, l.currency) : undefined, l.credit ? toInput(state, l.credit, l.currency) : undefined]),
          ),
        )
        .slice(0, query.trim() ? 1000 : 300),
    [state.entries, state.accounts, state.parties, query],
  );

  const save = async () => {
    const lines = rows
      .filter((r) => r.accountId && (r.debit || r.credit))
      .map((r) => ({
        accountId: r.accountId!,
        ...(r.debit ? { debit: parse(r.debit) } : {}),
        ...(r.credit ? { credit: parse(r.credit) } : {}),
        currency,
        ...(r.partyId ? { partyId: r.partyId } : {}),
        ...(r.memo ? { memo: r.memo } : {}),
      }));
    if (lines.some((l) => Number.isNaN(l.debit ?? 0) || Number.isNaN(l.credit ?? 0))) return notify('مبلغ غير صالح', 'error');
    const draft = { date, memo: memo.trim() || 'قيد يدوي', lines };
    if (editing ? await call('editEntry', editing.id, draft) : await call('postEntry', { ...draft, source: { type: 'manual', id: uid() } })) {
      notify(editing ? 'تم تعديل القيد' : 'تم حفظ القيد');
      setEditing(null);
      setRows([emptyRow(), emptyRow()]);
      setMemo('');
    }
  };

  return (
    <div className="page">
      <PageHeader title="القيود اليومية" />
      {can('journal.create') && (
        <section className="card">
          <h3>{editing ? `تعديل القيد رقم ${editing.number}` : 'قيد يدوي جديد'}</h3>
          {editing && (
            <div className="banner draft-banner">
              لما تحفظ، القيد القديم بينلغى بتاريخه وبينسجّل الجديد.{' '}
              <button type="button" className="ghost small" onClick={() => (setEditing(null), setRows([emptyRow(), emptyRow()]), setMemo(''))}>
                إلغاء التعديل
              </button>
            </div>
          )}
          <div className="form-grid four">
            <Field label="التاريخ">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="العملة">
              <CurrencySelect value={currency} onChange={setCurrency} />
            </Field>
            <Field label="البيان" wide>
              <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="رواتب شهر، تسوية، استهلاك أصول..." />
            </Field>
          </div>
          <table className="table lines">
            <thead>
              <tr>
                <th style={{ width: '32%' }}>الحساب</th>
                <th>العميل / المورد (اختياري)</th>
                <th>مدين</th>
                <th>دائن</th>
                <th>ملاحظة</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td data-label="الحساب">
                    <Picker options={accountOpts} value={r.accountId} onChange={(id) => setRow(r.key, { accountId: id })} placeholder="اختر الحساب" />
                  </td>
                  <td data-label="العميل / المورد (اختياري)">{(r.accountId === '1103' || r.accountId === '2101') && <Picker options={partyOptions(state)} value={r.partyId} onChange={(id) => setRow(r.key, { partyId: id })} />}</td>
                  <td data-label="مدين">
                    <input className="num-input" value={r.debit} onChange={(e) => setRow(r.key, { debit: e.target.value, credit: '' })} inputMode="decimal" placeholder="مدين" aria-label="مدين" />
                  </td>
                  <td data-label="دائن">
                    <input className="num-input" value={r.credit} onChange={(e) => setRow(r.key, { credit: e.target.value, debit: '' })} inputMode="decimal" placeholder="دائن" aria-label="دائن" />
                  </td>
                  <td data-label="ملاحظة">
                    <input value={r.memo} onChange={(e) => setRow(r.key, { memo: e.target.value })} placeholder="ملاحظة" aria-label="ملاحظة" />
                  </td>
                  <td>
                    <button className="icon" onClick={() => setRows((rs) => (rs.length > 2 ? rs.filter((x) => x.key !== r.key) : rs))}>
                      <Icon name="close" size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>
                  <button onClick={() => setRows([...rows, emptyRow()])}>+ سطر</button>
                </td>
                <td>المجموع</td>
                <td className="num">{money(state, totalDebit, currency)}</td>
                <td className="num">{money(state, totalCredit, currency)}</td>
                <td className={totalDebit === totalCredit && totalDebit > 0 ? 'good' : 'bad'}>{totalDebit === totalCredit ? (totalDebit > 0 ? 'متوازن ✓' : '') : `الفرق ${money(state, Math.abs(totalDebit - totalCredit), currency)}`}</td>
                <td />
              </tr>
            </tfoot>
          </table>
          <div className="form-actions">
            <button className="primary" disabled={totalDebit !== totalCredit || totalDebit === 0} onClick={save}>
              حفظ القيد
            </button>
          </div>
        </section>
      )}

      <section className="card">
        <div className="panel-header">
          <h3>سجل القيود</h3>
          <ExportButtons
            name="دفتر اليومية"
            sheets={() => [
              {
                name: 'اليومية',
                columns: [
                  { header: 'رقم القيد', key: 'n', type: 'number' },
                  { header: 'التاريخ', key: 'date' },
                  { header: 'البيان', key: 'memo' },
                  { header: 'الحساب', key: 'account' },
                  { header: 'مدين', key: 'debit', type: 'money' },
                  { header: 'دائن', key: 'credit', type: 'money' },
                ],
                rows: state.entries.flatMap((e) =>
                  e.lines.map((l) => ({ n: e.number, date: dateText(e.date), memo: e.memo, account: state.accounts[l.accountId]?.name, debit: major(state, l.baseDebit) || null, credit: major(state, l.baseCredit) || null })),
                ),
              },
            ]}
          />
        </div>
        <SearchBox value={query} onChange={setQuery} placeholder="بحث: رقم، بيان، اسم زبون أو مورد، صندوق، حساب، مبلغ، تاريخ..." />
        <table className="table compact">
          <thead>
            <tr>
              <th>رقم</th>
              <th>التاريخ</th>
              <th>البيان</th>
              <th>الحسابات</th>
              <th className="num">المبلغ</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {entries.map((e: JournalEntry) => {
              const amt = amountOf(e);
              const open = openId === e.id;
              return (
                <Fragment key={e.id}>
                  <tr className={`clickable ${state.voided[e.id] || e.voidOf ? 'voided' : ''}`} onClick={() => setOpenId(open ? null : e.id)} title="اكبس لتشوف المدين والدائن">
                    <td className="mono">{e.number}</td>
                    <td>{dateText(e.date)}</td>
                    <td>{e.memo}</td>
                    <td className="muted">{[...new Set(e.lines.map((l) => state.accounts[l.accountId]?.name))].join('، ')}</td>
                    <td className="num">
                      {amt.text}
                      {amt.hint && <small className="muted block">{amt.hint}</small>}
                    </td>
                    <td onClick={(ev) => ev.stopPropagation()}>
                      {e.source?.type === 'manual' && !e.voidOf && !state.voided[e.id] && can('vouchers.void') && (
                        <span className="button-row">
                          {can('journal.create') && (
                            <button className="ghost small" onClick={() => startEdit(e)}>
                              تعديل
                            </button>
                          )}
                          <ConfirmButton label="إلغاء" onConfirm={() => call('voidEntry', e.id, today()).then((r) => r && notify('تم إلغاء القيد'))} />
                        </span>
                      )}
                      {(e.source?.type === 'receipt' || e.source?.type === 'payment') && !e.voidOf && !state.voided[e.id] && can('vouchers.void') && can('vouchers.create') && (
                        <button className="ghost small" onClick={() => navigate('vouchers', `edit:${e.id}`)}>
                          تعديل
                        </button>
                      )}
                      {/* تحويل بين صناديق، سحب/إيداع المالك، صرف عملة، رصيد افتتاحي، دين مباشر: انعمل بالغلط؟ بينلغى من هون وبتعيده صح */}
                      {['boxtransfer', 'debt', 'opening', 'debtfx'].includes(e.source?.type ?? '') && !e.voidOf && !state.voided[e.id] && can('vouchers.void') && (e.source?.type !== 'boxtransfer' || can('cash.manage')) && (
                        <ConfirmButton label="إلغاء" confirmLabel="أكيد؟ ألغيه" onConfirm={() => call('voidEntry', e.id, e.date).then((r) => r && notify('انلغت الحركة ورجعت الأرصدة متل قبلها'))} />
                      )}
                      {e.source?.type === 'invoice' && invoicesById[e.source.id] && (
                        <button className="ghost small" onClick={() => navigate('invoice', e.source!.id)}>
                          فتح الفاتورة
                        </button>
                      )}
                    </td>
                  </tr>
                  {open && (
                    <tr className="entry-lines">
                      <td />
                      <td colSpan={5}>
                        <table className="table compact">
                          <thead>
                            <tr>
                              <th>الحساب</th>
                              <th className="num">مدين</th>
                              <th className="num">دائن</th>
                              <th>ملاحظة</th>
                            </tr>
                          </thead>
                          <tbody>
                            {e.lines.map((l, i) => (
                              <tr key={i}>
                                <td>
                                  {state.accounts[l.accountId]?.name ?? l.accountId}
                                  {l.partyId && state.parties[l.partyId] ? <span className="muted"> — {state.parties[l.partyId]!.name}</span> : null}
                                </td>
                                <td className="num">{l.baseDebit ? money(state, l.baseDebit) : ''}</td>
                                <td className="num">{l.baseCredit ? money(state, l.baseCredit) : ''}</td>
                                <td className="muted">{l.memo ?? ''}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
