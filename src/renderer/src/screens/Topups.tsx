// «الشحن»: رصيد بالمبلغ، باقات ألعاب، بطاقات تطبيقات، عملات رقمية. كل عملية = فاتورة مبيع عادية
// (المخزون = الرصيد الموجود، والربح من كلفة الشراء)، والرقم/الـID ملاحظة عالسطر.
import { useMemo, useState } from 'react';
import { topupInvoices, topupItems, topupSummary, TOPUP_KIND_LIST, TOPUP_KINDS, type Item, type TopupKind } from '../../../core';
import { money, parsePrice, qtyText, toInput, today, useCompany } from '../api';
import { Icon } from '../components/icons';
import { Empty, Field, PageHeader, partyOptions, Picker, Stat, Tabs } from '../components/ui';

export function Topups() {
  const { state, can, call, notify, navigate } = useCompany();
  const d = today();
  const base = state.info!.baseCurrency;
  const [kind, setKind] = useState<TopupKind>('balance');
  const [itemId, setItemId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [target, setTarget] = useState('');
  const [partyId, setPartyId] = useState<string | null>(null);
  const [onAccount, setOnAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const info = TOPUP_KINDS[kind];
  const items = useMemo(() => topupItems(state, kind), [state, kind]);
  const all = useMemo(() => topupItems(state), [state]);
  const item: Item | undefined = itemId ? state.items[itemId] : undefined;
  const sum = topupSummary(state, d);
  const recent = useMemo(() => topupInvoices(state).slice(0, 30), [state]);
  const stockOf = (i: Item) => state.stock[i.id]?.totalQty ?? 0;

  const pick = (i: Item) => {
    setItemId(i.id);
    setUnitPrice(toInput(state, i.price, i.priceCurrency));
    if (!TOPUP_KINDS[i.topup!].byAmount) setAmount('1');
    else setAmount('');
  };
  const qty = Number(amount.replace(',', '.')) || 0;
  const price = item ? parsePrice(state, unitPrice || '0', item.priceCurrency) : 0;
  const total = Math.round(qty * price);

  const submit = async () => {
    if (!item) return notify('اختار شو بدك تشحن', 'error');
    if (!(qty > 0)) return notify(info.byAmount ? 'اكتب المبلغ' : 'اكتب العدد', 'error');
    if (!target.trim() && kind !== 'app') return notify(`اكتب ${info.target}`, 'error');
    if (onAccount && !partyId) return notify('اختار الزبون لتسجّلها على حسابه', 'error');
    setBusy(true);
    const res = await call<{ id: string }>('postInvoice', {
      kind: 'sale',
      date: d,
      partyId: partyId || null,
      currency: item.priceCurrency,
      lines: [{ itemId: item.id, qty, price, ...(target.trim() ? { note: `${info.target}: ${target.trim()}` } : {}) }],
      ...(onAccount ? { paid: 0 } : {}),
      notes: 'شحن',
    });
    setBusy(false);
    if (!res) return;
    notify(`تم الشحن: ${item.name}${target.trim() ? ` ← ${target.trim()}` : ''}`);
    setTarget('');
    if (info.byAmount) setAmount('');
  };

  if (!all.length)
    return (
      <div className="page topups">
        <PageHeader title="الشحن" />
        <section className="card">
          <h3>ما في مواد شحن لسا</h3>
          <p className="muted">
            افتح المواد ← مادة جديدة (أو عدّل مادة)، واختار من «نوع الشحن»: رصيد، ألعاب، تطبيقات، أو عملات رقمية. بعدها اشتري الرصيد أو الباقات بفاتورة شراء متل أي بضاعة، وبتطلع هون.
          </p>
          <div className="button-row">
            {can('items.manage') && (
              <button className="primary" onClick={() => navigate('items')}>
                <Icon name="plus" size={16} /> إضافة مواد شحن
              </button>
            )}
          </div>
          <ul className="muted topup-examples">
            <li>رصيد سيريتل / MTN: الوحدة «ليرة رصيد»، سعر المبيع لكل وحدة (مثلاً 1.05)، والشراء من الموزّع بكلفته</li>
            <li>شدّات ببجي 60 UC، جواهر فري فاير 100: باقة بسعر ثابت</li>
            <li>Google Play 10$، iTunes 25$: بطاقة بسعر ثابت</li>
            <li>USDT: الوحدة «USDT» وسعرها بالدولار</li>
          </ul>
        </section>
      </div>
    );

  return (
    <div className="page topups">
      <PageHeader title="الشحن">
        {can('purchases.create') && (
          <button onClick={() => navigate('purchase')}>
            <Icon name="purchase" size={16} /> شراء رصيد / باقات
          </button>
        )}
      </PageHeader>
      <div className="stats">
        <Stat label="عمليات اليوم" value={String(sum.count)} />
        <Stat label="مبيع اليوم" value={money(state, sum.revenue, base)} />
        {can('profits.view') && <Stat label="ربح اليوم" value={money(state, sum.profit, base)} tone={sum.profit >= 0 ? 'good' : 'bad'} />}
      </div>
      <Tabs
        tabs={TOPUP_KIND_LIST.map((k) => ({ key: k, label: `${TOPUP_KINDS[k].name} (${all.filter((i) => i.topup === k).length})` }))}
        value={kind}
        onChange={(k) => {
          setKind(k);
          setItemId(null);
        }}
      />
      <p className="muted">{info.hint}</p>
      <div className="two-col">
        <section className="card">
          <h3>اختار</h3>
          {items.length ? (
            <div className="topup-grid">
              {items.map((i) => (
                <button key={i.id} className={`topup-tile ${itemId === i.id ? 'active' : ''}`} onClick={() => pick(i)}>
                  <strong>{i.name}</strong>
                  <span>
                    {money(state, i.price, i.priceCurrency)}
                    {TOPUP_KINDS[i.topup!].byAmount ? ` / ${i.unit}` : ''}
                  </span>
                  {can('stock.qty') && (
                    <small className={stockOf(i) <= (i.minStock ?? 0) ? 'bad' : 'muted'}>
                      {TOPUP_KINDS[i.topup!].byAmount ? 'الرصيد' : 'الموجود'}: {qtyText(stockOf(i))} {i.unit}
                    </small>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <Empty>ما في مواد «{info.name}». ضيفها من المواد واختار نوع الشحن</Empty>
          )}
        </section>
        <section className="card">
          <h3>{item ? item.name : 'الشحن'}</h3>
          <div className="form-grid">
            <Field label={info.target}>
              <input value={target} onChange={(e) => setTarget(e.target.value)} dir="ltr" inputMode={kind === 'balance' ? 'tel' : 'text'} placeholder={kind === 'balance' ? '09xx xxx xxx' : ''} />
            </Field>
            <Field label={info.byAmount ? `المبلغ / الكمية (${item?.unit ?? ''})` : 'العدد'}>
              <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
            </Field>
            <Field label={info.byAmount ? `السعر لكل ${item?.unit ?? 'وحدة'}` : 'السعر'}>
              <input value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} inputMode="decimal" disabled={!can('price.edit')} />
            </Field>
            <Field label="الزبون (اختياري)">
              <Picker options={partyOptions(state, 'customer')} value={partyId} onChange={setPartyId} placeholder="زبون نقدي" />
            </Field>
          </div>
          {partyId && can('sales.credit') && (
            <label className="check">
              <input type="checkbox" checked={onAccount} onChange={(e) => setOnAccount(e.target.checked)} /> على حسابه (دين)
            </label>
          )}
          <div className="topup-total">
            <span>المطلوب من الزبون</span>
            <strong>{item ? money(state, total, item.priceCurrency) : '—'}</strong>
          </div>
          <button className="primary big" disabled={busy || !item} onClick={submit}>
            <Icon name="check" size={18} /> شحن
          </button>
        </section>
      </div>
      <section className="card">
        <h3>آخر عمليات الشحن</h3>
        {recent.length ? (
          <table className="table">
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>الشحن</th>
                <th>الرقم / الحساب</th>
                <th>الزبون</th>
                <th>المبلغ</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((inv) => {
                const l = inv.lines[0]!;
                const it = state.items[l.itemId!];
                return (
                  <tr key={inv.id} className="clickable" onClick={() => navigate('invoice', inv.id)}>
                    <td>{inv.date}</td>
                    <td>
                      {it?.name}
                      {it && TOPUP_KINDS[it.topup!].byAmount ? ` × ${qtyText(l.qty)}` : l.qty !== 1 ? ` × ${qtyText(l.qty)}` : ''}
                    </td>
                    <td dir="ltr">{(l.note ?? '').replace(/^[^:]*:\s*/, '')}</td>
                    <td>{inv.partyId ? state.parties[inv.partyId]?.name : 'نقدي'}</td>
                    <td>{money(state, inv.total, inv.currency)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <Empty>ما في عمليات شحن لسا</Empty>
        )}
      </section>
    </div>
  );
}
