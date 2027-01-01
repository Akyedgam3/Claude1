import { useMemo, useState } from 'react';
import type { Invoice, Item } from '../../../core';
import { dateText, money, parseAmount, toInput, today, useCompany } from '../api';
import { Icon } from '../components/icons';
import { CameraScanButton, CurrencySelect, Empty, Field, matches, Modal, PageHeader, partyOptions, Picker, SearchBox } from '../components/ui';
import { boxLabel, cashAccounts } from './InvoiceEditor';
import { LabelSheet } from './Items';

// ───────────── الأجهزة المستعملة ─────────────
// كل جهاز منشتريه من زبون = مادة لحالها (`used`) ما بتطلع بالمواد ولا نقطة البيع.
// الشراء = فاتورة شراء نقدية من الصندوق اللي بينختار، والبيع = فاتورة مبيع من هون.

interface Row {
  item: Item;
  serial?: string;
  buy?: Invoice;
  cost: number;
  sale?: Invoice;
  salePrice: number;
}

export function UsedDevices() {
  const { state, can } = useCompany();
  const [tab, setTab] = useState<'in' | 'sold'>('in');
  const [query, setQuery] = useState('');
  const [buying, setBuying] = useState(false);
  const [selling, setSelling] = useState<Row | null>(null);
  // ملصق لكل جهاز: باركود الـ IMEI نفسو (إذا إلو) فبمسحو بينزل هالجهاز بالذات
  const [labels, setLabels] = useState<Item[] | null>(null);
  const labelOf = (r: Row): Item => {
    const cond = r.item.attributes?.['الحالة'];
    return { ...r.item, name: cond ? `${r.item.name} · ${cond}` : r.item.name, barcode: r.serial ?? r.item.code };
  };
  const rows = useMemo<Row[]>(() => {
    const live = state.invoices.filter((i) => !i.voidEntryId);
    return Object.values(state.items)
      .filter((i) => i.used && !i.archived)
      .map((item) => {
        const buy = live.find((v) => v.kind === 'purchase' && v.lines.some((l) => l.itemId === item.id));
        const sale = [...live].reverse().find((v) => v.kind === 'sale' && v.lines.some((l) => l.itemId === item.id));
        const bl = buy?.lines.find((l) => l.itemId === item.id);
        const sl = sale?.lines.find((l) => l.itemId === item.id);
        const serial = bl?.serials?.[0] ?? Object.keys(state.stock[item.id]?.serials ?? {})[0];
        return { item, ...(serial ? { serial } : {}), ...(buy ? { buy } : {}), cost: bl?.price ?? 0, ...(sale ? { sale } : {}), salePrice: sl?.price ?? 0 };
      })
      .sort((a, b) => (b.buy?.date ?? '').localeCompare(a.buy?.date ?? ''));
  }, [state]);
  const inShop = (r: Row) => (state.stock[r.item.id]?.totalQty ?? 0) > 0;
  const shown = rows.filter((r) => (tab === 'in' ? inShop(r) : !inShop(r) && r.sale) && matches(query, r.item.name, r.serial, r.item.code, r.item.attributes?.['البايع'], r.item.attributes?.['الحالة']));
  const count = rows.filter(inShop).length;
  const showCost = can('costs.view');
  const showProfit = showCost && can('profits.view');
  return (
    <div className="page">
      <PageHeader title="الأجهزة المستعملة">
        {can('purchases.create') && (
          <button className="primary" onClick={() => setBuying(true)}>
            <Icon name="plus" size={16} /> شراء جهاز مستعمل
          </button>
        )}
      </PageHeader>
      <p className="muted">الجهاز المستعمل بينحفظ هون لحالو (مش بالمواد ولا بنقطة البيع): سعر الشراء بينقص من الصندوق اللي بتختارو، ولما تبيعو بيطلع ربحو لحالو.</p>
      <div className="toolbar">
        <div className="tabs">
          <button className={tab === 'in' ? 'active' : ''} onClick={() => setTab('in')}>
            بالمحل ({count})
          </button>
          <button className={tab === 'sold' ? 'active' : ''} onClick={() => setTab('sold')}>
            انباعت
          </button>
        </div>
        <SearchBox value={query} onChange={setQuery} placeholder="بحث بالموديل أو IMEI أو البايع..." />
      </div>
      {!shown.length ? (
        <Empty>{tab === 'in' ? 'ما في أجهزة مستعملة بالمحل. اكبس «شراء جهاز مستعمل».' : 'ما انباع شي لسا.'}</Empty>
      ) : (
        <div className="table-wrap card">
          <table className="used-devices">
            <thead>
              <tr>
                <th>الرمز</th>
                <th>الموديل</th>
                <th>IMEI / S/N</th>
                <th>الحالة</th>
                <th>البايع</th>
                <th>تاريخ الشراء</th>
                {showCost && <th>سعر الشراء</th>}
                {tab === 'in' ? <th>سعر البيع</th> : <th>انباع بـ</th>}
                {tab === 'sold' && showProfit && <th>الربح</th>}
                {tab === 'in' && <th />}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const cur = r.buy?.currency ?? r.item.priceCurrency;
                return (
                  <tr key={r.item.id} data-used={r.item.code}>
                    <td>{r.item.code}</td>
                    <td>{r.item.name}</td>
                    <td dir="ltr">{r.serial ?? '—'}</td>
                    <td>{r.item.attributes?.['الحالة'] ?? '—'}</td>
                    <td>
                      {r.item.attributes?.['البايع'] ?? (r.buy?.partyId ? state.parties[r.buy.partyId]?.name : '') ?? ''}
                      {r.item.attributes?.['هاتف البايع'] && <div className="muted" dir="ltr">{r.item.attributes['هاتف البايع']}</div>}
                    </td>
                    <td>{r.buy ? dateText(r.buy.date) : '—'}</td>
                    {showCost && <td>{money(state, r.cost, cur)}</td>}
                    {tab === 'in' ? (
                      <td>{r.item.price ? money(state, r.item.price, r.item.priceCurrency) : '—'}</td>
                    ) : (
                      <td>
                        {r.sale && money(state, r.salePrice, r.sale.currency)}
                        {r.sale && <div className="muted">{dateText(r.sale.date)}</div>}
                      </td>
                    )}
                    {tab === 'sold' && showProfit && <td>{r.sale && r.sale.currency === cur ? money(state, r.salePrice - r.cost, cur) : '—'}</td>}
                    {tab === 'in' && (
                      <td className="row-actions">
                        <button onClick={() => setLabels([labelOf(r)])} title="طباعة ملصق عليه باركود الـ IMEI" data-used-label>
                          ملصق
                        </button>
                        {can('sales.create') && (
                          <button className="primary" onClick={() => setSelling(r)}>
                            بيع
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {buying && <BuyUsed onClose={() => setBuying(false)} />}
      {labels && <LabelSheet items={labels} onClose={() => setLabels(null)} />}
      {selling && <SellUsed row={selling} onClose={() => setSelling(null)} />}
    </div>
  );
}

function amountOf(state: ReturnType<typeof useCompany>['state'], text: string, currency: string): number {
  try {
    return text.trim() ? parseAmount(state, text, currency) : 0;
  } catch {
    return NaN;
  }
}

function BoxSelect({ value, onChange, currency }: { value: string; onChange: (v: string) => void; currency: string }) {
  const { state } = useCompany();
  const boxes = cashAccounts(state);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} data-box>
      {boxes.map((b) => (
        <option key={b.id} value={b.id}>
          {boxLabel(state, b, currency)}
        </option>
      ))}
    </select>
  );
}

function firstBox(state: ReturnType<typeof useCompany>['state'], currency: string): string {
  return (cashAccounts(state, currency)[0] ?? cashAccounts(state)[0])?.id ?? '1101';
}

function BuyUsed({ onClose }: { onClose: () => void }) {
  const { state, call, notify } = useCompany();
  const base = state.info!.baseCurrency;
  const [currency, setCurrency] = useState(base);
  const [model, setModel] = useState('');
  const [serial, setSerial] = useState('');
  const [condition, setCondition] = useState('');
  const [seller, setSeller] = useState('');
  const [phone, setPhone] = useState('');
  const [cost, setCost] = useState('');
  const [price, setPrice] = useState('');
  const [box, setBox] = useState(() => firstBox(state, base));
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const c = amountOf(state, cost, currency);
    const p = amountOf(state, price, currency);
    if (!model.trim()) return notify('اكتب موديل الجهاز', 'error');
    if (!(c > 0)) return notify('اكتب سعر الشراء', 'error');
    if (Number.isNaN(p)) return notify('سعر البيع غلط', 'error');
    setBusy(true);
    try {
      const res = await call('buyUsedDevice', { date, model: model.trim(), serial: serial.trim(), condition, seller, phone, cost: c, ...(p > 0 ? { price: p } : {}), currency, cashAccountId: box });
      if (!res) return;
      notify('انضاف الجهاز للأجهزة المستعملة');
      onClose();
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="شراء جهاز مستعمل" onClose={onClose} width={640}>
      <div className="form-grid">
        <Field label="الموديل" wide>
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="مثلاً: سامسونج A52 128GB" autoFocus data-used-model />
        </Field>
        <Field label="IMEI / S/N (اختياري)" wide>
          <div className="with-button">
            <input value={serial} onChange={(e) => setSerial(e.target.value)} dir="ltr" data-used-serial />
            <CameraScanButton onCode={(v) => setSerial(v.replace(/^\s*(IMEI|S\/N)\s*:?\s*/i, '').trim())} />
          </div>
        </Field>
        <Field label="الحالة">
          <input value={condition} onChange={(e) => setCondition(e.target.value)} placeholder="نظيف، شاشة مكسورة، بطارية 85%..." list="used-conditions" />
          <datalist id="used-conditions">
            <option value="نظيف" />
            <option value="ممتاز" />
            <option value="وسط" />
            <option value="فيه خدوش" />
            <option value="شاشة مكسورة" />
          </datalist>
        </Field>
        <Field label="التاريخ">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="اشتريناه من">
          <input value={seller} onChange={(e) => setSeller(e.target.value)} placeholder="اسم البايع" />
        </Field>
        <Field label="هاتف البايع">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" />
        </Field>
        <Field label="العملة">
          <CurrencySelect
            value={currency}
            onChange={(c) => {
              setCurrency(c);
              setBox(firstBox(state, c));
            }}
          />
        </Field>
        <Field label="دفعنا من صندوق">
          <BoxSelect value={box} onChange={setBox} currency={currency} />
        </Field>
        <Field label="سعر الشراء">
          <input value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal" data-used-cost />
        </Field>
        <Field label="سعر البيع (اختياري)">
          <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" data-used-price />
        </Field>
      </div>
      <div className="button-row">
        <button className="primary" disabled={busy} onClick={save} data-used-save>
          حفظ
        </button>
        <button onClick={onClose}>إلغاء</button>
      </div>
    </Modal>
  );
}

function SellUsed({ row, onClose }: { row: Row; onClose: () => void }) {
  const { state, call, notify, navigate } = useCompany();
  const item = row.item;
  const [currency, setCurrency] = useState(item.priceCurrency);
  const [price, setPrice] = useState(() => (item.price ? toInput(state, item.price, item.priceCurrency) : ''));
  const [partyId, setPartyId] = useState<string | null>(null);
  const [paid, setPaid] = useState('');
  const [box, setBox] = useState(() => firstBox(state, item.priceCurrency));
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const customers = useMemo(() => partyOptions(state, 'customer'), [state]);
  const save = async (print: boolean) => {
    const p = amountOf(state, price, currency);
    if (!(p > 0)) return notify('اكتب سعر البيع', 'error');
    const pd = partyId ? amountOf(state, paid, currency) : p;
    if (Number.isNaN(pd) || pd < 0) return notify('المقبوض غلط', 'error');
    setBusy(true);
    try {
      const res = await call<Invoice>('postInvoice', {
        kind: 'sale',
        date,
        partyId,
        currency,
        cashAccountId: box,
        lines: [{ itemId: item.id, qty: 1, price: p, ...(row.serial ? { serials: [row.serial] } : {}) }],
        paid: Math.min(pd, p),
        notes: `جهاز مستعمل ${item.code}`,
      });
      if (!res) return;
      notify(`انباع الجهاز — فاتورة رقم ${res.value.number}`);
      onClose();
      if (print) navigate('invoice', res.value.id);
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={`بيع ${item.name}`} onClose={onClose} width={560}>
      <div className="form-grid">
        <Field label="الزبون (اختياري)" wide>
          <Picker options={customers} value={partyId} onChange={setPartyId} placeholder="زبون نقدي" />
        </Field>
        <Field label="العملة">
          <CurrencySelect
            value={currency}
            onChange={(c) => {
              setCurrency(c);
              setBox(firstBox(state, c));
            }}
          />
        </Field>
        <Field label="سعر البيع">
          <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" autoFocus data-used-sell-price />
        </Field>
        {partyId && (
          <Field label="المقبوض (الباقي دين)">
            <input value={paid} onChange={(e) => setPaid(e.target.value)} inputMode="decimal" />
          </Field>
        )}
        <Field label="القبض على صندوق">
          <BoxSelect value={box} onChange={setBox} currency={currency} />
        </Field>
        <Field label="التاريخ">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <div className="button-row">
        <button className="primary" disabled={busy} onClick={() => save(false)} data-used-sell>
          بيع
        </button>
        <button disabled={busy} onClick={() => save(true)}>
          بيع وطباعة
        </button>
        <button onClick={onClose}>إلغاء</button>
      </div>
    </Modal>
  );
}
