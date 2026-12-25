// نقل الحمولات بالوزن: كل حمولة سيارة = قبان (قائم وفارغ) + شراء من المورد + بيع للعميل بنفس الوزن + أجرة نقل.
// الحسابات كلها فواتير عادية، فالديون وكشوف الحساب والطباعة بتمشي لحالها.
import { useMemo, useState } from 'react';
import { haulList, haulNet, haulSummary, haulTotals, type Haul } from '../../../core';
import { dateText, money, parseAmount, parsePrice, qtyText, toInput, today, useCompany } from '../api';
import { Icon } from '../components/icons';
import { ConfirmButton, CurrencySelect, Empty, Field, itemOptions, Modal, PageHeader, partyOptions, Picker, SearchBox, Stat, Tabs } from '../components/ui';
import { boxLabel, cashAccounts } from './InvoiceEditor';

const num = (s: string) => Number(String(s).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[٫،,]/g, '.').trim()) || 0;

export function Hauls() {
  const { state, can, call, notify, navigate } = useCompany();
  const [tab, setTab] = useState<'all' | 'cancelled'>('all');
  const [q, setQ] = useState('');
  const [form, setForm] = useState<Haul | null | false>(false);
  const showCost = can('costs.view');
  const list = useMemo(() => haulList(state, { cancelled: tab === 'cancelled' }), [state, tab]);
  const name = (id?: string) => (id ? (state.parties[id]?.name ?? '') : '');
  const query = q.trim();
  const shown = query
    ? list.filter((h) => [h.vehicle, h.driver, h.ticket, name(h.supplierId), name(h.customerId), state.items[h.itemId]?.name, String(h.number)].some((t) => t?.includes(query)))
    : list;
  const d = today();
  const active = useMemo(() => haulList(state), [state]);
  const todayT = haulTotals(state, active.filter((h) => h.date === d));
  const monthT = haulTotals(state, active.filter((h) => h.date.startsWith(d.slice(0, 7))));
  const units = (t: Record<string, number>) => Object.entries(t).map(([u, n]) => `${qtyText(n)} ${u}`).join(' + ') || '0';
  const profits = (t: Record<string, number>) => Object.entries(t).map(([c, n]) => money(state, n, c)).join(' + ') || money(state, 0);

  return (
    <div className="page hauls">
      <PageHeader title="الحمولات">
        {can('purchases.create') && (
          <button className="primary" onClick={() => setForm(null)} data-new-haul>
            <Icon name="plus" size={16} /> حمولة جديدة
          </button>
        )}
      </PageHeader>
      <div className="stats">
        <Stat label="حمولات اليوم" value={String(todayT.count)} hint={units(todayT.byUnit)} />
        <Stat label="حمولات هالشهر" value={String(monthT.count)} hint={units(monthT.byUnit)} />
        {showCost && <Stat label="ربح هالشهر" value={profits(monthT.profit)} tone="good" />}
      </div>
      <div className="toolbar">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'all', label: 'الحمولات' },
            { key: 'cancelled', label: 'الملغاة' },
          ]}
        />
        <SearchBox value={q} onChange={setQ} placeholder="بحث: رقم السيارة، السائق، المورد، العميل، رقم القبان..." />
      </div>
      <section className="card">
        {shown.length === 0 ? (
          <Empty>{tab === 'all' && !query ? 'ما في حمولات لسا. اكبس «حمولة جديدة» وسجّل وزن القبان والمورد والعميل.' : 'ما في نتائج'}</Empty>
        ) : (
          <table className="table" data-hauls>
            <thead>
              <tr>
                <th>رقم</th>
                <th>السيارة</th>
                <th>الحمولة</th>
                <th>من ← إلى</th>
                <th className="num">المبيع</th>
                {showCost && <th className="num">الربح</th>}
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((h) => {
                const s = haulSummary(state, h);
                const item = state.items[h.itemId];
                return (
                  <tr key={h.id} data-haul={h.number}>
                    <td>
                      <b className="mono">{h.number}</b>
                      <div>
                        <small className="muted">{dateText(h.date)}</small>
                      </div>
                    </td>
                    <td>
                      <span style={{ whiteSpace: 'nowrap' }}>{h.vehicle || '—'}</span>
                      {(h.driver || h.ticket) && (
                        <div>
                          <small className="muted">{[h.driver, h.ticket ? `قبان ${h.ticket}` : ''].filter(Boolean).join(' · ')}</small>
                        </div>
                      )}
                    </td>
                    <td>
                      {item?.name} <b>{qtyText(h.qty)}</b> {item?.unit}
                    </td>
                    <td>
                      {name(h.supplierId) || 'نقدي'}
                      <div>← {name(h.customerId) || 'نقدي'}</div>
                    </td>
                    <td className="num">
                      {money(state, s.sell, h.currency)}
                      {showCost && (
                        <>
                          <div>
                            <small className="muted">شراء {money(state, s.buy, h.currency)}</small>
                          </div>
                          {s.freight > 0 && (
                            <div>
                              <small className="muted">نقل {money(state, s.freight, h.currency)}</small>
                            </div>
                          )}
                        </>
                      )}
                    </td>
                    {showCost && <td className={`num ${s.profit >= 0 ? 'good' : 'bad'}`}>{money(state, s.profit, h.currency)}</td>}
                    <td className="row-actions">
                      <button className="icon" title="فاتورة المبيع" onClick={() => navigate('invoice', h.saleId)}>
                        <Icon name="receipt" size={16} />
                      </button>
                      {h.status === 'active' && can('purchases.create') && (
                        <>
                          <button className="icon" title="تعديل" onClick={() => setForm(h)} data-haul-edit>
                            <Icon name="customize" size={16} />
                          </button>
                          <ConfirmButton
                            label="إلغاء"
                            confirmLabel="أكيد؟"
                            className="link danger"
                            onConfirm={async () => {
                              const res = await call('cancelHaul', h.id, today() < h.date ? h.date : today());
                              if (res) notify(`انلغت الحمولة رقم ${h.number}`);
                            }}
                          />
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
      {form !== false && <HaulForm haul={form} onClose={() => setForm(false)} />}
    </div>
  );
}

/** حمولة جديدة أو تعديل حمولة. */
function HaulForm({ haul, onClose }: { haul: Haul | null; onClose: () => void }) {
  const { state, call, notify } = useCompany();
  const base = state.info!.baseCurrency;
  const last = haulList(state)[0];
  const prevVehicles = useMemo(() => [...new Set(haulList(state).map((h) => h.vehicle).filter(Boolean) as string[])].slice(0, 50), [state]);
  const [date, setDate] = useState(haul?.date ?? today());
  const [itemId, setItemId] = useState<string | null>(haul?.itemId ?? last?.itemId ?? null);
  const [vehicle, setVehicle] = useState(haul?.vehicle ?? '');
  const [driver, setDriver] = useState(haul?.driver ?? '');
  const [ticket, setTicket] = useState(haul?.ticket ?? '');
  const [gross, setGross] = useState(haul?.gross ? String(haul.gross) : '');
  const [tare, setTare] = useState(haul?.tare !== undefined ? String(haul.tare) : '');
  const [qtyText_, setQty] = useState(haul ? String(haul.qty) : '');
  const [qtyTyped, setQtyTyped] = useState(!!haul && !haul.gross);
  const [currency, setCurrency] = useState(haul?.currency ?? last?.currency ?? base);
  const [supplierId, setSupplierId] = useState<string | null>(haul?.supplierId ?? null);
  const [customerId, setCustomerId] = useState<string | null>(haul?.customerId ?? null);
  const [buy, setBuy] = useState(haul ? toInput(state, haul.buyPrice, haul.currency) : '');
  const [sell, setSell] = useState(haul ? toInput(state, haul.sellPrice, haul.currency) : '');
  const [supPaid, setSupPaid] = useState('');
  const [cusPaid, setCusPaid] = useState('');
  const [freight, setFreight] = useState(haul?.freight ? toInput(state, haul.freight, haul.currency) : '');
  const [carrierId, setCarrierId] = useState<string | null>(haul?.freightPartyId ?? null);
  const boxes = cashAccounts(state).filter((a) => !a.archived);
  const [box, setBox] = useState((boxes.find((b) => b.currency === currency) ?? boxes[0])?.id ?? '');
  const [notes, setNotes] = useState(haul?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const item = itemId ? state.items[itemId] : undefined;
  const net = haulNet(num(gross), tare.trim() ? num(tare) : undefined, item?.unit);
  const qty = qtyTyped || net === null ? num(qtyText_) : net;
  const price = (t: string) => {
    try {
      return t.trim() ? parsePrice(state, t, currency) : 0;
    } catch {
      return -1;
    }
  };
  const amount = (t: string) => {
    try {
      return t.trim() ? parseAmount(state, t, currency) : 0;
    } catch {
      return -1;
    }
  };
  const bp = price(buy);
  const sp = price(sell);
  const fr = amount(freight);
  const buyTotal = Math.round(qty * Math.max(0, bp));
  const sellTotal = Math.round(qty * Math.max(0, sp));
  const profit = sellTotal - buyTotal - Math.max(0, fr);

  const save = async () => {
    if (!item) return notify('اختار المادة', 'error');
    if (!(qty > 0)) return notify('اكتب الوزن (القائم والفارغ أو الصافي)', 'error');
    if (!(bp > 0)) return notify('اكتب سعر الشراء', 'error');
    if (!(sp > 0)) return notify('اكتب سعر المبيع', 'error');
    if (fr < 0 || amount(supPaid) < 0 || amount(cusPaid) < 0) return notify('في مبلغ مش رقم صحيح', 'error');
    const draft = {
      date,
      itemId: item.id,
      qty,
      ...(num(gross) > 0 ? { gross: num(gross), tare: num(tare) } : {}),
      vehicle,
      driver,
      ticket,
      currency,
      ...(supplierId ? { supplierId, supplierPaid: amount(supPaid) } : {}),
      buyPrice: bp,
      ...(customerId ? { customerId, customerPaid: amount(cusPaid) } : {}),
      sellPrice: sp,
      ...(fr > 0 ? { freight: fr, ...(carrierId ? { freightPartyId: carrierId } : {}) } : {}),
      ...(box ? { cashAccountId: box } : {}),
      notes,
    };
    setBusy(true);
    const res = haul ? await call<Haul>('editHaul', haul.id, draft) : await call<Haul>('postHaul', draft);
    setBusy(false);
    if (!res) return;
    notify(haul ? `تعدّلت الحمولة رقم ${res.value.number}` : `انسجّلت الحمولة رقم ${res.value.number}`);
    onClose();
  };

  return (
    <Modal title={haul ? `تعديل الحمولة رقم ${haul.number}` : 'حمولة جديدة'} onClose={onClose} width={760}>
      <div className="form-grid" data-haul-form>
        <Field label="التاريخ">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="المادة">
          <Picker options={itemOptions(state, (i) => i.kind === 'stock')} value={itemId} onChange={setItemId} placeholder="رمل، بحص، قمح..." />
        </Field>
        <Field label="رقم السيارة">
          <input value={vehicle} onChange={(e) => setVehicle(e.target.value)} list="haul-vehicles" data-haul-vehicle />
          <datalist id="haul-vehicles">
            {prevVehicles.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </Field>
        <Field label="السائق">
          <input value={driver} onChange={(e) => setDriver(e.target.value)} />
        </Field>
        <Field label="رقم بطاقة القبان">
          <input value={ticket} onChange={(e) => setTicket(e.target.value)} dir="ltr" />
        </Field>
        <Field label="العملة">
          <CurrencySelect value={currency} onChange={setCurrency} />
        </Field>
      </div>
      <h4>الوزن</h4>
      <div className="form-grid">
        <Field label="القائم (كيلو)">
          <input value={gross} onChange={(e) => { setGross(e.target.value); setQtyTyped(false); }} inputMode="decimal" data-haul-gross />
        </Field>
        <Field label="الفارغ (كيلو)">
          <input value={tare} onChange={(e) => { setTare(e.target.value); setQtyTyped(false); }} inputMode="decimal" data-haul-tare />
        </Field>
        <Field label={`الصافي${item?.unit ? ` (${item.unit})` : ''}`}>
          <input
            value={qtyTyped || net === null ? qtyText_ : String(net)}
            onChange={(e) => {
              setQty(e.target.value);
              setQtyTyped(true);
            }}
            inputMode="decimal"
            data-haul-net
          />
        </Field>
      </div>
      <div className="form-grid">
        <Field label="المورد (منين انحملت)">
          <Picker options={partyOptions(state, 'supplier')} value={supplierId} onChange={setSupplierId} placeholder="بدون مورد (دفع كاش)" />
        </Field>
        <Field label={`سعر الشراء${item?.unit ? ` لكل ${item.unit}` : ''}`}>
          <input value={buy} onChange={(e) => setBuy(e.target.value)} inputMode="decimal" data-haul-buy />
        </Field>
        {supplierId && (
          <Field label="دفعتلو هلق (والباقي دين)">
            <input value={supPaid} onChange={(e) => setSupPaid(e.target.value)} inputMode="decimal" placeholder="0" />
          </Field>
        )}
        <Field label="العميل (لوين انفرغت)">
          <Picker options={partyOptions(state, 'customer')} value={customerId} onChange={setCustomerId} placeholder="زبون نقدي" />
        </Field>
        <Field label={`سعر المبيع${item?.unit ? ` لكل ${item.unit}` : ''}`}>
          <input value={sell} onChange={(e) => setSell(e.target.value)} inputMode="decimal" data-haul-sell />
        </Field>
        {customerId && (
          <Field label="قبضت منو هلق (والباقي دين)">
            <input value={cusPaid} onChange={(e) => setCusPaid(e.target.value)} inputMode="decimal" placeholder="0" />
          </Field>
        )}
        <Field label="أجرة النقل (اختياري)">
          <input value={freight} onChange={(e) => setFreight(e.target.value)} inputMode="decimal" placeholder="0" data-haul-freight />
        </Field>
        {fr > 0 && (
          <Field label="الأجرة على حساب">
            <Picker options={partyOptions(state, 'supplier')} value={carrierId} onChange={setCarrierId} placeholder="دفعتها من الصندوق" />
          </Field>
        )}
        <Field label="الصندوق">
          <select value={box} onChange={(e) => setBox(e.target.value)}>
            {boxes.map((b) => (
              <option key={b.id} value={b.id}>
                {boxLabel(state, b, currency)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="ملاحظات" wide>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      {qty > 0 && (bp > 0 || sp > 0) && (
        <p className="muted" data-haul-summary>
          الشراء <b>{money(state, buyTotal, currency)}</b> · المبيع <b>{money(state, sellTotal, currency)}</b>
          {fr > 0 && (
            <>
              {' '}
              · النقل <b>{money(state, fr, currency)}</b>
            </>
          )}{' '}
          · الربح <b className={profit >= 0 ? 'good' : 'bad'}>{money(state, profit, currency)}</b>
        </p>
      )}
      <div className="form-actions">
        <button type="button" onClick={onClose}>
          إلغاء
        </button>
        <button type="button" className="primary" disabled={busy} onClick={() => void save()} data-haul-save>
          <Icon name="check" size={16} /> حفظ الحمولة
        </button>
      </div>
    </Modal>
  );
}
