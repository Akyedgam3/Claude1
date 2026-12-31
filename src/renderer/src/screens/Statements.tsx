// كشف الحساب: لأي زبون أو مورد أو حساب (صندوق، بنك، مصاريف...)، بأي فترة، كل عملة لحالها،
// مع نوع كل حركة ورقمها والرصيد بعدها، والفاتورة بتنفتح بكبسة. طباعة A4 أو حراري، وتصدير Excel.
import { useMemo, useState } from 'react';
import { invoiceNo, fullStatement, INVOICE_KIND_NAMES, invoiceProfit, lineAmount, partyDebts, type Invoice, type StatementTarget } from '../../../core';
import { dateText, major, money, qtyText, useCompany } from '../api';
import { entryTarget } from '../components/openEntry';
import { DocHeader, ExportButtons, PrintButtons } from '../components/print';
import { Empty, Field, PageHeader, Picker, Stat } from '../components/ui';
import { asPeriod, PeriodPicker, usePeriod } from '../components/PeriodPicker';
import { isReturnTo, useSticky } from '../components/sticky';
import { sendToParty } from '../components/whatsapp';

export function Statements({ initial }: { initial?: string } = {}) {
  const { state, navigate, can, notify } = useCompany();
  // initial: «party:<id>» أو «account:<id>»
  const [kind0, id0] = (initial ?? '').split(':');
  // الاختيار بيضل محفوظ: بتفتح فاتورة من الكشف وبترجع، بتلاقي نفس الزبون والفترة
  const [returning] = useState(() => isReturnTo('statements', initial));
  const linked: StatementTarget | undefined = id0 && (kind0 === 'party' || kind0 === 'account') ? { kind: kind0, id: id0 } : undefined;
  // رابط جديد: منفتح عالزبون المطلوب؛ رجعة لنفس الرابط: آخر شي كان مختار
  const given = returning ? undefined : linked;
  const [target, setTarget] = useSticky<StatementTarget | null>('statements.target', null, given);
  const [mode, setMode] = useSticky<'party' | 'account'>('statements.mode', 'party', given ? (kind0 === 'account' ? 'account' : 'party') : undefined);
  const [period, setPeriod] = usePeriod('all', 'statements.period');
  const [currency, setCurrency] = useSticky<string | undefined>('statements.currency', undefined, undefined, !!given);
  const [hideVoided, setHideVoided] = useSticky('statements.hideVoided', true);
  // تفاصيل المواد: تحت كل فاتورة شو أخد الزبون وبأي سعر (طلب زبون: الكشف كان بيبيّن المبلغ بس)
  const [showItems, setShowItems] = useSticky('statements.showItems', false);
  // ربح كل فاتورة مبيع بكشف الزبون (طلب زبون: «لنعرف شو عم نربح من كل زبون»)، بس لصاحب صلاحية الأرباح
  const [profitOn, setProfitOn] = useSticky('statements.showProfit', false);
  // «الفواتير غير المسددة بس»: بدل كل الحركات، الفواتير والديون اللي لسا عليها باقي (طلب زبون: يبعت للزبون شو ضايل)
  const [onlyOpen, setOnlyOpen] = useSticky('statements.onlyOpen', false);
  const invoiceById = useMemo(() => new Map(state.invoices.map((i) => [i.id, i])), [state.invoices]);
  const invoiceByEntry = useMemo(() => new Map(state.invoices.map((i) => [i.entryId, i])), [state.invoices]);
  const p = asPeriod(period);
  // كل الأسماء، حتى المحذوفين (كشفهم لازم يضل يبيّن)، مرتّبين
  const parties = useMemo(
    () =>
      Object.values(state.parties)
        .map((p) => ({ id: p.id, label: p.name, hint: [p.archived ? 'محذوف' : p.kind === 'supplier' ? 'مورد' : p.kind === 'both' ? 'عميل ومورد' : 'عميل', p.phone].filter(Boolean).join(' · ') }))
        .sort((a, b) => a.label.localeCompare(b.label, 'ar')),
    [state.parties],
  );
  const accounts = useMemo(() => Object.values(state.accounts).filter((a) => !a.hidden || can('accounts.manage')).sort((a, b) => a.id.localeCompare(b.id)), [state.accounts]);
  const st = useMemo(() => (target ? fullStatement(state, target, p, { ...(currency ? { currency } : {}), hideVoided }) : null), [state, target, p.from, p.to, currency, hideVoided]);
  const name = target ? (target.kind === 'party' ? state.parties[target.id]?.name : state.accounts[target.id]?.name) ?? '' : '';
  const cur = st?.currency ?? state.info!.baseCurrency;
  const m = (v: number) => money(state, v, cur);
  const isParty = target?.kind === 'party';
  const canProfit = isParty && can('profits.view') && state.parties[target.id]?.kind !== 'supplier';
  const showProfit = canProfit && profitOn;
  /** ربح الفاتورة بالعملة الأساسية: المبيع موجب والمرتجع سالب؛ غيرها ما إلها ربح. */
  const rowProfit = (invoiceId?: string, type?: string, voided?: boolean): number | null => {
    if (!invoiceId || voided || type?.startsWith('إلغاء')) return null;
    const inv = invoiceById.get(invoiceId);
    if (!inv || inv.voidEntryId || (inv.kind !== 'sale' && inv.kind !== 'sale_return')) return null;
    const p = invoiceProfit(state, inv).profit;
    return inv.kind === 'sale' ? p : -p;
  };
  // للزبون: موجب = إلنا عليه، سالب = إلو علينا
  const balanceText = (v: number) => (isParty ? (v > 0 ? 'إلنا عليه' : v < 0 ? 'إلو علينا' : 'مسدّد') : '');
  const openMode = isParty && onlyOpen;
  const openDebts = useMemo(() => {
    if (!openMode || !target) return [];
    const invByEntry = new Map(state.invoices.map((i) => [i.entryId, i]));
    return partyDebts(state, target.id)
      .filter((d) => d.balance !== 0 && (!currency || d.currency === currency))
      .map((d) => ({
        currency: d.currency,
        balance: d.balance,
        rows: d.open.map((o) => {
          const inv = invByEntry.get(o.entryId);
          return {
            entryId: o.entryId,
            date: o.date,
            doc: inv ? `${INVOICE_KIND_NAMES[inv.kind]} #${invoiceNo(inv)}` : o.memo,
            amount: Math.abs(o.amount),
            paid: Math.abs(o.amount) - Math.abs(o.remaining),
            remaining: Math.abs(o.remaining),
          };
        }),
      }));
  }, [openMode, target, state, currency]);

  /** نص الكشف للواتساب: آخر الحركات والرصيد، أو الفواتير اللي لسا عليها باقي */
  const statementText = (): string => {
    if (!st) return '';
    const shop = state.info?.name ?? '';
    const range = p.from || p.to ? `من ${p.from ? dateText(p.from) : 'البداية'} لـ ${p.to ? dateText(p.to) : 'اليوم'}` : '';
    const out: string[] = [`*${openMode ? 'الفواتير غير المسددة' : 'كشف حساب'}: ${name}*`, shop, range].filter(Boolean);
    if (openMode) {
      for (const d of openDebts) {
        const dm = (v: number) => money(state, v, d.currency);
        out.push('');
        for (const r of d.rows) out.push(`${dateText(r.date)} · ${r.doc} · الباقي ${dm(r.remaining)}`);
        out.push(`*المجموع الباقي: ${dm(Math.abs(d.balance))}*`);
      }
      return out.join('\n');
    }
    const supplier = target?.kind === 'party' && state.parties[target.id]?.kind === 'supplier';
    const MAX = 40;
    const rows = st.rows.slice(-MAX);
    out.push('', `رصيد أول المدة: ${m(st.opening)}`);
    if (st.rows.length > MAX) out.push(`(آخر ${MAX} حركة من ${st.rows.length})`);
    for (const r of rows) {
      const amt = supplier ? (r.debit ? `دفعنا ${m(r.debit)}` : `إلو ${m(r.credit)}`) : r.debit ? `عليه ${m(r.debit)}` : `دفع ${m(r.credit)}`;
      out.push(`${dateText(r.date)} · ${[r.type, r.memo].filter(Boolean).join(' ')} · ${amt} · الرصيد ${m(r.running)}`);
    }
    out.push('', `*الرصيد: ${m(Math.abs(st.closing))}${balanceText(st.closing) ? ` (${balanceText(st.closing)})` : ''}*`);
    return out.join('\n');
  };

  return (
    <div className="page">
      <PageHeader title="كشف الحساب" />
      <div className="segmented">
        <button type="button" className={mode === 'party' ? 'active' : ''} onClick={() => setMode('party')}>
          زبون / مورد
        </button>
        <button type="button" className={mode === 'account' ? 'active' : ''} onClick={() => setMode('account')}>
          حساب (صندوق، بنك، مصاريف...)
        </button>
      </div>
      <div className="form-grid statement-target">
        {mode === 'party' ? (
          <Field label="الزبون أو المورد" wide>
            <Picker options={parties} value={target?.kind === 'party' ? target.id : null} onChange={(id) => (setCurrency(undefined), setTarget(id ? { kind: 'party', id } : null))} placeholder="اكتب الاسم..." />
          </Field>
        ) : (
          <Field label="الحساب" wide>
            <select value={target?.kind === 'account' ? target.id : ''} onChange={(e) => (setCurrency(undefined), setTarget(e.target.value ? { kind: 'account', id: e.target.value } : null))}>
              <option value="">اختر الحساب...</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.id} — {a.name}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      <PeriodPicker value={period} onChange={setPeriod} />
      {!target || !st ? (
        <Empty>اختر زبون أو مورد أو حساب لتشوف كشفه.</Empty>
      ) : (
        <>
          {st.currencies.length > 1 && (
            <div className="segmented">
              <button type="button" className={!currency ? 'active' : ''} onClick={() => setCurrency(undefined)}>
                الكل ({state.currencies[state.info!.baseCurrency]?.symbol})
              </button>
              {st.currencies.map((c) => (
                <button key={c} type="button" className={currency === c ? 'active' : ''} onClick={() => setCurrency(c)}>
                  {state.currencies[c]?.nameAr ?? c}
                </button>
              ))}
            </div>
          )}
          <div className="stats">
            <Stat label="رصيد أول المدة" value={m(st.opening)} hint={balanceText(st.opening)} />
            <Stat label={isParty ? 'عليه (مدين)' : 'مدين'} value={m(st.totalDebit)} />
            <Stat label={isParty ? 'منه (دائن)' : 'دائن'} value={m(st.totalCredit)} />
            <Stat label="الرصيد آخر المدة" value={m(Math.abs(st.closing))} hint={balanceText(st.closing)} tone={isParty ? (st.closing > 0 ? 'bad' : st.closing < 0 ? 'good' : undefined) : undefined} />
          </div>
          {isParty && (
            <div className="segmented">
              <button type="button" className={!onlyOpen ? 'active' : ''} onClick={() => setOnlyOpen(false)}>
                كل الفواتير والدفعات
              </button>
              <button type="button" className={onlyOpen ? 'active' : ''} onClick={() => setOnlyOpen(true)}>
                الفواتير غير المسددة بس
              </button>
            </div>
          )}
          <div className="toolbar">
            <label className="check">
              <input type="checkbox" data-show-items checked={showItems} onChange={(e) => setShowItems(e.target.checked)} /> تفاصيل المواد بالفواتير
            </label>
            {!openMode && <>
            <label className="check">
              <input type="checkbox" checked={hideVoided} onChange={(e) => setHideVoided(e.target.checked)} /> خبّي الفواتير والسندات الملغاة
            </label>
            {canProfit && (
              <label className="check">
                <input type="checkbox" checked={profitOn} onChange={(e) => setProfitOn(e.target.checked)} /> إظهار ربح الفواتير
              </label>
            )}
            </>}
            <PrintButtons kind="report" name={`${openMode ? 'الفواتير غير المسددة' : 'كشف حساب'} ${name}`} papers={['a4', 'a6', '80mm']} />
            {isParty && (
              <button type="button" className="whatsapp" title="ابعت الكشف كرسالة للزبون" onClick={() => void sendToParty(state.parties[target.id], statementText(), notify)}>
                واتساب
              </button>
            )}
            <ExportButtons
              name={`${openMode ? 'الفواتير غير المسددة' : 'كشف حساب'} ${name}`}
              sheets={() => openMode ? openDebts.map((d) => ({
                name: `غير مسدد ${state.currencies[d.currency]?.code ?? d.currency}`,
                title: name,
                columns: [
                  { header: 'التاريخ', key: 'date' },
                  { header: 'المستند', key: 'doc' },
                  { header: 'قيمته', key: 'amount', type: 'money' as const },
                  { header: 'المسدد منه', key: 'paid', type: 'money' as const },
                  { header: 'الباقي', key: 'remaining', type: 'money' as const },
                ],
                rows: d.rows.map((r) => ({ date: dateText(r.date), doc: r.doc, amount: major(state, r.amount, d.currency), paid: major(state, r.paid, d.currency), remaining: major(state, r.remaining, d.currency) })),
                totals: { remaining: major(state, Math.abs(d.balance), d.currency) },
              })) : [
                {
                  name: 'كشف حساب',
                  title: name,
                  columns: [
                    { header: 'التاريخ', key: 'date' },
                    { header: 'الحركة', key: 'type' },
                    { header: 'البيان', key: 'memo' },
                    { header: 'مدين', key: 'debit', type: 'money' },
                    { header: 'دائن', key: 'credit', type: 'money' },
                    { header: 'الرصيد', key: 'running', type: 'money' },
                  ],
                  rows: [
                    { type: 'رصيد أول المدة', running: major(state, st.opening, cur) },
                    ...st.rows.map((r) => ({ date: dateText(r.date), type: r.type, memo: r.memo, debit: r.debit ? major(state, r.debit, cur) : null, credit: r.credit ? major(state, r.credit, cur) : null, running: major(state, r.running, cur) })),
                  ],
                  totals: { debit: major(state, st.totalDebit, cur), credit: major(state, st.totalCredit, cur) },
                },
              ]}
            />
          </div>
          {openMode ? (
          <div className="print-area">
            <div className="print-only">
              <DocHeader title="الفواتير غير المسددة">
                <div>
                  <b>{name}</b>
                </div>
              </DocHeader>
            </div>
            {!openDebts.length ? (
              <Empty>حسابه مسدّد، ما في فواتير ضايل عليها شي.</Empty>
            ) : (
              openDebts.map((d) => {
                const dm = (v: number) => money(state, v, d.currency);
                return (
                  <table key={d.currency} className="table compact statement open-invoices">
                    <thead>
                      <tr>
                        <th>التاريخ</th>
                        <th>المستند</th>
                        <th className="num">قيمته</th>
                        <th className="num">المسدد منه</th>
                        <th className="num">الباقي</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.rows.map((r) => {
                        const inv = showItems ? invoiceByEntry.get(r.entryId) : undefined;
                        return [
                        <tr key={r.entryId} className="clickable" title="اكبس لتفتح المستند" onClick={() => { const t = entryTarget(state, r.entryId); if (t) navigate(t.screen, t.param); }}>
                          <td>{dateText(r.date)}</td>
                          <td>{r.doc}</td>
                          <td className="num">{dm(r.amount)}</td>
                          <td className="num">{r.paid ? dm(r.paid) : ''}</td>
                          <td className="num"><b>{dm(r.remaining)}</b></td>
                        </tr>,
                        inv && inv.lines.length > 0 && (
                          <tr key={`${r.entryId}-items`} className="st-items">
                            <td />
                            <td colSpan={4}><InvoiceItems inv={inv} /></td>
                          </tr>
                        ),
                        ];
                      })}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={4}>{d.balance > 0 ? 'المجموع الباقي عليه' : 'المجموع الباقي إله'}</td>
                        <td className="num"><b>{dm(Math.abs(d.balance))}</b></td>
                      </tr>
                    </tfoot>
                  </table>
                );
              })
            )}
          </div>
          ) : (
          <div className="print-area">
            <div className="print-only">
              <DocHeader title="كشف حساب">
                <div>
                  <b>{name}</b>
                </div>
                {period.key !== 'all' && <div className="ltr">{`${dateText(period.from)} — ${dateText(period.to)}`}</div>}
              </DocHeader>
            </div>
            {!st.rows.length && st.opening === 0 ? (
              <Empty>ما في حركات بهالفترة.</Empty>
            ) : (
              <table className="table compact statement">
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>الحركة</th>
                    <th>البيان</th>
                    <th className="num">مدين</th>
                    <th className="num">دائن</th>
                    <th className="num">الرصيد</th>
                    {showProfit && <th className="num">الربح</th>}
                  </tr>
                </thead>
                <tbody>
                  <tr className="group-row">
                    <td colSpan={5}>رصيد أول المدة</td>
                    <td className="num">{m(st.opening)}</td>
                    {showProfit && <td />}
                  </tr>
                  {st.rows.map((r) => {
                    const inv = showItems && r.invoiceId && !r.type.startsWith('إلغاء') ? invoiceById.get(r.invoiceId) : undefined;
                    return [
                    <tr key={r.entryId} className={`clickable ${r.voided ? 'voided' : ''}`} title="اكبس لتفتح الحركة (وتعدّلها)" onClick={() => { const t = entryTarget(state, r.entryId); if (t) navigate(t.screen, t.param); }}>
                      <td>{dateText(r.date)}</td>
                      <td>
                        {r.type}
                        {/* مدفوعة نقداً: مدين = دائن، فما بتغيّر الرصيد (إذا بدك تنخصم من حسابه عدّلها لـ«دون دفع») */}
                        {r.cash && <small className="muted cash-tag" title="انقبضت/اندفعت نقداً كاملة، فما غيّرت الرصيد"> · نقداً</small>}
                      </td>
                      <td>{r.memo}</td>
                      <td className="num">{r.debit ? m(r.debit) : ''}</td>
                      <td className="num">{r.credit ? m(r.credit) : ''}</td>
                      <td className="num">
                        <b>{m(r.running)}</b>
                      </td>
                      {showProfit && (
                        <td className="num">
                          {(() => {
                            const p = rowProfit(r.invoiceId, r.type, r.voided);
                            return p === null ? '' : <span className={p < 0 ? 'bad' : 'good'}>{money(state, p)}</span>;
                          })()}
                        </td>
                      )}
                    </tr>,
                    inv && inv.lines.length > 0 && (
                      <tr key={`${r.entryId}-items`} className={`st-items ${r.voided ? 'voided' : ''}`}>
                        <td colSpan={2} />
                        <td colSpan={showProfit ? 5 : 4}>
                          <InvoiceItems inv={inv} />
                        </td>
                      </tr>
                    ),
                    ];
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}>المجموع والرصيد آخر المدة</td>
                    <td className="num">{m(st.totalDebit)}</td>
                    <td className="num">{m(st.totalCredit)}</td>
                    <td className="num">
                      <b>{m(st.closing)}</b> {balanceText(st.closing)}
                    </td>
                    {showProfit && (
                      <td className="num">
                        {(() => {
                          const total = st.rows.reduce((s, r) => s + (rowProfit(r.invoiceId, r.type, r.voided) ?? 0), 0);
                          return <b className={total < 0 ? 'bad' : 'good'} title="ربحك من هالزبون بالفترة">{money(state, total)}</b>;
                        })()}
                      </td>
                    )}
                  </tr>
                </tfoot>
              </table>
            )}
          </div>
          )}
        </>
      )}
    </div>
  );
}

/** مواد الفاتورة تحت سطرها بالكشف (كمية × سعر = مبلغ) والمقبوض معها. */
function InvoiceItems({ inv }: { inv: Invoice }) {
  const { state } = useCompany();
  const im = (v: number) => money(state, v, inv.currency);
  return (
    <ul>
      {inv.lines.map((l, i) => {
        const unit = l.unit ?? (l.itemId ? state.items[l.itemId]?.unit : '') ?? '';
        return (
          <li key={i}>
            {l.description} <span>— {qtyText(l.qty)} {unit} × {im(l.price)}{l.discount > 0 ? ` (خصم ${im(l.discount)})` : ''} = {im(lineAmount(l))}</span>
          </li>
        );
      })}
      {inv.discount > 0 && <li>خصم على الفاتورة: <span>{im(inv.discount)}</span></li>}
      {inv.paid > 0 && <li>{inv.kind === 'sale' || inv.kind === 'purchase_return' ? 'انقبض مع الفاتورة' : 'اندفع مع الفاتورة'}: <span>{im(inv.paid)}</span></li>}
    </ul>
  );
}
