import { useMemo, useState } from 'react';
import { useSticky } from '../components/sticky';
import { confirmCashOut } from '../components/cashGuard';
import { reminderText, remindParty } from '../components/whatsapp';
import { collectionList, remindedWithin, REMIND_EVERY_DAYS, type CollectRow, invoiceNo, findRate, INVOICE_KIND_NAMES, partyBalance, partyDebts, type CompanyState, type DebtItem, type Invoice, type JournalEntry, type Party, type PartyDebts } from '../../../core';
import { addDays, cleanNumber, dateText, inputToRate, major, money, parseAmount, rateToInput, today, toInput, uid, useCompany } from '../api';
import { DocHeader, ExportButtons, PrintButtons } from '../components/print';
import { CurrencySelect, Empty, Field, Modal, PageHeader, partyOptions, Picker, SearchBox, matches } from '../components/ui';
import { Icon } from '../components/icons';
import { cashAccounts } from './InvoiceEditor';
import { ApplyInvoices } from './Vouchers';

// قسم الديون: كل ما لنا وما علينا في مكان واحد — ديون الفواتير والديون المباشرة والتسديدات.

type View = 'owed' | 'owe' | 'all';

interface Row {
  party: Party;
  base: number; // موجب = لنا عليه، سالب = له علينا
  byCurrency: [string, number][];
  openInvoices: number;
  oldest: string; // تاريخ أقدم دين غير مسدَّد
  last: string;
  due?: string;
}

function debtRows(state: CompanyState): Row[] {
  const last: Record<string, string> = {};
  for (const e of state.entries) for (const l of e.lines) if (l.partyId && (!last[l.partyId] || e.date > last[l.partyId]!)) last[l.partyId] = e.date;
  const rows: Row[] = [];
  for (const p of Object.values(state.parties)) {
    if (p.archived || !last[p.id]) continue;
    const b = partyBalance(state, p.id);
    const byCurrency = Object.entries(b.byCurrency).filter(([, v]) => v !== 0);
    if (b.base === 0 && byCurrency.length === 0) continue;
    const open = partyDebts(state, p.id).flatMap((d) => d.open);
    rows.push({
      party: p,
      base: b.base,
      byCurrency,
      openInvoices: open.filter((m) => m.source?.type === 'invoice').length,
      oldest: open.reduce((o, m) => (!o || m.date < o ? m.date : o), ''),
      last: last[p.id]!,
      ...(p.debtDue ? { due: p.debtDue } : {}),
    });
  }
  return rows;
}

/** «500 ل.س + 20 $» من أرصدة العملات باتجاه معيّن. */
function amountsText(state: CompanyState, list: [string, number][], sign: 1 | -1): string {
  return list
    .filter(([, v]) => v * sign > 0)
    .map(([c, v]) => money(state, Math.abs(v), c))
    .join(' + ');
}

function daysSince(date: string, now: string): number {
  return Math.max(0, Math.round((Date.parse(now) - Date.parse(date)) / 86_400_000));
}

function ageText(date: string, now: string): string {
  const n = daysSince(date, now);
  return n === 0 ? 'اليوم' : n === 1 ? 'منذ يوم' : n === 2 ? 'منذ يومين' : n <= 10 ? `منذ ${n} أيام` : `منذ ${n} يوماً`;
}

