import { useMemo, useState } from 'react';
import { invoiceNo, invoiceProfit, isMarketer, marketerTerms, partyBalance, type Invoice, type Party } from '../../../core';
import { dateText, money, parseAmount, toInput, today, uid, useCompany } from '../api';
import { askConfirm, Empty, Field, Modal, PageHeader, Picker, Stat } from '../components/ui';
import { Icon } from '../components/icons';
import { PayForm } from './Debts';

type Period = 'month' | 'last' | 'year' | 'all';
const PERIODS: { key: Period; label: string }[] = [
  { key: 'month', label: 'هالشهر' },
  { key: 'last', label: 'الشهر الماضي' },
  { key: 'year', label: 'هالسنة' },
  { key: 'all', label: 'الكل' },
];

function range(p: Period, d: string): [string, string] {
  const [y, m] = d.split('-').map(Number) as [number, number];
  const pad = (n: number) => String(n).padStart(2, '0');
  if (p === 'month') return [`${y}-${pad(m)}-01`, d];
  if (p === 'last') {
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    return [`${py}-${pad(pm)}-01`, `${py}-${pad(pm)}-31`];
  }
  if (p === 'year') return [`${y}-01-01`, d];
  return ['0000-01-01', '9999-12-31'];
}

/** الزبون موقّف عنه العمولة من تاريخ (فواتيره من هالتاريخ وبعد) */
const stopped = (m: Party, inv: Invoice) => !!(inv.partyId && m.commissionStops?.[inv.partyId] && inv.date >= m.commissionStops[inv.partyId]!);

