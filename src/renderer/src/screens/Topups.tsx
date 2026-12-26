// «الشحن»: رصيد بالمبلغ، باقات ألعاب، بطاقات تطبيقات، عملات رقمية. كل عملية = فاتورة مبيع عادية
// (المخزون = الرصيد الموجود، والربح من كلفة الشراء)، والرقم/الـID ملاحظة عالسطر.
// «مبلغ حر»: بدون مادة، رأس المال والسعر باليد، ورأس المال بيطلع من حساب «رصيد الشحن» (بيزيد بـ«شراء رصيد بالمبلغ»).
import { useMemo, useState } from 'react';
import { accountBalance, isFreeTopupLine, topupAccountId, topupInvoices, topupItems, topupSummary, TOPUP_KIND_LIST, TOPUP_KINDS, type Item, type TopupKind } from '../../../core';
import { convertPrice, fxRates, money, parseAmount, parsePrice, qtyText, toInput, today, useCompany } from '../api';
import { Icon } from '../components/icons';
import { CurrencySelect, Empty, Field, Modal, PageHeader, partyOptions, Picker, Stat, Tabs } from '../components/ui';
import { boxLabel, cashAccounts, userPayBoxes } from './InvoiceEditor';

const FREE = '__free';

export function Topups() {
  const { state, can, call, notify, navigate, user } = useCompany();
  const d = today();
  const base = state.info!.baseCurrency;
  const [kind, setKind] = useState<TopupKind>('balance');
  const [itemId, setItemId] = useState<string | null>(FREE);
  const [amount, setAmount] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [target, setTarget] = useState('');
  const [partyId, setPartyId] = useState<string | null>(null);
  const [onAccount, setOnAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  // مبلغ حر
  const [freeName, setFreeName] = useState('');
  const [freeCur, setFreeCur] = useState(base);
  const [freeCost, setFreeCost] = useState('');
  // عملة رأس المال لحالها (رأس مالو دولار والزبون بيدفع سوري)، محفوظة عالجهاز
  const [costCur, setCostCurState] = useState(() => {
    try {
      const c = localStorage.getItem('wazn.topupCostCur');
      return c && state.currencies[c] ? c : '';
    } catch {
      return '';
    }
  });
  const setCostCur = (c: string) => {
    setCostCurState(c);
    try {
      localStorage.setItem('wazn.topupCostCur', c);
    } catch {
      /* بدون تخزين */
    }
  };
  const [freePrice, setFreePrice] = useState('');
  const [buying, setBuying] = useState(false);
  // القبض على صندوق تاني (شام كاش، بنك...) بأي عملة: '' = الصندوق العادي
  const [payBox, setPayBox] = useState('');
  const payBoxes = userPayBoxes(state, user).filter((b) => b.id !== user.cashAccountId);
  const free = itemId === FREE;
  const info = TOPUP_KINDS[kind];
  const items = useMemo(() => topupItems(state, kind), [state, kind]);
  const all = useMemo(() => topupItems(state), [state]);
  const item: Item | undefined = itemId && !free ? state.items[itemId] : undefined;
  const topupAcc = topupAccountId(state);
  const topupLeft = topupAcc ? accountBalance(state, topupAcc).balance : 0;
  const sum = topupSummary(state, d);
  const recent = useMemo(() => topupInvoices(state).slice(0, 30), [state]);
  const stockOf = (i: Item) => state.stock[i.id]?.totalQty ?? 0;

  // عملة البيع (الرصيد رأس مالو دولار والزبون بيدفع سوري أو تركي...): '' = عملة سعر المادة، والسعر بيتحوّل بسعر اليوم
  const [saleCurPick, setSaleCurPick] = useState('');
  const priceIn = (i: Item, cur: string) => (cur === i.priceCurrency ? i.price : (convertPrice(state, i.price, i.priceCurrency, cur, fxRates(state, d)) ?? 0));
  const pick = (i: Item) => {
    setItemId(i.id);
    const cur = saleCurPick && state.currencies[saleCurPick] ? saleCurPick : i.priceCurrency;
    setUnitPrice(toInput(state, priceIn(i, cur), cur));
    if (!TOPUP_KINDS[i.topup!].byAmount) setAmount('1');
    else setAmount('');
  };
  const qty = Number(amount.replace(',', '.')) || 0;
  const saleCur = item ? (saleCurPick && state.currencies[saleCurPick] ? saleCurPick : item.priceCurrency) : base;
  const changeSaleCur = (c: string) => {
    setSaleCurPick(c);
    if (item) setUnitPrice(toInput(state, priceIn(item, c), c));
  };
  let price = 0;
  try {
    price = item ? parsePrice(state, unitPrice || '0', saleCur) : 0;
  } catch {
    price = 0;
  }
  const total = Math.round(qty * price);

  const amountOf = (t: string, cur: string) => {
    try {
      return t.trim() ? parseAmount(state, t, cur) : 0;
    } catch {
      return -1;
    }
  };
  const cCur = costCur || freeCur;
  const fCostRaw = amountOf(freeCost, cCur);
  // رأس المال بعملة الفاتورة (بسعر اليوم) لأن الفاتورة بعملة وحدة
  const fCost = fCostRaw <= 0 || cCur === freeCur ? fCostRaw : (convertPrice(state, fCostRaw, cCur, freeCur, fxRates(state, d)) ?? -2);
  const fPrice = amountOf(freePrice, freeCur);
  const curSym = (c: string) => state.currencies[c]?.symbol ?? c;
  /** الصندوق اللي بينقبض عليه: الكاشير (وأي عملة تانية) = كل المبلغ جزء على هالصندوق، والمالك بنفس العملة = صندوق الفاتورة. */
  const payArgs = (amount: number, currency: string) => {
    const b = payBoxes.find((x) => x.id === payBox);
    if (!b || onAccount || !(amount > 0)) return {};
    if (user.role === 'owner' && (!b.currency || b.currency === currency)) return { cashAccountId: b.id };
    return { split: [{ cashAccountId: b.id, amount }] };
  };

  const submitFree = async () => {
    if (!(fPrice > 0)) return notify('اكتب قديش على الزبون', 'error');
    if (fCost === -2) return notify('ما في سعر صرف لعملة رأس المال، حطو بالإعدادات', 'error');
    if (fCost < 0) return notify('رأس المال مش رقم صحيح', 'error');
    if (!target.trim() && kind !== 'app') return notify(`اكتب ${info.target}`, 'error');
    if (onAccount && !partyId) return notify('اختار الزبون لتسجّلها على حسابه', 'error');
    const name = freeName.trim() || info.name;
    setBusy(true);
    const res = await call<{ id: string }>('postInvoice', {
      kind: 'sale',
      date: d,
      partyId: partyId || null,
      currency: freeCur,
      lines: [{ itemId: null, description: `شحن ${name}`, qty: 1, price: fPrice, ...(fCost > 0 ? { outCost: fCost, outFrom: 'topup' } : {}), ...(target.trim() ? { note: `${info.target}: ${target.trim()}` } : {}) }],
      ...(onAccount ? { paid: 0 } : {}),
      ...payArgs(fPrice, freeCur),
      notes: 'شحن',
    });
    setBusy(false);
    if (!res) return;
    notify(`تم الشحن: ${name}${target.trim() ? ` ← ${target.trim()}` : ''}`);
    setTarget('');
    setFreeCost('');
    setFreePrice('');
  };

  const submit = async () => {
    if (free) return submitFree();
    if (!item) return notify('اختار شو بدك تشحن', 'error');
    if (!(qty > 0)) return notify(info.byAmount ? 'اكتب المبلغ' : 'اكتب العدد', 'error');
    if (!target.trim() && kind !== 'app') return notify(`اكتب ${info.target}`, 'error');
    if (onAccount && !partyId) return notify('اختار الزبون لتسجّلها على حسابه', 'error');
    setBusy(true);
    const res = await call<{ id: string }>('postInvoice', {
      kind: 'sale',
      date: d,
      partyId: partyId || null,
      currency: saleCur,
      lines: [{ itemId: item.id, qty, price, ...(target.trim() ? { note: `${info.target}: ${target.trim()}` } : {}) }],
      ...(onAccount ? { paid: 0 } : {}),
      ...payArgs(total, saleCur),
      notes: 'شحن',
    });
    setBusy(false);
    if (!res) return;
    notify(`تم الشحن: ${item.name}${target.trim() ? ` ← ${target.trim()}` : ''}`);
    setTarget('');
    if (info.byAmount) setAmount('');
  };

  return (
    <div className="page topups">
      <PageHeader title="الشحن">
        {can('vouchers.create') && (
          <button onClick={() => setBuying(true)}>
            <Icon name="plus" size={16} /> شراء رصيد بالمبلغ
          </button>
        )}
        {can('purchases.create') && (
          <button onClick={() => navigate('purchase')}>
            <Icon name="purchase" size={16} /> شراء باقات (مواد)
          </button>
        )}
      </PageHeader>
      <div className="stats">
        <Stat label="عمليات اليوم" value={String(sum.count)} />
        <Stat label="مبيع اليوم" value={money(state, sum.revenue, base)} />
        {can('profits.view') && <Stat label="ربح اليوم" value={money(state, sum.profit, base)} tone={sum.profit >= 0 ? 'good' : 'bad'} />}
        {topupAcc && can('balances.view') && <Stat label="رصيد الشحن (عند الموزّعين)" value={money(state, topupLeft, base)} tone={topupLeft >= 0 ? undefined : 'bad'} />}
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
          <div className="topup-grid">
            <button className={`topup-tile free ${free ? 'active' : ''}`} onClick={() => setItemId(FREE)}>
              <strong>مبلغ حر</strong>
              <span>رأس المال والسعر باليد</span>
              <small className="muted">بدون باقات ولا مواد</small>
            </button>
          </div>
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
            <p className="muted">إذا بتبيع باقات بسعر ثابت: ضيفها من المواد واختار إلها «نوع الشحن».</p>
          )}
        </section>
        <section className="card">
          <h3>{free ? `${info.name}: مبلغ حر` : item ? item.name : 'الشحن'}</h3>
          {free ? (
            <div className="form-grid">
              <Field label={info.target}>
                <input value={target} onChange={(e) => setTarget(e.target.value)} dir="ltr" inputMode={kind === 'balance' ? 'tel' : 'text'} placeholder={kind === 'balance' ? '09xx xxx xxx' : ''} />
              </Field>
              <Field label="شو (اختياري)">
                <input value={freeName} onChange={(e) => setFreeName(e.target.value)} placeholder={kind === 'balance' ? 'سيريتل 100' : kind === 'game' ? 'ببجي 60 UC' : info.name} />
              </Field>
              <Field label={`رأس المال (${curSym(cCur)})`}>
                <input value={freeCost} onChange={(e) => setFreeCost(e.target.value)} inputMode="decimal" data-free-cost />
                {cCur !== freeCur && fCost > 0 && <small className="muted">= {money(state, fCost, freeCur)}</small>}
              </Field>
              <Field label="عملة رأس المال">
                <CurrencySelect value={cCur} onChange={setCostCur} />
              </Field>
              <Field label={`على الزبون (${curSym(freeCur)})`}>
                <input value={freePrice} onChange={(e) => setFreePrice(e.target.value)} inputMode="decimal" data-free-price />
                {fCost > 0 && fPrice > 0 && fPrice > fCost * 20 && <small data-free-warn style={{ color: '#c0392b', fontWeight: 700 }}>انتبه: سعر البيع أكتر من رأس المال بكتير. تأكد من العملات</small>}
              </Field>
              <Field label="عملة البيع">
                <CurrencySelect value={freeCur} onChange={setFreeCur} />
              </Field>
              <Field label="الزبون (اختياري)">
                <Picker options={partyOptions(state, 'customer')} value={partyId} onChange={setPartyId} placeholder="زبون نقدي" />
              </Field>
            </div>
          ) : (
          <div className="form-grid">
            <Field label={info.target}>
              <input value={target} onChange={(e) => setTarget(e.target.value)} dir="ltr" inputMode={kind === 'balance' ? 'tel' : 'text'} placeholder={kind === 'balance' ? '09xx xxx xxx' : ''} />
            </Field>
            <Field label={info.byAmount ? `المبلغ / الكمية (${item?.unit ?? ''})` : 'العدد'}>
              <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
            </Field>
            <Field label={info.byAmount ? `السعر لكل ${item?.unit ?? 'وحدة'}` : 'السعر'}>
              <input value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} inputMode="decimal" disabled={!can('price.edit')} data-topup-price />
            </Field>
            <Field label="عملة البيع">
              <CurrencySelect value={saleCur} onChange={changeSaleCur} />
            </Field>
            <Field label="الزبون (اختياري)">
              <Picker options={partyOptions(state, 'customer')} value={partyId} onChange={setPartyId} placeholder="زبون نقدي" />
            </Field>
          </div>
          )}
          {partyId && can('sales.credit') && (
            <label className="check">
              <input type="checkbox" checked={onAccount} onChange={(e) => setOnAccount(e.target.checked)} /> على حسابه (دين)
            </label>
          )}
          {payBoxes.length > 0 && !onAccount && (
            <Field label="القبض على">
              <select value={payBox} onChange={(e) => setPayBox(e.target.value)}>
                <option value="">الصندوق</option>
                {payBoxes.map((b) => (
                  <option key={b.id} value={b.id}>
                    {boxLabel(state, b, free ? freeCur : saleCur)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="topup-total">
            <span>المطلوب من الزبون</span>
            <strong>{free ? (fPrice > 0 ? money(state, fPrice, freeCur) : '—') : item ? money(state, total, saleCur) : '—'}</strong>
          </div>
          {free && fPrice > 0 && fCost >= 0 && can('profits.view') && (
            <p className="muted">
              الربح: <b className={fPrice - fCost >= 0 ? 'good' : 'bad'}>{money(state, fPrice - fCost, freeCur)}</b>
            </p>
          )}
          <button className="primary big" disabled={busy || (!item && !free)} onClick={submit}>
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
                const it = l.itemId ? state.items[l.itemId] : undefined;
                return (
                  <tr key={inv.id} className="clickable" onClick={() => navigate('invoice', inv.id)}>
                    <td>{inv.date}</td>
                    <td>
                      {it?.name ?? (isFreeTopupLine(state, l) ? l.description : '')}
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
      {buying && <BuyBalance onClose={() => setBuying(false)} />}
    </div>
  );
}

/** «شراء رصيد بالمبلغ»: دفعت للموزّع من الصندوق، فبيزيد «رصيد الشحن» (ورأس مال كل شحنة حرة بينقص منه). */
function BuyBalance({ onClose }: { onClose: () => void }) {
  const { state, call, notify, user } = useCompany();
  const base = state.info!.baseCurrency;
  const [cur, setCur] = useState(base);
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  // كل الصناديق (شام كاش بالدولار كمان): اختيار صندوق إلو عملة بيغيّر عملة المبلغ
  const boxes = user.role === 'owner' ? cashAccounts(state) : cashAccounts(state, cur);
  const [box, setBox] = useState('');
  const fits = (b: { currency?: string | null }) => !b.currency || b.currency === cur;
  const boxId = boxes.some((b) => b.id === box && fits(b)) ? box : (boxes.find((b) => b.currency === cur) ?? boxes.find(fits) ?? boxes[0])?.id ?? '';
  return (
    <Modal title="شراء رصيد بالمبلغ" onClose={onClose}>
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          let v = 0;
          try {
            v = parseAmount(state, amount, cur);
          } catch {
            v = 0;
          }
          if (!(v > 0)) return notify('اكتب المبلغ اللي دفعتو', 'error');
          const res = await call('postVoucher', { kind: 'payment', date: today(), amount: v, currency: cur, accountId: 'topup', cashAccountId: boxId, memo: memo.trim() || 'شراء رصيد شحن' });
          if (!res) return;
          notify('انضاف عرصيد الشحن');
          onClose();
        }}
      >
        <p className="muted wide">المبلغ اللي دفعتو للموزّع. بيطلع من الصندوق وبيزيد «رصيد الشحن»، وكل شحنة بمبلغ حر بتنقص منو برأس مالها.</p>
        <Field label="المبلغ">
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" autoFocus />
        </Field>
        <Field label="العملة">
          <CurrencySelect value={cur} onChange={setCur} />
        </Field>
        <Field label="من الصندوق">
          <select
            value={boxId}
            onChange={(e) => {
              setBox(e.target.value);
              const c = state.accounts[e.target.value]?.currency;
              if (c && c !== cur) setCur(c);
            }}
          >
            {boxes.map((b) => (
              <option key={b.id} value={b.id}>
                {boxLabel(state, b, cur)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="ملاحظة (الموزّع، الشريحة...)">
          <input value={memo} onChange={(e) => setMemo(e.target.value)} />
        </Field>
        <div className="button-row wide">
          <button className="primary" type="submit">
            تسجيل
          </button>
          <button type="button" onClick={onClose}>
            إلغاء
          </button>
        </div>
      </form>
    </Modal>
  );
}