export function Debts({ param }: { param?: string } = {}) {
  const { state, can } = useCompany();
  const [collect, setCollect] = useState(param === 'collect');
  const d = today();
  // بتضل محفوظة لما تفتح فاتورة من لوحة الزبون وترجع
  const [view, setView] = useSticky<View>('debts.view', 'owed');
  const [query, setQuery] = useSticky('debts.query', '', undefined, false, true);
  const [newDebt, setNewDebt] = useState<{ direction: 'owed' | 'owe'; partyId?: string } | null>(null);
  const [transfer, setTransfer] = useState(false);
  const [paying, setPaying] = useState<{ party: Party; direction: 'in' | 'out' } | null>(null);
  const [showing, setShowing] = useSticky<string | null>('debts.showing', null, undefined, false, true);
  const rows = useMemo(() => debtRows(state), [state]);
  const owedRows = rows.filter((r) => r.base > 0);
  const oweRows = rows.filter((r) => r.base < 0);
  const owedTotal = owedRows.reduce((s, r) => s + r.base, 0);
  const oweTotal = oweRows.reduce((s, r) => s - r.base, 0);
  const late = rows.filter((r) => r.due && r.due < d);
  const dueSoon = rows.filter((r) => r.due && r.due >= d && r.due <= addDays(d, 7));
  const shown = rows
    .filter((r) => (view === 'owed' ? r.base > 0 : view === 'owe' ? r.base < 0 : true))
    .filter((r) => matches(query, r.party.name, r.party.phone))
    .sort((a, b) => {
      // المتأخر عن موعده أولاً، ثم الأكبر مبلغاً
      const la = a.due && a.due < d ? 1 : 0;
      const lb = b.due && b.due < d ? 1 : 0;
      return lb - la || Math.abs(b.base) - Math.abs(a.base);
    });
  const canWrite = can('vouchers.create');
  const current = showing ? state.parties[showing] : null;

  return (
    <div className="page debts">
      <PageHeader title="الديون">
        {canWrite && (
          <>
            <button className="primary" onClick={() => setNewDebt({ direction: 'owed' })}>
              <Icon name="plus" size={16} /> تسجيل دين لنا
            </button>
            <button className="danger-soft" onClick={() => setNewDebt({ direction: 'owe' })}>
              <Icon name="plus" size={16} /> تسجيل دين علينا
            </button>
            <button onClick={() => setTransfer(true)} data-debt-transfer>
              <Icon name="transfer" size={16} /> تحويل دين
            </button>
          </>
        )}
        {owedRows.length > 0 && (
          <button className="whatsapp" onClick={() => setCollect(true)}>
            <Icon name="message" size={16} /> المطالبة الجماعية
          </button>
        )}
        <ExportButtons
          name="الديون"
          sheets={() => [
            {
              name: 'الديون',
              columns: [
                { header: 'الاسم', key: 'name' },
                { header: 'الهاتف', key: 'phone' },
                { header: 'لنا عليه', key: 'owed', type: 'money' },
                { header: 'له علينا', key: 'owe', type: 'money' },
                { header: 'فواتير غير مسددة', key: 'inv', type: 'number' },
                { header: 'أقدم دين', key: 'oldest' },
                { header: 'موعد السداد', key: 'due' },
              ],
              rows: rows.map((r) => ({
                name: r.party.name,
                phone: r.party.phone ?? '',
                owed: r.base > 0 ? major(state, r.base) : null,
                owe: r.base < 0 ? major(state, -r.base) : null,
                inv: r.openInvoices,
                oldest: r.oldest ? dateText(r.oldest) : '',
                due: r.due ? dateText(r.due) : '',
              })),
            },
          ]}
        />
      </PageHeader>

      <p className="muted page-intro">
        هنا تجد كل الديون في مكان واحد: ديون الفواتير الآجلة، والديون المسجّلة مباشرة، وكل قبض أو دفع. اضغط على أي اسم لعرض فواتيره غير المسددة وكشف حسابه الكامل.
      </p>

      <div className="stats debt-stats">
        <div className={`stat clickable ${view === 'owed' ? 'selected' : ''}`} onClick={() => setView('owed')}>
          <span>
            <Icon name="debts" size={16} /> ديون لنا على الآخرين
          </span>
          <strong className="good">{money(state, owedTotal)}</strong>
          <small className="muted">{owedRows.length} شخص · {owedRows.reduce((s, r) => s + r.openInvoices, 0)} فاتورة غير مسددة</small>
        </div>
        <div className={`stat clickable ${view === 'owe' ? 'selected' : ''}`} onClick={() => setView('owe')}>
          <span>
            <Icon name="debts" size={16} /> ديون علينا للآخرين
          </span>
          <strong className="bad">{money(state, oweTotal)}</strong>
          <small className="muted">{oweRows.length} شخص · {oweRows.reduce((s, r) => s + r.openInvoices, 0)} فاتورة غير مسددة</small>
        </div>
        <div className="stat">
          <span>الصافي</span>
          <strong className={owedTotal - oweTotal >= 0 ? 'good' : 'bad'}>{money(state, Math.abs(owedTotal - oweTotal))}</strong>
          <small className="muted">{owedTotal >= oweTotal ? 'ما لنا أكثر مما علينا' : 'ما علينا أكثر مما لنا'}</small>
        </div>
        <div className={`stat ${late.length ? 'warn' : ''}`}>
          <span>
            <Icon name="bell" size={16} /> مواعيد السداد
          </span>
          <strong className={late.length ? 'bad' : ''}>{late.length} متأخر</strong>
          <small className="muted">{dueSoon.length} خلال هذا الأسبوع</small>
        </div>
      </div>

      <section className="card">
        <div className="debt-toolbar">
          <div className="segmented">
            <button className={view === 'owed' ? 'active' : ''} onClick={() => setView('owed')}>
              لنا عليهم ({owedRows.length})
            </button>
            <button className={view === 'owe' ? 'active' : ''} onClick={() => setView('owe')}>
              لهم علينا ({oweRows.length})
            </button>
            <button className={view === 'all' ? 'active' : ''} onClick={() => setView('all')}>
              الكل
            </button>
          </div>
          <SearchBox value={query} onChange={setQuery} placeholder="ابحث بالاسم أو رقم الهاتف..." />
        </div>
        {shown.length === 0 ? (
          <Empty>{view === 'owed' ? 'لا توجد ديون لك على أحد.' : view === 'owe' ? 'لا توجد عليك ديون لأحد.' : 'لا توجد ديون.'}</Empty>
        ) : (
          <table className="table debt-table">
            <thead>
              <tr>
                <th>الاسم</th>
                <th className="num">المبلغ المستحق</th>
                <th>الفواتير غير المسددة</th>
                <th>أقدم دين</th>
                <th>موعد السداد</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const lateRow = r.due && r.due < d;
                return (
                  <tr key={r.party.id} className={`clickable ${lateRow ? 'late' : ''}`} onClick={() => setShowing(r.party.id)}>
                    <td>
                      <strong>{r.party.name}</strong>
                      {r.party.phone && (
                        <small className="muted block" dir="ltr">
                          {r.party.phone}
                        </small>
                      )}
                    </td>
                    <td className="num">
                      {r.byCurrency.some(([, v]) => v > 0) && <div className="debit">لنا: {amountsText(state, r.byCurrency, 1)}</div>}
                      {r.byCurrency.some(([, v]) => v < 0) && <div className="credit">علينا: {amountsText(state, r.byCurrency, -1)}</div>}
                    </td>
                    <td>{r.openInvoices ? <span className="count-badge">{r.openInvoices} فاتورة</span> : <span className="muted">—</span>}</td>
                    <td className="muted">{r.oldest ? ageText(r.oldest, d) : ''}</td>
                    <td>
                      {r.due ? (
                        <span className={`due-badge ${lateRow ? 'late' : r.due === d ? 'today' : ''}`}>{lateRow ? `متأخر منذ ${dateText(r.due)}` : r.due === d ? 'اليوم' : dateText(r.due)}</span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <span className="button-row">
                        {canWrite && r.base > 0 && (
                          <button className="primary" onClick={() => setPaying({ party: r.party, direction: 'in' })}>
                            تسجيل قبض
                          </button>
                        )}
                        {canWrite && r.base < 0 && (
                          <button className="primary" onClick={() => setPaying({ party: r.party, direction: 'out' })}>
                            تسجيل دفع
                          </button>
                        )}
                        <button className="ghost" onClick={() => setShowing(r.party.id)}>
                          التفاصيل
                        </button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {collect && <CollectDialog onClose={() => setCollect(false)} />}
      {transfer && <TransferForm onClose={() => setTransfer(false)} />}
      {newDebt && <DebtForm direction={newDebt.direction} {...(newDebt.partyId ? { partyId: newDebt.partyId } : {})} onClose={() => setNewDebt(null)} />}
      {paying && <PayForm party={paying.party} direction={paying.direction} onClose={() => setPaying(null)} />}
      {current && !paying && !newDebt && (
        <DebtDetail
          party={current}
          onClose={() => setShowing(null)}
          onPay={(direction) => setPaying({ party: current, direction })}
          onDebt={(direction) => setNewDebt({ direction, partyId: current.id })}
        />
      )}
    </div>
  );
}

/** اسم المستند الذي ولّد الحركة بصيغة واضحة. */
function docLabel(m: DebtItem, invoices: Record<string, Invoice>): { label: string; invoice?: Invoice } {
  const t = m.source?.type;
  const inv = t === 'invoice' && m.source ? invoices[m.source.id] : undefined;
  if (inv) return { label: `${INVOICE_KIND_NAMES[inv.kind]} ${invoiceNo(inv)}`, invoice: inv };
  if (t === 'debt') return { label: m.memo.replace(/^دين (إلنا على|لنا على|علينا لـ) ?[^—]*— /, 'دين مباشر — ') };
  if (t === 'receipt') return { label: 'قبض' + (m.memo.includes(':') ? ` — ${m.memo.split(':').slice(1).join(':').trim()}` : '') };
  if (t === 'payment') return { label: 'دفع' + (m.memo.includes(':') ? ` — ${m.memo.split(':').slice(1).join(':').trim()}` : '') };
  if (t === 'opening') return { label: 'رصيد افتتاحي' };
  return { label: m.memo };
}

/** كل ما يخص شخصاً واحداً: الملخص، والفواتير غير المسددة، وكشف الحساب الكامل. */
function DebtDetail({ party, onClose, onPay, onDebt }: { party: Party; onClose: () => void; onPay: (d: 'in' | 'out') => void; onDebt: (d: 'owed' | 'owe') => void }) {
  const { state, can, navigate } = useCompany();
  const d = today();
  const debts = useMemo(() => partyDebts(state, party.id), [state, party.id]);
  // تعديل حركة من الكشف: دين مباشر هون، سند بشاشة السندات، فاتورة بشاشتها
  const [editingDebt, setEditingDebt] = useState<JournalEntry | null>(null);
  const [editingMove, setEditingMove] = useState<JournalEntry | null>(null);
  const [editingOpening, setEditingOpening] = useState<JournalEntry | null>(null);
  const canEdit = can('vouchers.void') && can('vouchers.create');
  const openMove = (m: DebtItem, inv?: Invoice) => {
    if (inv) return navigate('invoice', inv.id);
    if (!canEdit) return;
    const e = state.entries.find((x) => x.id === m.entryId);
    if (!e || state.voided[e.id] || e.voidOf) return;
    if (e.source?.type === 'debt') return setEditingDebt(e);
    if (e.source?.type === 'debtmove') return setEditingMove(e);
    if (e.source?.type === 'opening' && can('journal.create')) return setEditingOpening(e);
    if (e.source?.type === 'receipt' || e.source?.type === 'payment') return navigate('vouchers', `edit:${e.id}`);
  };
  const invoices = useMemo(() => Object.fromEntries(state.invoices.map((i) => [i.id, i])), [state.invoices]);
  const [cur, setCur] = useState<string>(debts[0]?.currency ?? state.info!.baseCurrency);
  const sel: PartyDebts | undefined = debts.find((x) => x.currency === cur) ?? debts[0];
  const canWrite = can('vouchers.create');
  const balance = partyBalance(state, party.id);
  const owed = Object.entries(balance.byCurrency).filter(([, v]) => v !== 0);
  const invoiceStats = (sel?.movements ?? []).filter((m) => m.source?.type === 'invoice');
  const oldestOpen = sel?.open[0];
  const [showFull, setShowFull] = useState(false);
  // مستحقة: فاتورة فات تاريخ استحقاقها، أو فات موعد السداد المتّفق عليه مع الشخص
  const dueOf = (m: DebtItem): string | undefined => {
    const inv = m.source?.type === 'invoice' ? invoices[m.source.id] : undefined;
    if (inv?.dueDate) return inv.dueDate;
    const due = state.parties[party.id]?.debtDue ?? party.debtDue;
    // موعد السداد المتفق عليه ما بيشمل فواتير انعملت بعده
    return due && m.date <= due ? due : undefined;
  };
  const isOverdue = (m: DebtItem) => {
    const due = dueOf(m);
    return !!due && due < d && m.remaining !== 0;
  };
  const overdue = (sel?.open ?? []).filter(isOverdue);

  let running = 0;
  const statement = (sel?.movements ?? []).map((m) => {
    running += m.amount;
    return { m, running };
  });

  return (
    <Modal title={`ديون ${party.name}`} onClose={onClose} width={980}>
      <div className="debt-detail">
        <div className="debt-head">
          <div>
            {party.phone && (
              <div className="muted" dir="ltr">
                {party.phone}
              </div>
            )}
            <div className="debt-balance">
              {owed.length === 0 ? (
                <strong className="muted">الحساب مسدَّد بالكامل</strong>
              ) : (
                owed.map(([c, v]) => (
                  <strong key={c} className={v > 0 ? 'good' : 'bad'}>
                    {v > 0 ? 'لنا عليه' : 'له علينا'} {money(state, Math.abs(v), c)}
                  </strong>
                ))
              )}
            </div>
          </div>
          <div className="button-row">
            {canWrite && (
              <>
                <button className="primary" onClick={() => onPay('in')}>
                  تسجيل قبض
                </button>
                <button className="primary" onClick={() => onPay('out')}>
                  تسجيل دفع
                </button>
                <button onClick={() => onDebt('owed')}>دين لنا عليه</button>
                <button onClick={() => onDebt('owe')}>دين له علينا</button>
              </>
            )}
            <ReminderButton state={state} party={party} list={owed} />
            <PrintButtons kind="report" name={`كشف ديون ${party.name}`} papers={['a4', 'a6', '80mm']} />
          </div>
        </div>

        <div className="stats debt-mini">
          <div className="stat">
            <span>عدد الفواتير</span>
            <strong>{invoiceStats.length}</strong>
          </div>
          <div className="stat">
            <span>فواتير غير مسددة</span>
            <strong className={sel?.open.some((m) => m.source?.type === 'invoice') ? 'bad' : ''}>{sel?.open.filter((m) => m.source?.type === 'invoice').length ?? 0}</strong>
          </div>
          <div className="stat">
            <span>أقدم دين غير مسدد</span>
            <strong>{oldestOpen ? ageText(oldestOpen.date, d) : '—'}</strong>
          </div>
          <div className={`stat${overdue.length ? ' overdue-stat' : ''}`}>
            <span>فواتير مستحقة</span>
            <strong className={overdue.length ? 'bad' : ''}>{overdue.length}</strong>
          </div>
          <div className="stat">
            <span>موعد السداد</span>
            <DueEditor party={party} />
          </div>
        </div>

        {debts.length > 1 && (
          <div className="segmented">
            {debts.map((x) => (
              <button key={x.currency} className={x.currency === sel?.currency ? 'active' : ''} onClick={() => setCur(x.currency)}>
                {state.currencies[x.currency]?.nameAr}
              </button>
            ))}
          </div>
        )}

        <div className="print-area">
          <div className="print-only">
            <DocHeader title="كشف ديون">
              <div>{party.name}</div>
            </DocHeader>
          </div>

          <h4>الفواتير والديون غير المسددة</h4>
          {!sel || sel.open.length === 0 ? (
            <p className="muted">لا توجد فواتير أو ديون غير مسددة.</p>
          ) : (
            <table className="table compact">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>المستند</th>
                  <th className="num">قيمته</th>
                  <th className="num">المسدَّد منه</th>
                  <th className="num">المتبقي</th>
                  <th>العمر</th>
                </tr>
              </thead>
              <tbody>
                {sel.open.map((m) => {
                  const doc = docLabel(m, invoices);
                  return (
                    <tr key={m.entryId} className={`${doc.invoice || (canEdit && ['debt', 'debtmove', 'receipt', 'payment', 'opening'].includes(m.source?.type ?? '')) ? 'clickable' : ''}${isOverdue(m) ? ' overdue-row' : ''}`} title={doc.invoice ? 'فتح الفاتورة' : canEdit ? 'اكبس لتعدّل' : undefined} onClick={() => openMove(m, doc.invoice)}>
                      <td>{dateText(m.date)}</td>
                      <td>
                        {doc.label}
                        {isOverdue(m) && <small className="bad overdue-tag">{` · مستحقة من ${dateText(dueOf(m)!)}`}</small>}
                      </td>
                      <td className="num">{money(state, Math.abs(m.amount), sel.currency)}</td>
                      <td className="num muted">{money(state, Math.abs(m.amount) - Math.abs(m.remaining), sel.currency)}</td>
                      <td className={`num ${m.remaining > 0 ? 'good' : 'bad'}`}>
                        <strong>{money(state, Math.abs(m.remaining), sel.currency)}</strong>
                      </td>
                      <td className={daysSince(m.date, d) > 30 ? 'bad' : 'muted'}>{ageText(m.date, d)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4}>المجموع المتبقي</td>
                  <td className={`num ${sel.balance > 0 ? 'good' : 'bad'}`}>
                    <strong>{money(state, Math.abs(sel.balance), sel.currency)}</strong>
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          )}

          <div className="button-row no-print debt-full-toggle">
            <button className="ghost" onClick={() => setShowFull((v) => !v)}>
              {showFull ? 'إخفاء كشف الحساب الكامل' : 'عرض كشف الحساب الكامل'}
            </button>
          </div>
          {showFull && <h4>كشف الحساب الكامل</h4>}
          {!showFull ? null : !sel || sel.movements.length === 0 ? (
            <p className="muted">لا توجد حركات.</p>
          ) : (
            <table className="table compact">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>البيان</th>
                  <th className="num">عليه (مدين)</th>
                  <th className="num">له (دائن)</th>
                  <th className="num">الرصيد</th>
                </tr>
              </thead>
              <tbody>
                {statement.map(({ m, running: r }) => {
                  const doc = docLabel(m, invoices);
                  return (
                    <tr key={m.entryId} className={doc.invoice || (canEdit && ['debt', 'debtmove', 'receipt', 'payment', 'opening'].includes(m.source?.type ?? '')) ? 'clickable' : ''} title={doc.invoice ? 'فتح الفاتورة' : canEdit ? 'اكبس لتعدّل' : undefined} onClick={() => openMove(m, doc.invoice)}>
                      <td>{dateText(m.date)}</td>
                      <td>{doc.label}</td>
                      <td className="num">{m.amount > 0 ? money(state, m.amount, sel.currency) : ''}</td>
                      <td className="num">{m.amount < 0 ? money(state, -m.amount, sel.currency) : ''}</td>
                      <td className={`num ${r > 0 ? 'good' : r < 0 ? 'bad' : 'muted'}`}>
                        {r === 0 ? '0' : `${money(state, Math.abs(r), sel.currency)} ${r > 0 ? 'لنا' : 'علينا'}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
      {editingDebt && <DebtForm direction="owed" edit={editingDebt} onClose={() => setEditingDebt(null)} />}
      {editingOpening && <OpeningPartyForm entry={editingOpening} party={party} onClose={() => setEditingOpening(null)} />}
      {editingMove && <TransferForm edit={editingMove} onClose={() => setEditingMove(null)} />}
    </Modal>
  );
}

function ReminderButton({ state, party, list }: { state: CompanyState; party: Party; list: [string, number][] }) {
  const { notify, call } = useCompany();
  if (!list.some(([, v]) => v > 0)) return null;
  return (
    <button
      className="whatsapp"
      title={party.phone ? `تذكير بالدين عالواتساب لـ ${party.phone}` : 'تذكير بالدين عالواتساب (ما في رقم للزبون: بتختار المحادثة)'}
      onClick={() => {
        const text = reminderText(state, party.name, amountsText(state, list, 1), party.debtDue ? dateText(party.debtDue) : undefined);
        void remindParty(party, text, notify);
        void call('markReminded', party.id, new Date().toISOString());
      }}
    >
      <Icon name="message" size={15} /> تذكير عالواتساب
    </button>
  );
}

/** تعديل موعد السداد المتفق عليه. */
function DueEditor({ party }: { party: Party }) {
  const { state, call, notify, can } = useCompany();
  const p = state.parties[party.id] ?? party;
  if (!can('parties.manage')) return <strong>{p.debtDue ? dateText(p.debtDue) : '—'}</strong>;
  return (
    <input
      type="date"
      value={p.debtDue ?? ''}
      onChange={async (e) => {
        const next: Party = { ...p };
        if (e.target.value) next.debtDue = e.target.value;
        else delete next.debtDue;
        if (await call('saveParty', next)) notify(e.target.value ? 'تم حفظ موعد السداد' : 'تم حذف موعد السداد');
      }}
    />
  );
}

const REASONS: Record<'owed' | 'owe', { key: 'old' | 'cash' | 'goods'; title: string; hint: string }[]> = {
  owed: [
    { key: 'old', title: 'دين سابق', hint: 'من قبل استخدام البرنامج — ما بيأثر عالصندوق ولا بينحسب بالأرباح' },
    { key: 'cash', title: 'سلفة نقدية', hint: 'خرج المبلغ من الصندوق الآن' },
    { key: 'goods', title: 'بضاعة أو خدمة دون فاتورة', hint: 'المبلغ كلو بينحسب إيراد بدون تكلفة. لبضاعة من المحل الأفضل «فاتورة مبيع» بالدين ليتحسب ربحها صح وينزل المخزون' },
  ],
  owe: [
    { key: 'old', title: 'دين سابق', hint: 'من قبل استخدام البرنامج — ما بيأثر عالصندوق ولا بينحسب بالأرباح' },
    { key: 'cash', title: 'قرض نقدي', hint: 'دخل المبلغ إلى الصندوق الآن' },
    { key: 'goods', title: 'بضاعة أو خدمة دون فاتورة', hint: 'يُسجَّل المبلغ مصروفاً' },
  ],
};

/** تحويل دين: زبون دفع لزبون تاني (أو لمندوب) عن حسابنا. الدين بينقص عن الأول وبيزيد عالتاني، والصندوق ما بيتأثر. */
function TransferForm({ onClose, edit }: { onClose: () => void; edit?: JournalEntry }) {
  const { state, call, notify } = useCompany();
  const base = state.info!.baseCurrency;
  const toLine = edit?.lines.find((l) => l.partyId && l.debit > 0);
  const fromLine = edit?.lines.find((l) => l.partyId && l.credit > 0);
  const [fromId, setFromId] = useState<string | null>(fromLine?.partyId ?? null);
  const [toId, setToId] = useState<string | null>(toLine?.partyId ?? null);
  const [amount, setAmount] = useState(toLine ? toInput(state, toLine.debit, toLine.currency) : '');
  const [currency, setCurrency] = useState(toLine?.currency ?? base);
  const [date, setDate] = useState(edit?.date ?? today());
  const [memo, setMemo] = useState(edit ? (edit.memo.split(': ').slice(1).join(': ') ?? '') : '');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ from: Party; to: Party; text: string } | null>(null);
  const owes = fromId ? partyBalance(state, fromId).byCurrency[currency] ?? 0 : 0;
  let minor = 0;
  try {
    minor = parseAmount(state, amount, currency);
  } catch {
    minor = -1;
  }

  const save = async () => {
    if (!fromId) return notify('اختار اللي دفع', 'error');
    if (!toId) return notify('اختار اللي قبض', 'error');
    if (fromId === toId) return notify('اختار شخصين مختلفين', 'error');
    if (!(minor > 0)) return notify('أدخل المبلغ', 'error');
    setBusy(true);
    const draft = { fromId, toId, date, amount: minor, currency, ...(memo.trim() ? { memo: memo.trim() } : {}) };
    const res = edit ? await call<JournalEntry>('editDebtTransfer', edit.id, draft) : await call<JournalEntry>('transferDebt', draft);
    setBusy(false);
    if (!res) return;
    notify(edit ? 'تم تعديل التحويل' : 'تم تحويل الدين');
    const from = state.parties[fromId]!;
    const to = state.parties[toId]!;
    const amt = money(state, minor, currency);
    setDone({ from, to, text: `${dateText(date)}: ${from.name} دفع ${amt} لـ ${to.name} عن حسابنا${memo.trim() ? ` (${memo.trim()})` : ''}.` });
  };

  if (done) {
    return (
      <Modal title="تم تحويل الدين" onClose={onClose} width={540}>
        <p data-transfer-done>{done.text}</p>
        <div className="form-actions">
          {[done.from, done.to].map((p) => (
            <button key={p.id} className="whatsapp" onClick={() => void remindParty(p, `${state.info!.name}\n${done.text}\nرصيدك هلق: ${money(state, partyBalance(state, p.id).byCurrency[currency] ?? 0, currency)}`, notify)}>
              <Icon name="message" size={16} /> ابعت لـ {p.name}
            </button>
          ))}
          <button onClick={onClose}>تم</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={edit ? 'تعديل تحويل الدين' : 'تحويل دين'} onClose={onClose} width={640}>
      <p className="muted">زبون دفع لشخص تاني عن حسابك (متل زبون بحمص سلّم المصاري لفلان): الدين بينقص عن اللي دفع وبيصير على اللي قبض، والصندوق ما بيتأثر.</p>
      <div className="form-grid">
        <Field label="مين دفع؟ (بينقص عنه الدين)" wide>
          <Picker options={partyOptions(state)} value={fromId} onChange={setFromId} placeholder="اختر الشخص..." />
        </Field>
        <Field label="مين قبض؟ (بيصير المبلغ عليه)" wide>
          <Picker options={partyOptions(state)} value={toId} onChange={setToId} placeholder="اختر الشخص..." />
        </Field>
        <Field label="المبلغ">
          <input className="num-input big-input" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0" data-transfer-amount />
        </Field>
        <Field label="العملة">
          <CurrencySelect value={currency} onChange={setCurrency} />
        </Field>
        <Field label="التاريخ">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="ملاحظة" wide>
          <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="مثال: سلّمها لفلان بحمص" />
        </Field>
      </div>
      {fromId && !edit && (
        <p className={minor > owes ? 'error-text' : 'muted'} data-transfer-owes>
          {owes > 0 ? `عليه هلق ${money(state, owes, currency)}` : 'ما عليه دين بهالعملة'}
          {minor > 0 && minor > owes ? '. المبلغ أكبر من دينه، رح يصير إلو الفرق' : ''}
        </p>
      )}
      <div className="form-actions">
        <button className="primary big" disabled={busy} onClick={save} data-transfer-save>
          {edit ? 'حفظ التعديل' : 'تحويل الدين'}
        </button>
      </div>
    </Modal>
  );
}

function DebtForm({ direction: initial, partyId: presetParty, onClose, edit }: { direction: 'owed' | 'owe'; partyId?: string; onClose: () => void; edit?: JournalEntry }) {
  const { state, call, notify, can } = useCompany();
  const base = state.info!.baseCurrency;
  // تعديل دين مسجّل: منعبّي من القيد (سطر الشخص وسطر المقابل)
  const editParty = edit?.lines.find((l) => l.partyId);
  const editCounter = edit?.lines.find((l) => !l.partyId);
  const editReason: 'old' | 'cash' | 'goods' | undefined = edit ? (/— دين سابق/.test(edit.memo) ? 'old' : /— (سلفة نقدية|قرض نقدي)/.test(edit.memo) ? 'cash' : 'goods') : undefined;
  const [direction, setDirection] = useState<'owed' | 'owe'>(editParty ? (editParty.debit > 0 ? 'owed' : 'owe') : initial);
  const [partyId, setPartyId] = useState<string | null>(editParty?.partyId ?? presetParty ?? null);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [adding, setAdding] = useState(false);
  const [amount, setAmount] = useState(editParty ? toInput(state, editParty.debit || editParty.credit, editParty.currency) : '');
  const [currency, setCurrency] = useState(editParty?.currency ?? base);
  const [reason, setReason] = useState<'old' | 'cash' | 'goods'>(editReason ?? 'old');
  const [date, setDate] = useState(edit?.date ?? today());
  const [due, setDue] = useState('');
  const [memo, setMemo] = useState(edit ? (edit.memo.split(': ').slice(1).join(': ') ?? '') : '');
  const [busy, setBusy] = useState(false);
  const boxes = cashAccounts(state, currency);
  const [box, setBox] = useState(editReason === 'cash' && editCounter ? editCounter.accountId : '');
  const cashId = boxes.some((b) => b.id === box) ? box : (boxes.find((b) => b.currency === currency) ?? boxes[0])?.id;

  const save = async () => {
    let minor = 0;
    try {
      minor = parseAmount(state, amount, currency);
    } catch {
      return notify('المبلغ غير صحيح', 'error');
    }
    if (minor <= 0) return notify('أدخل المبلغ', 'error');
    let pid = partyId;
    setBusy(true);
    try {
      if (adding || !pid) {
        if (!newName.trim()) return notify('اختر الشخص أو اكتب اسمه', 'error');
        // الاسم مسجّل قبل؟ الدين بينسجّل عليه بدل ما ينعمل اسم مكرر (وإلا بينقسم حسابه على اسمين)
        const norm = (x: string) => x.replace(/\s+/g, ' ').trim();
        const twin = Object.values(state.parties).find((x) => !x.archived && norm(x.name) === norm(newName));
        if (twin) {
          pid = twin.id;
          notify(`«${twin.name}» مسجّل قبل، انسجّل الدين عليه`);
        } else {
          if (!can('parties.manage')) return notify('لا تملك صلاحية إضافة أشخاص', 'error');
          const p: Party = { id: uid(), kind: direction === 'owed' ? 'customer' : 'supplier', name: newName.trim(), ...(newPhone.trim() ? { phone: newPhone.trim() } : {}), ...(due ? { debtDue: due } : {}) };
          if (!(await call('saveParty', p))) return;
          pid = p.id;
        }
      }
      const draft = {
        direction,
        partyId: pid,
        date,
        amount: minor,
        currency,
        reason,
        ...(reason === 'cash' && cashId ? { cashAccountId: cashId } : {}),
        ...(memo.trim() ? { memo: memo.trim() } : {}),
      };
      const res = edit ? await call<JournalEntry>('editDebt', edit.id, draft) : await call<JournalEntry>('postDebt', draft);
      if (!res) return;
      if (edit) {
        notify('تم تعديل الدين');
        onClose();
        return;
      }
      const existing = state.parties[pid!];
      if (due && existing && can('parties.manage')) await call('saveParty', { ...existing, debtDue: due });
      notify(direction === 'owed' ? 'تم تسجيل الدين لك' : 'تم تسجيل الدين عليك');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={edit ? 'تعديل الدين' : direction === 'owed' ? 'تسجيل دين لنا' : 'تسجيل دين علينا'} onClose={onClose} width={640}>
      <div className="segmented debt-dir">
        <button className={direction === 'owed' ? 'active' : ''} onClick={() => setDirection('owed')}>
          دين لنا على شخص
        </button>
        <button className={direction === 'owe' ? 'active' : ''} onClick={() => setDirection('owe')}>
          دين علينا لشخص
        </button>
      </div>
      <div className="form-grid">
        <Field label="الشخص" wide>
          {adding ? (
            <div className="with-button">
              <input autoFocus placeholder="الاسم" value={newName} onChange={(e) => setNewName(e.target.value)} />
              <input placeholder="رقم الهاتف (اختياري)" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} dir="ltr" />
              <button className="ghost" onClick={() => setAdding(false)}>
                من القائمة
              </button>
            </div>
          ) : (
            <div className="with-button">
              <Picker options={partyOptions(state)} value={partyId} onChange={setPartyId} placeholder="اختر الشخص..." />
              <button className="ghost" onClick={() => (setAdding(true), setPartyId(null))}>
                <Icon name="plus" size={14} /> شخص جديد
              </button>
            </div>
          )}
        </Field>
        <Field label="المبلغ">
          <input className="num-input big-input" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0" />
        </Field>
        <Field label="العملة">
          <CurrencySelect value={currency} onChange={setCurrency} />
        </Field>
      </div>
      <div className="reason-cards">
        {REASONS[direction].map((r) => (
          <button key={r.key} className={`reason ${reason === r.key ? 'active' : ''}`} onClick={() => setReason(r.key)}>
            <strong>{r.title}</strong>
            <small>{r.hint}</small>
          </button>
        ))}
      </div>
      <div className="form-grid">
        {reason === 'cash' && boxes.length > 1 && (
          <Field label="الصندوق">
            <select value={cashId} onChange={(e) => setBox(e.target.value)}>
              {boxes.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="التاريخ">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="موعد السداد (اختياري)">
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label="ملاحظة" wide>
          <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="مثال: ثمن كيس أرز، سلفة حتى نهاية الشهر..." />
        </Field>
      </div>
      <div className="form-actions">
        <button className="primary big" disabled={busy} onClick={save}>
          تسجيل الدين
        </button>
      </div>
    </Modal>
  );
}

export function PayForm({ party, direction, onClose, invoice }: { party: Party; direction: 'in' | 'out'; onClose: () => void; invoice?: { entryId: string; currency: string; number: number | string } }) {
  const { state, call, notify, can } = useCompany();
  const base = state.info!.baseCurrency;
  const bal = partyBalance(state, party.id);
  const sign = direction === 'in' ? 1 : -1;
  const open = Object.entries(bal.byCurrency).filter(([, v]) => v * sign > 0);
  const [currency, setCurrency] = useState(invoice?.currency ?? open[0]?.[0] ?? base);
  const outstanding = Math.max(0, (bal.byCurrency[currency] ?? 0) * sign);
  // الباقي من الفاتورة اللي فتحنا منها السند (إذا فتحناه من فاتورة) — منعبّيها هي أول بقائمة التوزيع
  const openInvoice = useMemo(() => {
    if (!invoice) return 0;
    const d = partyDebts(state, party.id).find((x) => x.currency === invoice.currency);
    return Math.abs(d?.open.find((o) => o.entryId === invoice.entryId)?.remaining ?? 0);
  }, [state, party.id, invoice]);
  // توزيع الدفعة على فواتير محددة (قائمة الفواتير غير المسددة): بعملة الدين، وبيتحدّث المبلغ لمجموعها
  const [applies, setApplies] = useState<Record<string, string>>(() => (invoice && openInvoice > 0 ? { [invoice.entryId]: toInput(state, openInvoice, invoice.currency) } : {}));
  const [amount, setAmount] = useState(invoice && openInvoice > 0 ? toInput(state, openInvoice, invoice.currency) : outstanding ? toInput(state, outstanding, currency) : '');
  const [date, setDate] = useState(today());
  const [memo, setMemo] = useState('');
  const [nextDue, setNextDue] = useState(party.debtDue ?? '');
  // الدفع بعملة غير عملة الدين (دين بالدولار والزبون دفع ليرات): المبلغ بعملة الدفع، وبينزل من الدين بسعر الصرف
  const [payCur, setPayCur] = useState(currency);
  const cross = payCur !== currency;
  const fxCur = payCur !== base ? payCur : currency; // العملة الأجنبية بالعملية (سعرها بيتعدّل)
  const storedRate = fxCur === base ? 1 : (findRate(state, fxCur, date) ?? 0);
  const [rateText, setRateText] = useState('');
  const fxRate = rateText.trim() && Number(cleanNumber(rateText)) > 0 ? inputToRate(state, fxCur, Number(cleanNumber(rateText))) : storedRate;
  const boxes = cashAccounts(state, payCur);
  const [box, setBox] = useState('');
  const cashId = boxes.some((b) => b.id === box) ? box : (boxes.find((b) => b.currency === payCur) ?? boxes[0])?.id;
  const [busy, setBusy] = useState(false);
  let paid = 0; // اللي فات عالصندوق، بعملة الدفع
  try {
    paid = parseAmount(state, amount, payCur);
  } catch {
    paid = 0;
  }
  // قديش بينزل من الدين بعملته: بنفس العملة = نفسه، وبعملة تانية بسعر الصرف (المكتوب أو سعر اليوم)
  const dec = (c: string) => state.currencies[c]?.decimals ?? 2;
  const rOf = (c: string) => (c === base ? 1 : c === fxCur ? fxRate : (findRate(state, c, date) ?? 0));
  const minor = !cross ? paid : rOf(currency) > 0 ? Math.round((paid / 10 ** dec(payCur)) * rOf(payCur) / rOf(currency) * 10 ** dec(currency)) : 0;
  const rest = outstanding - minor;

  const save = async () => {
    if (paid <= 0) return notify('أدخل المبلغ', 'error');
    if (cross && !(fxRate > 0)) return notify(`سجّل سعر ${state.currencies[fxCur]?.nameAr ?? fxCur} لهاليوم أو اكتبه هون`, 'error');
    if (minor <= 0) return notify('المبلغ صغير كتير بهالسعر', 'error');
    if (direction === 'out' && !(await confirmCashOut(state, cashId, payCur, paid))) return;
    // توزيع على فواتير محددة (بس بنفس العملة): اللي كتب الموظف مبلغ قدّها بقائمة الفواتير
    const appliesArr = cross
      ? []
      : Object.entries(applies).flatMap(([entryId, v]) => {
          if (!v.trim()) return [];
          let a = 0;
          try {
            a = parseAmount(state, v, currency);
          } catch {
            return [];
          }
          return a > 0 ? [{ entryId, amount: a }] : [];
        });
    setBusy(true);
    try {
      const res = await call('settleDebt', { direction, partyId: party.id, date, amount: minor, currency, ...(cross ? { payCurrency: payCur, payAmount: paid } : {}), ...(cashId ? { cashAccountId: cashId } : {}), ...(memo.trim() ? { memo: memo.trim() } : invoice ? { memo: `دفعة من فاتورة رقم ${invoice.number}` } : {}), ...(appliesArr.length ? { applies: appliesArr } : invoice && currency === invoice.currency ? { appliesTo: invoice.entryId } : {}) });
      if (!res) return;
      // سُدِّد الدين بالكامل: نحذف موعد السداد. بقي جزء: نحفظ الموعد الجديد
      if (can('parties.manage')) {
        const p = { ...(state.parties[party.id] ?? party) };
        const fullyPaid = rest <= 0 && open.length <= 1;
        if (fullyPaid) delete p.debtDue;
        else if (nextDue) p.debtDue = nextDue;
        if (p.debtDue !== state.parties[party.id]?.debtDue) await call('saveParty', p);
      }
      const what = cross ? `${money(state, paid, payCur)} (عن ${money(state, minor, currency)})` : money(state, minor, currency);
      notify(direction === 'in' ? `تم قبض ${what} من ${party.name}` : `تم دفع ${what} إلى ${party.name}`);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={direction === 'in' ? `قبض من ${party.name}` : `دفع إلى ${party.name}`} onClose={onClose} width={540}>
      <div className="kv">
        {open.length === 0 ? (
          <>
            <span>الرصيد</span>
            <strong className="muted">{direction === 'in' ? 'لا يوجد له دين مستحق لنا' : 'لا يوجد علينا دين له'}</strong>
          </>
        ) : (
          open.map(([c, v]) => (
            <span key={c} style={{ display: 'contents' }}>
              <span>{direction === 'in' ? 'المستحق عليه' : 'المستحق له'}</span>
              <strong className={direction === 'in' ? 'debit' : 'credit'}>{money(state, Math.abs(v), c)}</strong>
            </span>
          ))
        )}
      </div>
      <div className="form-grid">
        <Field label="المبلغ">
          <input className="num-input big-input" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
        </Field>
        <Field label={open.length > 1 ? 'الدين اللي عم تسدّه' : 'عملة الدين'}>
          <CurrencySelect
            value={currency}
            onChange={(c) => {
              setCurrency(c);
              setPayCur(c);
              setRateText('');
              setApplies({});
              const o = Math.max(0, (bal.byCurrency[c] ?? 0) * sign);
              setAmount(o ? toInput(state, o, c) : '');
            }}
          />
        </Field>
        <Field label={direction === 'in' ? 'العملة اللي قبضتها' : 'العملة اللي دفعتها'}>
          {/* كل العملات (حتى المخفية): دين بالدولار والزبون دفع ليرات */}
          <select
            value={payCur}
            onChange={(e) => {
              const c = e.target.value;
              setPayCur(c);
              setRateText('');
              setBox('');
              setAmount('');
            }}
          >
            {Object.values(state.currencies).map((c) => (
              <option key={c.code} value={c.code}>
                {c.nameAr} ({c.symbol})
              </option>
            ))}
          </select>
        </Field>
        {cross && (
          <Field label={`سعر ${state.currencies[fxCur]?.nameAr ?? fxCur}`}>
            <input className="num-input" inputMode="decimal" value={rateText} placeholder={storedRate > 0 ? String(rateToInput(state, fxCur, storedRate)) : 'اكتب السعر'} onChange={(e) => setRateText(e.target.value)} />
          </Field>
        )}
        {boxes.length > 1 && (
          <Field label="الصندوق">
            <select value={cashId} onChange={(e) => setBox(e.target.value)}>
              {boxes.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="التاريخ">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {outstanding > 0 && rest > 0 && (
          <Field label="موعد سداد المتبقي (اختياري)">
            <input type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} />
          </Field>
        )}
        <Field label="ملاحظة" wide>
          <input value={memo} onChange={(e) => setMemo(e.target.value)} />
        </Field>
      </div>
      {!cross && <ApplyInvoices state={state} partyId={party.id} currency={currency} values={applies} onChange={(v, total) => { setApplies(v); if (total > 0) setAmount(toInput(state, total, currency)); }} />}
      {cross && paid > 0 && minor > 0 && (
        <p className="muted">
          {direction === 'in' ? 'رح يفوت عالصندوق' : 'رح يطلع من الصندوق'} <b>{money(state, paid, payCur)}</b>، وينزل من الدين <b>{money(state, minor, currency)}</b>
        </p>
      )}
      {outstanding > 0 && minor > 0 && (
        <p className={rest > 0 ? 'muted' : 'good'}>
          {rest > 0 ? `يتبقى ${money(state, rest, currency)}` : rest === 0 ? 'بهذا يُسدَّد الحساب بالكامل ✓' : `زيادة ${money(state, -rest, currency)} — تصبح ${direction === 'in' ? 'له علينا' : 'لنا عليه'}`}
        </p>
      )}
      <div className="form-actions">
        {outstanding > 0 && (
          <button
            className="ghost"
            onClick={() => {
              if (!cross) return setAmount(toInput(state, outstanding, currency));
              // المبلغ كامل بعملة الدفع
              const v = Math.round((outstanding / 10 ** dec(currency)) * rOf(currency) / rOf(payCur) * 10 ** dec(payCur));
              if (rOf(payCur) > 0) setAmount(toInput(state, v, payCur));
            }}
          >
            المبلغ كاملاً
          </button>
        )}
        <button className="primary big" disabled={busy} onClick={save}>
          {direction === 'in' ? 'تسجيل القبض' : 'تسجيل الدفع'}
        </button>
      </div>
    </Modal>
  );
}

function remindedText(iso: string, now: string): string {
  const day = iso.slice(0, 10);
  // التاريخ بتوقيت الجهاز (الـISO بالـUTC)
  const local = new Date(iso);
  const d = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`;
  return d === now ? 'انطالب اليوم' : `آخر مطالبة ${dateText(d || day)}`;
}

/**
 * المطالبة الجماعية عالواتساب: قائمة المديونين (المتأخرين أول)، وزر «التالي» بيفتح واتساب للي بعدو والرسالة جاهزة.
 * الإرسال الأوتوماتيك الكامل بدو WhatsApp Business API، فهون الزبون بيكبس «إرسال» بالواتساب ويرجع.
 */
function CollectDialog({ onClose }: { onClose: () => void }) {
  const { state, call, notify } = useCompany();
  const d = today();
  const [filter, setFilter] = useSticky<'late' | 'all'>('debts.collect.filter', 'late');
  const [hideRecent, setHideRecent] = useSticky('debts.collect.hideRecent', true);
  const [sent, setSent] = useState<Set<string>>(() => new Set());
  const all = useMemo(() => collectionList(state, d), [state, d]);
  const lateCount = all.filter((r) => r.late).length;
  const rows = all.filter((r) => (filter === 'late' ? r.late : true)).filter((r) => sent.has(r.party.id) || !hideRecent || !remindedWithin(r, d));
  const reach = (r: CollectRow) => r.hasPhone || !!r.party.waGroup;
  const queue = rows.filter((r) => reach(r) && !sent.has(r.party.id));
  const next = queue[0];
  const done = rows.filter((r) => sent.has(r.party.id)).length;
  const total = rows.filter(reach).length;
  const noPhone = rows.filter((r) => !reach(r)).length;

  const send = (r: CollectRow) => {
    const text = reminderText(state, r.party.name, amountsText(state, r.amounts, 1), r.party.debtDue ? dateText(r.party.debtDue) : undefined);
    void remindParty(r.party, text, notify);
    setSent((x) => new Set(x).add(r.party.id));
    void call('markReminded', r.party.id, new Date().toISOString());
  };

  return (
    <Modal title="المطالبة الجماعية عالواتساب" onClose={onClose} width={760}>
      <div className="collect">
        <p className="muted">بيفتح الواتساب للزبون والرسالة جاهزة (من الإعدادات ← «رسالة تذكير الدين»). بتكبس «إرسال» بالواتساب، بترجع لهون وبتكبس «التالي».</p>
        <div className="collect-bar">
          <div className="segmented">
            <button className={filter === 'late' ? 'active' : ''} onClick={() => setFilter('late')}>
              {`المتأخرين (${lateCount})`}
            </button>
            <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>
              {`كل اللي إلنا عليهن (${all.length})`}
            </button>
          </div>
          <label className="check">
            <input type="checkbox" checked={hideRecent} onChange={(e) => setHideRecent(e.target.checked)} />
            {` خبّي اللي انطالبوا آخر ${REMIND_EVERY_DAYS} أيام`}
          </label>
        </div>

        <div className="collect-next">
          {next ? (
            <button className="whatsapp big" onClick={() => send(next)}>
              <Icon name="message" size={18} /> {done ? `التالي: ${next.party.name}` : `ابدأ: ${next.party.name}`}
            </button>
          ) : (
            <strong className="good">{total ? 'خلصت! انبعتت المطالبة للكل.' : 'ما في حدا لازم تطالبو هلق.'}</strong>
          )}
          {total > 0 && <span className="muted">{`انبعت ${done} من ${total}`}</span>}
        </div>

        {rows.length === 0 ? (
          <Empty>{filter === 'late' ? 'ما في زباين متأخرين عن موعد السداد.' : 'ما في ديون إلنا على حدا.'}</Empty>
        ) : (
          <table className="table compact collect-table">
            <thead>
              <tr>
                <th>الاسم</th>
                <th className="num">المبلغ</th>
                <th>الحالة</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const isSent = sent.has(r.party.id);
                return (
                  <tr key={r.party.id} className={`${isSent ? 'collect-sent' : ''}${next?.party.id === r.party.id ? ' collect-current' : ''}`}>
                    <td>
                      <strong>{r.party.name}</strong>
                      {r.party.waGroup ? (
                        <small className="muted block">مجموعة واتساب</small>
                      ) : r.party.phone ? (
                        <small className="muted block" dir="ltr">
                          {r.party.phone}
                        </small>
                      ) : (
                        <small className="bad block">ما إلو رقم</small>
                      )}
                    </td>
                    <td className="num">{amountsText(state, r.amounts, 1)}</td>
                    <td>
                      {r.late && <span className="due-badge late">{`متأخر منذ ${dateText(r.lateSince!)}`}</span>}
                      {r.remindedAt && <small className="muted block">{remindedText(r.remindedAt, d)}</small>}
                    </td>
                    <td>
                      {isSent ? (
                        <span className="good">✓ انبعت</span>
                      ) : reach(r) ? (
                        <button className="ghost small" onClick={() => send(r)}>
                          ابعت
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {noPhone > 0 && <small className="muted">{`${noPhone} زبون ما إلهن رقم: ضيف رقمهن أو رابط مجموعتهن ببطاقة العميل حتى تقدر تبعتلهن.`}</small>}
      </div>
    </Modal>
  );
}

/** تعديل الرصيد الافتتاحي لشخص واحد (من «الأرصدة الافتتاحية» اللي فيها كل الناس بقيد واحد). */
function OpeningPartyForm({ entry, party, onClose }: { entry: JournalEntry; party: Party; onClose: () => void }) {
  const { state, call, notify } = useCompany();
  const line = entry.lines.find((l) => l.partyId === party.id);
  const currency = line?.currency ?? state.info!.baseCurrency;
  const [direction, setDirection] = useState<'owed' | 'owe'>(line && line.credit > 0 ? 'owe' : 'owed');
  const [amount, setAmount] = useState(line ? toInput(state, line.debit || line.credit, currency) : '');
  const save = async () => {
    const minor = amount.trim() ? parseAmount(state, amount, currency) : 0;
    if (!Number.isFinite(minor) || minor < 0) return notify('اكتب مبلغ صحيح', 'error');
    if (await call('editOpeningParty', entry.id, party.id, direction === 'owed' ? minor : -minor, currency)) {
      notify('تم تعديل الرصيد الافتتاحي');
      onClose();
    }
  };
  return (
    <Modal title={`تعديل الرصيد الافتتاحي: ${party.name}`} onClose={onClose} width={480}>
      <p className="muted">بيتغيّر رصيد {party.name} بس، وباقي الأرصدة الافتتاحية بتضل متل ما هي. اكتب 0 إذا ما إلو رصيد.</p>
      <div className="segmented">
        <button type="button" className={direction === 'owed' ? 'active' : ''} onClick={() => setDirection('owed')}>
          لنا عليه
        </button>
        <button type="button" className={direction === 'owe' ? 'active' : ''} onClick={() => setDirection('owe')}>
          له علينا
        </button>
      </div>
      <div className="form-grid">
        <Field label={`المبلغ (${state.currencies[currency]?.nameAr ?? currency})`}>
          <input autoFocus data-opening-amount className="num-input big-input" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0" />
        </Field>
      </div>
      <div className="form-actions">
        <button className="primary" data-opening-save onClick={() => void save()}>
          حفظ التعديل
        </button>
      </div>
    </Modal>
  );
}