/** المسوّقين: كل مسوّق، فواتيره اللي جابها، وعمولته (المستحقة والمدفوعة والباقية). العمولة ما بتطلع بالفاتورة للزبون. */
export function Marketers() {
  const { state, navigate, can, call, notify } = useCompany();
  const base = state.info!.baseCurrency;
  const [period, setPeriod] = useState<Period>('month');
  const [open, setOpen] = useState<string | null>(null);
  const [pay, setPay] = useState<Party | null>(null);
  const [edit, setEdit] = useState<Party | 'new' | null>(null);
  const [from, to] = range(period, today());
  const toBase = (minor: number, cur: string, rate: number) => Math.round(minor * rate * 10 ** ((state.currencies[base]?.decimals ?? 2) - (state.currencies[cur]?.decimals ?? 2)));

  const rows = useMemo(() => {
    // عمولة كل فاتورة من قيدها المسجّل (بتضل صح حتى لو تغيّرت نسبة المسوّق بعدين)
    const commissionOf = (inv: Invoice, m: Party) => {
      const e = state.entries.find((x) => x.source?.type === 'commission' && x.source.id === inv.id && !state.voided[x.id] && !x.voidOf);
      const l = e?.lines.find((x) => x.partyId === m.id);
      return l ? { amount: l.credit, base: l.baseCredit } : { amount: 0, base: 0 };
    };
    return Object.values(state.parties)
      .filter((p) => isMarketer(p) && !p.archived)
      .map((m) => {
        const invoices = state.invoices
          .filter((i) => i.marketerId === m.id && i.kind === 'sale' && !i.voidEntryId && i.date >= from && i.date <= to)
          .sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number)
          .map((i) => ({ inv: i, com: commissionOf(i, m), profit: invoiceProfit(state, i).profit }));
        const sales = invoices.reduce((t, x) => t + toBase(x.inv.total, x.inv.currency, x.inv.rate), 0);
        const earned = invoices.reduce((t, x) => t + x.com.base, 0);
        const profit = invoices.reduce((t, x) => t + x.profit, 0);
        const bal = partyBalance(state, m.id).base;
        const owed = Math.max(0, -bal);
        const over = Math.max(0, bal);
        return { m, invoices, sales, earned, owed, over, profit };
      })
      .sort((a, b) => b.sales - a.sales);
  }, [state, from, to]);

  const totals = rows.reduce((t, r) => ({ sales: t.sales + r.sales, earned: t.earned + r.earned, owed: t.owed + r.owed, count: t.count + r.invoices.length }), { sales: 0, earned: 0, owed: 0, count: 0 });

  return (
    <div className="page">
      <PageHeader title="المسوّقين">
        {can('parties.manage') && (
          <button className="primary" onClick={() => setEdit('new')}>
            <Icon name="plus" size={16} /> مسوّق جديد
          </button>
        )}
      </PageHeader>
      <p className="muted">كل مسوّق إلو نسبة من ربح الفواتير اللي بيجيبها (سعر البيع ناقص تكلفة البضاعة، كل فاتورة لحالها). بفاتورة المبيع اختار «عن طريق مسوّق» (ما بيطلع للزبون)، وعمولته بتنسجّل لحالها مصروف ودين إلو، وبتدفعها من هون.</p>

      <div className="segmented">
        {PERIODS.map((p) => (
          <button key={p.key} className={period === p.key ? 'active' : ''} onClick={() => setPeriod(p.key)}>
            {p.label}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <Empty>ما في مسوّقين لسا. اكبس «مسوّق جديد» وحط اسمه ونسبته (مثلاً أحمد 5%).</Empty>
      ) : (
        <>
          <div className="stats">
            <Stat label="مبيعات المسوّقين" value={money(state, totals.sales)} hint={`${totals.count} فاتورة`} />
            <Stat label="عمولاتهم بهالفترة" value={money(state, totals.earned)} />
            <Stat label="باقي إلهم (كل الفترات)" value={money(state, totals.owed)} tone={totals.owed ? 'bad' : undefined} />
          </div>
          <div className="marketers">
            {rows.map(({ m, invoices, sales, earned, owed, over, profit }) => (
              <section key={m.id} className="card marketer-card">
                <div className="marketer-head" onClick={() => setOpen(open === m.id ? null : m.id)}>
                  <div>
                    <h3>
                      {m.name} <span className="tag">{marketerTerms(m)}</span>
                    </h3>
                    {m.phone && <small className="muted ltr">{m.phone}</small>}
                  </div>
                  <div className="marketer-nums">
                    <span>
                      <small>فواتير</small>
                      <b>{invoices.length}</b>
                    </span>
                    <span>
                      <small>مبيعاته</small>
                      <b>{money(state, sales)}</b>
                    </span>
                    {can('profits.view') && (
                      <span>
                        <small>ربح فواتيره</small>
                        <b>{money(state, profit)}</b>
                      </span>
                    )}
                    <span>
                      <small>عمولته</small>
                      <b>{money(state, earned)}</b>
                    </span>
                    <span>
                      <small>{over > 0 ? 'أخد زيادة' : 'باقي إلو'}</small>
                      <b className={owed || over ? 'bad' : 'good'}>{money(state, over > 0 ? over : owed)}</b>
                    </span>
                  </div>
                </div>
                <div className="button-row">
                  <button className="ghost small" onClick={() => setOpen(open === m.id ? null : m.id)}>
                    {open === m.id ? 'سكّر الفواتير' : `فواتيره (${invoices.length})`}
                  </button>
                  {can('vouchers.create') && owed > 0 && (
                    <button className="primary small" onClick={() => setPay(m)}>
                      دفع العمولة
                    </button>
                  )}
                  {can('parties.manage') && (
                    <button className="ghost small" onClick={() => setEdit(m)}>
                      تعديل النسبة
                    </button>
                  )}
                  {can('vouchers.create') && can('profits.view') && invoices.length > 0 && (
                    <button
                      className="ghost small"
                      title="للفواتير القديمة اللي انحسبت عمولتها من قيمة الفاتورة: بتنحسب من جديد من ربح كل فاتورة"
                      onClick={async () => {
                        if (!(await askConfirm(`تعيد حساب عمولات ${m.name} (${marketerTerms(m)})؟ العمولات القديمة بتتصحّح، والمدفوع إلو بيضل محسوب.`))) return;
                        const r = (await call<{ changed: number; before: number; after: number }>('recalcCommissions', m.id, today()))?.value;
                        if (r) notify(r.changed ? `تصحّحت ${r.changed} فاتورة: العمولة كانت ${money(state, r.before)} وصارت ${money(state, r.after)}` : 'العمولات مزبوطة، ما في شي يتصحّح');
                      }}
                    >
                      أعد حساب العمولات من الربح
                    </button>
                  )}
                  {can('vouchers.create') && over > 0 && (
                    <button
                      className="ghost small"
                      title="إذا ما رح تسترجع الزيادة منه: بتنحسب عمولة إضافية وبيرجع حسابه صفر"
                      onClick={async () => {
                        if (!(await askConfirm(`${m.name} أخد ${money(state, over)} زيادة عن عمولته. بدك تصفّرها؟ بتنحسب مصروف عمولة إضافية وبيرجع حسابه صفر. (إذا بدك تخصمها من عمولاته الجاية لا تصفّرها)`))) return;
                        if (await call('writeOffMarketerOver', m.id, today())) notify(`تم: حساب ${m.name} رجع صفر`);
                      }}
                    >
                      صفّر الزيادة
                    </button>
                  )}
                  {can('vouchers.create') &&
                    state.entries.some((e) => e.source?.type === 'commission' && e.source.id.startsWith('over:') && !e.voidOf && !state.voided[e.id] && e.lines.some((l) => l.partyId === m.id)) && (
                      <button
                        className="ghost small"
                        title="الزيادة بترجع دين عليه وبتنخصم من عمولاته الجاية، وبتنشال من مصاريف العمولات"
                        onClick={async () => {
                          if (!(await askConfirm(`ترجّع الزيادة اللي صفّرتها دين على ${m.name}؟ بتنشال من مصاريف العمولات (فالربح بيرجع)، وبتنخصم من عمولاته الجاية.`))) return;
                          if (await call('undoMarketerWriteOff', m.id, today())) notify(`تم: الزيادة رجعت دين على ${m.name}`);
                        }}
                      >
                        رجّع الزيادة دين عليه
                      </button>
                    )}
                  <button className="ghost small" onClick={() => navigate('statement', `party:${m.id}`)}>
                    كشف حسابه
                  </button>
                </div>
                {open === m.id &&
                  (invoices.length === 0 ? (
                    <p className="muted">ما في فواتير إلو بهالفترة.</p>
                  ) : (
                    <table className="table compact">
                      <thead>
                        <tr>
                          <th>التاريخ</th>
                          <th>الفاتورة</th>
                          <th>الزبون</th>
                          <th className="num">قيمة الفاتورة</th>
                          {can('profits.view') && <th className="num">ربح الفاتورة</th>}
                          <th className="num">العمولة ({marketerTerms(m)})</th>
                          {can('vouchers.create') && <th />}
                        </tr>
                      </thead>
                      <tbody>
                        {invoices.map(({ inv, com, profit: p }) => (
                          <tr key={inv.id} className="clickable" onClick={() => navigate('invoice', inv.id)}>
                            <td>{dateText(inv.date)}</td>
                            <td className="mono">#{invoiceNo(inv)}</td>
                            <td>{inv.partyId ? state.parties[inv.partyId]?.name : 'زبون نقدي'}</td>
                            <td className="num">{money(state, inv.total, inv.currency)}</td>
                            {can('profits.view') && <td className={`num ${p < 0 ? 'bad' : ''}`}>{money(state, p)}</td>}
                            <td className={`num ${state.commissionOff?.[inv.id] ? 'muted' : 'good'}`}>
                              {state.commissionOff?.[inv.id] ? 'بدون عمولة' : stopped(m, inv) ? 'زبون بدون عمولة' : money(state, com.amount, inv.currency)}
                              {m.commissionOnPaid && !state.commissionOff?.[inv.id] && !stopped(m, inv) && <small className="muted"> (عالمقبوض)</small>}
                            </td>
                            {can('vouchers.create') && (
                              <td onClick={(e) => e.stopPropagation()}>
                                <button
                                  className="ghost small"
                                  onClick={async () => {
                                    const off = !!state.commissionOff?.[inv.id];
                                    if (await call('setInvoiceCommission', inv.id, off, today())) notify(off ? `رجعت العمولة عن فاتورة #${inv.number}` : `انشالت العمولة عن فاتورة #${inv.number}`);
                                  }}
                                >
                                  {state.commissionOff?.[inv.id] ? 'رجّع العمولة' : 'بدون عمولة'}
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ))}
              </section>
            ))}
          </div>
        </>
      )}
      {pay && <PayForm party={pay} direction="out" onClose={() => setPay(null)} />}
      {edit && <MarketerForm party={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function MarketerForm({ party, onClose }: { party: Party | null; onClose: () => void }) {
  const { state, call, notify } = useCompany();
  const [name, setName] = useState(party?.name ?? '');
  const [phone, setPhone] = useState(party?.phone ?? '');
  const [rate, setRate] = useState(party?.marketerRate ? String(party.marketerRate) : '');
  // طريقة العمولة: % من الربح (الافتراضي)، % من إجمالي الفاتورة، أو مبلغ ثابت على كل فاتورة
  const baseCur = state.info!.baseCurrency;
  const [mode, setMode] = useState<'profit' | 'total' | 'fixed'>(party?.commissionMode ?? 'profit');
  const [fixed, setFixed] = useState(party?.commissionFixed ? toInput(state, party.commissionFixed, baseCur) : '');
  const [onPaid, setOnPaid] = useState(!!party?.commissionOnPaid);
  const [stops, setStops] = useState<Record<string, string>>({ ...(party?.commissionStops ?? {}) });
  const customers = Object.values(state.parties).filter((p) => !p.archived && p.kind !== 'supplier' && p.id !== party?.id && !stops[p.id]);
  const save = async () => {
    const r = Number(rate.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
    if (!name.trim()) return notify('اكتب اسم المسوّق', 'error');
    let amount = 0;
    if (mode === 'fixed') {
      try {
        amount = parseAmount(state, fixed, baseCur);
      } catch (e) {
        return notify((e as Error).message, 'error');
      }
      if (!(amount > 0)) return notify('اكتب مبلغ العمولة على كل فاتورة', 'error');
    } else if (!(r > 0 && r <= 100)) return notify('النسبة لازم تكون بين 0 و100', 'error');
    const twin = !party && Object.values(state.parties).find((p) => !p.archived && p.name.trim() === name.trim());
    const base: Party = party ?? (twin || { id: uid(), name: name.trim(), kind: 'supplier' });
    const { marketerRate: _r, commissionFixed: _f, commissionMode: _m, commissionOnPaid: _p, commissionStops: _s, ...rest } = base;
    void _r;
    void _f;
    void _m;
    void _p;
    void _s;
    const next: Party = {
      ...rest,
      name: name.trim(),
      commissionMode: mode,
      ...(mode === 'fixed' ? { commissionFixed: amount } : { marketerRate: r }),
      ...(phone.trim() ? { phone: phone.trim() } : {}),
      ...(onPaid ? { commissionOnPaid: true } : {}),
      ...(Object.keys(stops).length ? { commissionStops: stops } : {}),
    };
    if (await call('saveParty', next)) {
      // القواعد الجديدة بتنطبق على فواتيره: كلها إذا تغيّر «عالمقبوض»، وإلا بس فواتير الزباين اللي تغيّروا
      const old = party?.commissionStops ?? {};
      const changed = [...new Set([...Object.keys(old), ...Object.keys(stops)])].filter((id) => old[id] !== stops[id]);
      let n = 0;
      if (party && !!party.commissionOnPaid !== onPaid) n = Number((await call<number>('resyncMarketer', next.id, today()))?.value ?? 0);
      else if (party && changed.length) n = Number((await call<number>('resyncMarketer', next.id, today(), changed))?.value ?? 0);
      notify(party ? `تم التعديل${n ? ` (تصحّحت عمولة ${n} فاتورة)` : ''}` : `تمت إضافة ${next.name} كمسوّق (${marketerTerms(next)})`);
      onClose();
    }
  };
  return (
    <Modal title={party ? `تعديل ${party.name}` : 'مسوّق جديد'} onClose={onClose} width={480}>
      <div className="form-grid">
        <Field label="الاسم" wide>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلاً: أحمد" autoFocus />
        </Field>
        <Field label="طريقة العمولة" wide>
          <select value={mode} onChange={(e) => setMode(e.target.value as 'profit' | 'total' | 'fixed')}>
            <option value="profit">نسبة % من ربح الفاتورة</option>
            <option value="total">نسبة % من إجمالي الفاتورة</option>
            <option value="fixed">مبلغ ثابت على كل فاتورة</option>
          </select>
        </Field>
        {mode === 'fixed' ? (
          <Field label={`المبلغ على كل فاتورة (${state.currencies[baseCur]?.symbol ?? baseCur})`}>
            <input value={fixed} onChange={(e) => setFixed(e.target.value)} inputMode="decimal" placeholder="مثلاً 5000" />
          </Field>
        ) : (
          <Field label={mode === 'total' ? 'نسبته % من إجمالي الفاتورة' : 'نسبته % من ربح الفاتورة'}>
            <input value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" placeholder={mode === 'total' ? 'مثلاً 5' : 'مثلاً 33.33 (التلت)'} />
          </Field>
        )}
        <Field label="رقم الهاتف (اختياري)">
          <input dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <label className="check wide">
          <input type="checkbox" checked={onPaid} onChange={(e) => setOnPaid(e.target.checked)} />
          العمولة بس على المقبوض من الفاتورة (بتكبر كل ما الزبون يدفع، والفاتورة الآجلة ما إلها عمولة لحد ما تندفع)
        </label>
        <div className="wide commission-stops">
          <b>زباين بدون عمولة</b>
          <small className="muted"> — فواتيرهم من التاريخ اللي بتحطه وبعد ما إلها عمولة حتى لو مدفوعة</small>
          {Object.entries(stops).map(([id, from]) => (
            <div key={id} className="stop-row">
              <span>{state.parties[id]?.name ?? '—'}</span>
              <span className="muted">من</span>
              <input type="date" value={from} onChange={(e) => e.target.value && setStops({ ...stops, [id]: e.target.value })} />
              <button
                className="ghost small"
                onClick={() => {
                  const { [id]: _x, ...restStops } = stops;
                  void _x;
                  setStops(restStops);
                }}
              >
                ×
              </button>
            </div>
          ))}
          <Picker
            options={customers.map((p) => ({ id: p.id, label: p.name, ...(p.phone ? { hint: p.phone } : {}) }))}
            value={null}
            onChange={(id) => id && setStops({ ...stops, [id]: today() })}
            placeholder="+ ضيف زبون بدون عمولة..."
          />
        </div>
      </div>
      <p className="muted">
        {mode === 'profit'
          ? 'العمولة من ربح كل فاتورة (سعر البيع ناقص تكلفة البضاعة). إذا الفاتورة ما فيها ربح ما في عمولة. التلت = 33.33.'
          : mode === 'total'
            ? 'العمولة من إجمالي الفاتورة (بعد الخصم وقبل الضريبة)، بغض النظر عن الربح.'
            : 'نفس المبلغ على كل فاتورة مبيع بتنعمل عن طريقه، مهما كانت قيمتها.'}{' '}
        تغيير النسبة بيمشي على الفواتير الجاية بس (وزر «إعادة حساب العمولات» بيطبّقه عالقديمة). «عالمقبوض» والزباين بدون عمولة بينطبقوا فوراً. ولفاتورة وحدة: افتح «فواتيره» واكبس «بدون عمولة» جنبها.
      </p>
      <div className="form-actions">
        <button className="primary big" onClick={save}>
          حفظ
        </button>
      </div>
    </Modal>
  );
}
