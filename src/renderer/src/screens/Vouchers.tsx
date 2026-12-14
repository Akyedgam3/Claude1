import { useEffect, useMemo, useState } from 'react';
import { confirmCashOut } from '../components/cashGuard';
import { amountInWords, displayDecimals, INVOICE_KIND_NAMES, PARTNER_MOVE_NAMES, partyDebts, type CompanyState, type JournalEntry, type PartnerMoveKind } from '../../../core';
import { dateText, inputToRate, major, money, parseAmount, toInput, today, useCompany } from '../api';
import { DocHeader, ExportButtons, PrintButtons } from '../components/print';
import { sendWhatsApp } from '../components/whatsapp';
import { useSticky } from '../components/sticky';
import { ConfirmButton, CurrencySelect, Empty, Field, Modal, PageHeader, partyOptions, Picker } from '../components/ui';
import { cashAccounts } from './InvoiceEditor';

export function Vouchers({ initialKind, editId }: { initialKind?: 'receipt' | 'payment'; editId?: string } = {}) {
  const { state, call, notify, can } = useCompany();
  const base = state.info!.baseCurrency;
  const [kind, setKind] = useState<'receipt' | 'payment'>(initialKind ?? 'receipt');
  const [target, setTarget] = useState<'party' | 'account' | 'partner'>('party');
  // شريك: إيداع رأس مال (قبض)، أو سحب من رأس المال/الأرباح (دفع) — نفس حركات شاشة الشركاء
  const [partnerId, setPartnerId] = useState<string>('');
  const [partnerOut, setPartnerOut] = useState<PartnerMoveKind>('profit_out');
  const [partyId, setPartyId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState('5209');
  const [amount, setAmount] = useState('');
  const [applies, setApplies] = useState<Record<string, string>>({});
  const [currency, setCurrency] = useState(base);
  const [rate, setRate] = useState('');
  const [cash, setCash] = useState('');
  const [date, setDate] = useState(today());
  const [memo, setMemo] = useState('');
  const [printing, setPrinting] = useState<JournalEntry | null>(null);
  // تعديل سند: بيتعبّى بالفورم، والحفظ بيلغي القديم وبيسجّل الجديد بنفس الرقم
  const [editing, setEditing] = useState<JournalEntry | null>(null);
  const startEdit = (e: JournalEntry) => {
    const c = e.lines[1]!;
    const box = e.lines[0]!;
    setEditing(e);
    setKind(e.source?.type === 'payment' ? 'payment' : 'receipt');
    if (c.partyId) {
      setTarget('party');
      setPartyId(c.partyId);
    } else {
      setTarget('account');
      setAccountId(c.accountId);
    }
    setCurrency(c.currency);
    setAmount(toInput(state, c.debit || c.credit, c.currency));
    setCash(box.accountId);
    setDate(e.date);
    setMemo(e.memo.replace(/^سند (قبض|دفع) رقم \d+: /, ''));
    // الفواتير اللي كان السند مسدّدها بتبيّن معبّاية، وفيك تغيّرها (تسكير الفواتير اللي بدك ياها)
    const amt = c.debit || c.credit;
    const prev: Record<string, string> = {};
    for (const a of e.applies ?? []) prev[a.entryId] = toInput(state, a.amount, c.currency);
    if (e.appliesTo && !e.applies?.length) prev[e.appliesTo] = toInput(state, amt, c.currency);
    setApplies(prev);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  useEffect(() => {
    if (!editId) return;
    const e = state.entries.find((x) => x.id === editId);
    if (e && !state.voided[e.id] && !e.voidOf) startEdit(e);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  const boxes = cashAccounts(state, currency);
  const cashId = boxes.some((b) => b.id === cash) ? cash : (boxes.find((b) => b.currency === currency) ?? boxes[0])?.id ?? '1101';
  const counterAccounts = useMemo(
    () =>
      Object.values(state.accounts)
        .filter((a) => !a.isGroup && !a.archived && (a.type !== 'equity' || can('cash.manage')) && (!a.currency || a.currency === currency) && (kind === 'payment' ? ['expense', 'equity', 'liability'].includes(a.type) : ['revenue', 'equity', 'liability'].includes(a.type)))
        .sort((a, b) => a.id.localeCompare(b.id)),
    [state.accounts, kind, currency, can],
  );
  // الحساب المعروض هو نفسه الذي يُرحَّل عليه (لا قيمة مخفية خارج القائمة)
  const counterId = counterAccounts.some((a) => a.id === accountId) ? accountId : (counterAccounts[0]?.id ?? '');

  const [q, setQ] = useSticky('vouchers.q', '', undefined, false, true);
  useEffect(() => setApplies({}), [partyId, currency, kind]);
  const history = useMemo(() => {
    const w = q.trim().toLowerCase();
    const num = w.replace(/[,\s]/g, '');
    const hit = (e: (typeof state.entries)[number]) => {
      const c = e.lines[1]!;
      const who = c.partyId ? state.parties[c.partyId]?.name : state.accounts[c.accountId]?.name;
      if (`${e.memo ?? ''} ${who ?? ''} ${dateText(e.date)} ${e.number}`.toLowerCase().includes(w)) return true;
      return /^[\d.]+$/.test(num) && String(major(state, c.debit || c.credit, c.currency)).replace(/[,\s]/g, '').includes(num);
    };
    return state.entries
      .filter((e) => (e.source?.type === 'receipt' || e.source?.type === 'payment') && !e.voidOf && (!w || hit(e)))
      .sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number)
      .slice(0, w ? 500 : 200);
  }, [state, q]);

  const partners = Object.values(state.partners ?? {}).filter((p) => p.active !== false);
  const canPartners = can('partners.manage') && partners.length > 0;
  const partnerSel = partners.some((p) => p.id === partnerId) ? partnerId : (partners[0]?.id ?? '');
  const submit = async () => {
    if (target === 'partner') {
      let amt: number;
      try {
        amt = parseAmount(state, amount, base);
      } catch (e) {
        return notify((e as Error).message, 'error');
      }
      if (!partnerSel) return notify('اختر الشريك', 'error');
      const moveKind: PartnerMoveKind = kind === 'receipt' ? 'capital_in' : partnerOut;
      if (kind === 'payment' && !(await confirmCashOut(state, cashId, base, amt))) return;
      if (await call('partnerMove', { partnerId: partnerSel, kind: moveKind, amount: amt, date, memo: memo.trim(), cashAccountId: cashId })) {
        notify(`تم تسجيل ${PARTNER_MOVE_NAMES[moveKind]}`);
        setAmount('');
        setMemo('');
      }
      return;
    }
    let minor: number;
    try {
      minor = parseAmount(state, amount, currency);
    } catch (e) {
      return notify((e as Error).message, 'error');
    }
    if (target === 'party' && !partyId) return notify('اختر العميل أو المورد', 'error');
    const draft = {
      kind,
      date,
      amount: minor,
      currency,
      ...(currency !== base && Number(rate) ? { rate: inputToRate(state, currency, Number(rate)) } : {}),
      ...(target === 'party' ? { partyId } : { accountId: counterId }),
      cashAccountId: cashId,
      memo: memo.trim() || (kind === 'receipt' ? 'قبض' : 'دفع'),
      ...(target === 'party' && Object.values(applies).some((v) => v.trim())
        ? { applies: Object.entries(applies).filter(([, v]) => v.trim()).map(([entryId, v]) => ({ entryId, amount: parseAmount(state, v, currency) })) }
        : target === 'party' && editing
          ? { applies: [] } // مسح التوزيع بالتعديل: بيرجع عالأقدم (بدونها التعديل كان يرجّع التوزيع القديم)
          : {}),
    };
    if (kind === 'payment' && !editing && !(await confirmCashOut(state, cashId, currency, minor))) return;
    const res = editing ? await call<JournalEntry>('editVoucher', editing.id, draft) : await call<JournalEntry>('postVoucher', draft);
    if (res) {
      notify(editing ? 'تم تعديل السند' : 'تم حفظ السند');
      setEditing(null);
      setAmount('');
      setApplies({});
      setMemo('');
      setPrinting(res.value);
    }
  };

  return (
    <div className="page">
      <PageHeader title="سندات القبض والدفع">
        <ExportButtons
          name="السندات"
          sheets={() => [
            {
              name: 'السندات',
              columns: [
                { header: 'التاريخ', key: 'date' },
                { header: 'البيان', key: 'memo' },
                { header: 'الطرف / الحساب', key: 'counter' },
                { header: 'العملة', key: 'currency' },
                { header: 'قبض', key: 'in', type: 'money' },
                { header: 'دفع', key: 'out', type: 'money' },
              ],
              rows: history.map((e) => {
                const c = e.lines[1]!;
                return {
                  date: dateText(e.date),
                  memo: e.memo,
                  counter: c.partyId ? state.parties[c.partyId]?.name : state.accounts[c.accountId]?.name,
                  currency: c.currency,
                  in: e.source?.type === 'receipt' ? major(state, c.credit, c.currency) : null,
                  out: e.source?.type === 'payment' ? major(state, c.debit, c.currency) : null,
                };
              }),
            },
          ]}
        />
      </PageHeader>
      <section className="card">
        {editing && (
          <div className="banner draft-banner">
            عم تعدّل «{editing.memo}». لما تحفظ، القديم بينلغى بتاريخه وبينسجّل الجديد بنفس الرقم.{' '}
            <button type="button" className="ghost small" onClick={() => (setEditing(null), setAmount(''), setMemo(''))}>
              إلغاء التعديل
            </button>
          </div>
        )}
        <div className="segmented">
          <button className={kind === 'receipt' ? 'active' : ''} onClick={() => setKind('receipt')}>
            سند قبض (استلام مال)
          </button>
          <button className={kind === 'payment' ? 'active' : ''} onClick={() => setKind('payment')}>
            سند دفع (دفع مال)
          </button>
        </div>
        <form
          className="form-grid four"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Field label={kind === 'receipt' ? 'مِن' : 'إلى'}>
            <select
              value={target}
              onChange={(e) => {
                const t = e.target.value as typeof target;
                setTarget(t);
                if (t === 'partner') setCurrency(base);
              }}
            >
              <option value="party">عميل / مورد</option>
              <option value="account">{kind === 'payment' ? 'مصروف / حساب آخر' : 'إيراد / حساب آخر'}</option>
              {canPartners && !editing && <option value="partner">{kind === 'receipt' ? 'شريك (إيداع رأس مال)' : 'شريك (سحب)'}</option>}
            </select>
          </Field>
          {target === 'partner' ? (
            <>
              <Field label="الشريك">
                <select value={partnerSel} onChange={(e) => setPartnerId(e.target.value)}>
                  {partners.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              {kind === 'payment' && (
                <Field label="نوع السحب">
                  <select value={partnerOut} onChange={(e) => setPartnerOut(e.target.value as PartnerMoveKind)}>
                    <option value="profit_out">{PARTNER_MOVE_NAMES.profit_out}</option>
                    <option value="capital_out">{PARTNER_MOVE_NAMES.capital_out}</option>
                  </select>
                </Field>
              )}
            </>
          ) : target === 'party' ? (
            <Field label="الاسم">
              <Picker options={partyOptions(state)} value={partyId} onChange={setPartyId} />
              {partyId && <PartyOpenInfo state={state} partyId={partyId} />}
            </Field>
          ) : (
            <Field label="الحساب">
              <select value={counterId} onChange={(e) => setAccountId(e.target.value)}>
                {counterAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="المبلغ">
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
          </Field>
          {target === 'party' && partyId && <ApplyInvoices state={state} partyId={partyId} currency={currency} exclude={editing?.id} values={applies} onChange={(v, total) => { setApplies(v); if (total) setAmount(toInput(state, total, currency)); }} />}
          {target !== 'partner' && (
            <Field label="العملة">
              <CurrencySelect value={currency} onChange={setCurrency} />
            </Field>
          )}
          {currency !== base && target !== 'partner' && (
            <Field label="سعر الصرف (اختياري)">
              <input value={rate} onChange={(e) => setRate(e.target.value)} placeholder="سعر اليوم المسجّل" />
            </Field>
          )}
          <Field label="الصندوق">
            <select value={cashId} onChange={(e) => setCash(e.target.value)}>
              {boxes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="التاريخ">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="البيان" wide>
            <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="دفعة على الحساب، أجرة محل، أمبيرات..." />
          </Field>
          <div className="form-actions wide">
            <button className="primary">{editing ? 'حفظ التعديل' : 'حفظ السند'}</button>
          </div>
        </form>
      </section>

      <section className="card">
        <h3>آخر السندات</h3>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالسندات: اسم، بيان، رقم، مبلغ، تاريخ..." style={{ maxWidth: 380, marginBottom: 8 }} />
        {history.length === 0 ? (
          <Empty>لا توجد سندات</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>البيان</th>
                <th>الطرف / الحساب</th>
                <th className="num">المبلغ</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {history.map((e) => {
                const counter = e.lines[1]!;
                const voided = !!state.voided[e.id];
                return (
                  <tr key={e.id} className={voided ? 'voided' : ''}>
                    <td>{dateText(e.date)}</td>
                    <td>{e.memo}</td>
                    <td>{counter.partyId ? state.parties[counter.partyId]?.name : state.accounts[counter.accountId]?.name}</td>
                    <td className={`num ${e.source?.type === 'receipt' ? 'credit' : 'debit'}`}>{money(state, counter.debit || counter.credit, counter.currency)}</td>
                    <td className="button-row">
                      <button className="ghost" onClick={() => setPrinting(e)}>
                        طباعة
                      </button>
                      {voided ? (
                        <span className="tag bad">ملغى</span>
                      ) : (
                        <>
                          {can('vouchers.void') && can('vouchers.create') && (
                            <button className="ghost" onClick={() => startEdit(e)}>
                              تعديل
                            </button>
                          )}
                          {can('vouchers.void') && <ConfirmButton label="إلغاء" onConfirm={() => call('voidEntry', e.id, today()).then((r) => r && notify('تم إلغاء السند'))} />}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
      {printing && <VoucherPrint entry={printing} onClose={() => setPrinting(null)} />}
    </div>
  );
}

function VoucherPrint({ entry, onClose }: { entry: JournalEntry; onClose: () => void }) {
  const { state, notify } = useCompany();
  const users = state.users;
  const counter = entry.lines[1]!;
  const amount = counter.debit || counter.credit;
  const receipt = entry.source?.type === 'receipt';
  const name = counter.partyId ? state.parties[counter.partyId]?.name : state.accounts[counter.accountId]?.name;
  // رصيد الطرف بعد هالسند (بعملة السند): «الباقي عليه» متل الفاتورة
  const after = useMemo(() => {
    if (!counter.partyId) return null;
    let sum = 0;
    for (const e of state.entries) {
      for (const l of e.lines) if (l.partyId === counter.partyId && l.currency === counter.currency) sum += l.debit - l.credit;
      if (e.id === entry.id) break;
    }
    return sum;
  }, [state.entries, entry.id, counter.partyId, counter.currency]);
  return (
    <Modal title="طباعة السند" onClose={onClose} width={760}>
      <div className="button-row">
        <PrintButtons kind="receipt" name={entry.memo} />
        <button
          className="whatsapp"
          onClick={() => {
            // نص السند عالواتساب (طلب زبون): المبلغ والسبب والباقي بعده
            const phone = counter.partyId ? state.parties[counter.partyId]?.phone : undefined;
            const shop = state.info!.name;
            const why = entry.memo.split(':').slice(1).join(':').trim();
            const lines = [
              `*${receipt ? 'سند قبض' : 'سند دفع'}* — ${entry.memo.split(':')[0]}`,
              `التاريخ: ${dateText(entry.date)}`,
              `${receipt ? 'استلمنا من' : 'دفعنا إلى'}: ${name ?? ''}`,
              `المبلغ: *${money(state, amount, counter.currency)}*`,
              ...(why ? [`وذلك عن: ${why}`] : []),
              ...(after !== null ? [after === 0 ? 'الحساب بعد هالسند: صفر' : `${after > 0 ? 'الباقي عليك' : 'الباقي إلك'}: *${money(state, Math.abs(after), counter.currency)}*`] : []),
              '',
              shop,
            ];
            void sendWhatsApp(phone, lines.join('\n'), notify);
          }}
        >
          واتساب
        </button>
      </div>
      <div className="paper-preview">
        <div className="print-area invoice-doc">
          <DocHeader title={receipt ? 'سند قبض' : 'سند دفع'}>
            <div>{entry.memo.split(':')[0]}</div>
            <div>
              التاريخ: <span className="ltr">{dateText(entry.date)}</span>
            </div>
          </DocHeader>
          <div className="voucher-body">
            <p>
              {receipt ? 'استلمنا من' : 'دفعنا إلى'}: <strong>{name}</strong>
            </p>
            <p>
              مبلغاً وقدره: <strong className="grand">{money(state, amount, counter.currency)}</strong>
            </p>
            <p className="doc-words">{amountInWords(amount, counter.currency, displayDecimals(state, counter.currency))}</p>
            <p>وذلك عن: {entry.memo.split(':').slice(1).join(':').trim() || '—'}</p>
            {after !== null && (
              <p>
                {after === 0 ? 'الحساب بعد هالسند: ' : after > 0 ? 'الباقي عليه (إلنا): ' : 'الباقي له (علينا): '}
                <strong>{after === 0 ? 'صفر' : money(state, Math.abs(after), counter.currency)}</strong>
              </p>
            )}
          </div>
          <footer className="doc-footer signatures">
            <span>المستلم</span>
            <span>المحاسب: {users[entry.createdBy]?.displayName ?? ''}</span>
          </footer>
        </div>
      </div>
    </Modal>
  );
}

/** توزيع السند على فواتير مفتوحة بمبالغ محددة (كلي أو جزئي): الباقي بيروح على الأقدم. */
export function ApplyInvoices({ state, partyId, currency, exclude, values, onChange }: { state: CompanyState; partyId: string; currency: string; exclude?: string; values: Record<string, string>; onChange: (v: Record<string, string>, total: number) => void }) {
  const rows = useMemo(() => {
    // بالتعديل: الفواتير المفتوحة بدون هالسند (اللي كان مسدّدها بترجع تبيّن)
    const s = exclude ? { ...state, entries: state.entries.filter((e) => e.id !== exclude) } : state;
    const d = partyDebts(s, partyId, { explicitOnly: !!exclude }).find((x) => x.currency === currency);
    return (d?.open ?? []).map((o) => ({ o, inv: state.invoices.find((i) => i.entryId === o.entryId) })).filter((x) => x.inv);
  }, [state, partyId, currency, exclude]);
  if (rows.length < (exclude ? 1 : 2)) return null;
  const sum = (v: Record<string, string>) => Object.values(v).reduce((t, x) => { try { return t + (x.trim() ? parseAmount(state, x, currency) : 0); } catch { return t; } }, 0);
  const set = (id: string, text: string) => { const v = { ...values, [id]: text }; onChange(v, sum(v)); };
  const all = () => { const v: Record<string, string> = {}; for (const { o } of rows) v[o.entryId] = toInput(state, Math.abs(o.remaining), currency); onChange(v, sum(v)); };
  return (
    <div className="apply-invoices">
      <div className="button-row">
        <b>سدّد فواتير محددة (اختياري)</b>
        <button type="button" className="ghost small" onClick={all}>تسديد الكل</button>
        <button type="button" className="ghost small" onClick={() => onChange({}, 0)}>مسح</button>
      </div>
      {rows.map(({ o, inv }) => (
        <label key={o.entryId} className="apply-row">
          <span>
            {INVOICE_KIND_NAMES[inv!.kind]} {inv!.number} <small className="muted">({dateText(inv!.date)}) · باقي {money(state, Math.abs(o.remaining), currency)}</small>
          </span>
          <input value={values[o.entryId] ?? ''} onChange={(e) => set(o.entryId, e.target.value)} inputMode="decimal" placeholder="المبلغ" style={{ maxWidth: 140 }} />
        </label>
      ))}
      <small className="muted">المبلغ فوق بيتحدّث لمجموع اللي كتبتو. إذا زدت عليه، الزيادة بتروح على الأقدم.</small>
    </div>
  );
}

/** تحت اسم الزبون/المورد بالسند: رصيده والفواتير المفتوحة (السند بينوزّع عليها بالأقدم أول). */
function PartyOpenInfo({ state, partyId }: { state: CompanyState; partyId: string }) {
  const debts = useMemo(() => partyDebts(state, partyId), [state, partyId]);
  const rows = debts.filter((d) => d.balance !== 0);
  if (!rows.length) return <small className="muted voucher-party-info">حسابه صفر، ما في فواتير مفتوحة</small>;
  return (
    <div className="voucher-party-info">
      {rows.map((d) => {
        const open = d.open
          .map((o) => ({ o, inv: state.invoices.find((i) => i.entryId === o.entryId) }))
          .filter((x) => x.inv)
          .slice(0, 5);
        return (
          <div key={d.currency}>
            <small>
              {d.balance > 0 ? 'الرصيد عليه: ' : 'الرصيد إله: '}
              <b className={d.balance > 0 ? 'bad' : 'good'}>{money(state, Math.abs(d.balance), d.currency)}</b>
            </small>
            {open.length > 0 && (
              <small className="muted">
                {' '}— الفواتير المفتوحة (الدفعة بتنحسب عالأقدم أول):{' '}
                {open.map(({ o, inv }) => `${INVOICE_KIND_NAMES[inv!.kind]} ${inv!.number}: باقي ${money(state, Math.abs(o.remaining), d.currency)}`).join('، ')}
              </small>
            )}
          </div>
        );
      })}
    </div>
  );
}
