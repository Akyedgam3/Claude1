import { useEffect, useMemo, useState } from 'react';
import { reorderPlan, reorderText, ABROAD_COUNTRIES, serialTokens, ADJUSTMENT_NAMES, TRANSIT_WAREHOUSE, expiringBatches, itemPlace, pendingShipments, resolveScan, warehouseLabel, withPlace, type Item } from '../../../core';
import { dateText, major, money, parseAmount, parsePrice, qtyText, toInput, today, uid, useCompany } from '../api';
import { ExportButtons, PrintButtons, DocHeader } from '../components/print';
import { askConfirm, ConfirmButton, CurrencySelect, Empty, Field, ItemName, itemMatches, itemOptions, Modal, PageHeader, partyOptions, Picker, ScanInput, SearchBox, Tabs } from '../components/ui';
import { Icon } from '../components/icons';
import { PlaceInput } from '../components/PlaceInput';
import { setInvoicePrefill } from '../drafts';
import { sendWhatsApp } from '../components/whatsapp';

type Tab = 'add' | 'opening' | 'count' | 'damage' | 'transfer' | 'expiry' | 'reorder' | 'history';

export function StockOps({ tab: initial }: { tab?: string }) {
  const { can, feature, state } = useCompany();
  // «count:<المستودع>» بيفتح جرد مستودع معيّن
  const [first, wh] = (initial ?? '').split(':');
  const fallback: Tab = can('stock.adjust') ? 'add' : 'transfer';
  const [tab, setTab] = useState<Tab>(first === 'reorder' && !can('purchases.create') ? fallback : (first as Tab) || fallback);
  return (
    <div className="page">
      <PageHeader title="الجرد وعمليات المخزون" />
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'add', label: 'إضافة بضاعة', hidden: !can('stock.adjust') },
          { key: 'count', label: 'الجرد', hidden: !can('stock.adjust') },
          { key: 'damage', label: 'تالف / استهلاك', hidden: !can('stock.adjust') },
          { key: 'transfer', label: 'تحويل بين المستودعات', hidden: !can('stock.transfer') },
          { key: 'expiry', label: 'الصلاحية', hidden: !feature('batches') && !Object.values(state.items).some((i) => i.trackExpiry) },
          { key: 'reorder', label: 'طلبية النواقص', hidden: !can('purchases.create') },
          { key: 'opening', label: 'الأرصدة الافتتاحية', hidden: !can('stock.adjust') },
          { key: 'history', label: 'السجل' },
        ]}
      />
      {tab === 'add' && <AddStock />}
      {tab === 'opening' && <Opening />}
      {tab === 'count' && <Count key={wh ?? ''} initialWarehouse={wh && state.warehouses[wh] ? wh : undefined} />}
      {tab === 'damage' && <Damage />}
      {tab === 'transfer' && <Transfer />}
      {tab === 'expiry' && <Expiry />}
      {tab === 'reorder' && <Reorder />}
      {tab === 'history' && <History />}
    </div>
  );
}

function WarehouseSelect({ value, onChange, label = 'المستودع' }: { value: string; onChange: (v: string) => void; label?: string }) {
  const { state } = useCompany();
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.values(state.warehouses).map((w) => (
          <option key={w.id} value={w.id}>
            {warehouseLabel(w)}
          </option>
        ))}
      </select>
    </Field>
  );
}

const firstWarehouse = (state: ReturnType<typeof useCompany>['state']) => Object.keys(state.warehouses)[0] ?? 'main';

interface StockRow {
  key: string;
  itemId: string;
  qty: string;
  cost: string;
  batch: string;
  expiry: string;
  serials: string;
  place?: string;
}

function ItemRows({ rows, setRows, withCost, withBatch, placeIn }: { rows: StockRow[]; setRows: (r: StockRow[]) => void; withCost?: boolean; withBatch?: 'in' | 'out'; placeIn?: string }) {
  const { state } = useCompany();
  const opts = useMemo(() => itemOptions(state, (i) => i.kind === 'stock'), [state]);
  const set = (key: string, patch: Partial<StockRow>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  return (
    <>
      <table className="table lines">
        <thead>
          <tr>
            <th style={{ width: '35%' }}>المادة</th>
            <th>الكمية</th>
            {withCost && <th>تكلفة الوحدة ({state.currencies[state.info!.baseCurrency]?.symbol})</th>}
            <th>الدفعة / الأرقام</th>
            {placeIn && <th>المكان</th>}
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const item = state.items[r.itemId]!;
            return (
              <tr key={r.key}>
                <td>
                  <div className="line-item">
                    <ItemName item={item} strong />
                    <small>
                      {item.code} · الرصيد: {qtyText(state.stock[item.id]?.totalQty ?? 0)} {item.unit}
                    </small>
                  </div>
                </td>
                <td>
                  <input className="num-input" value={r.qty} onChange={(e) => set(r.key, { qty: e.target.value })} inputMode="decimal" />
                </td>
                {withCost && (
                  <td>
                    <input className="num-input" value={r.cost} onChange={(e) => set(r.key, { cost: e.target.value })} inputMode="decimal" />
                  </td>
                )}
                <td>
                  {item.trackExpiry && (
                    <span className="line-extra">
                      <input placeholder="الدفعة" value={r.batch} onChange={(e) => set(r.key, { batch: e.target.value })} />
                      {withBatch === 'in' && <input type="date" value={r.expiry} onChange={(e) => set(r.key, { expiry: e.target.value })} />}
                    </span>
                  )}
                  {item.trackSerial && <textarea className="mono" rows={1} placeholder="الأرقام التسلسلية" value={r.serials} onChange={(e) => set(r.key, { serials: e.target.value })} />}
                </td>
                {placeIn && (
                  <td>
                    <PlaceInput warehouseId={placeIn} selfId={item.id} value={r.place ?? itemPlace(item, placeIn)} onChange={(v) => set(r.key, { place: v })} />
                  </td>
                )}
                <td>
                  <button className="icon" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
                    <Icon name="close" size={16} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Picker
        options={opts}
        value={null}
        placeholder="+ أضف مادة"
        filter={(o, q) => itemMatches((o as (typeof opts)[number]).item, q)}
        onChange={(id) => {
          if (!id) return;
          const lc = state.stock[id]?.lastCost ?? 0;
          setRows([...rows, { key: uid(), itemId: id, qty: '1', cost: lc ? toInput(state, lc, state.info!.baseCurrency) : '', batch: '', expiry: '', serials: '' }]);
        }}
      />
    </>
  );
}

/** تعبئة الجدول بكل المواد (أو تصنيف) دفعة وحدة: بتكتب الكميات بس، والسطور الفاضية بتنتجاهل عند الحفظ. */
function BulkAdd({ rows, setRows }: { rows: StockRow[]; setRows: (r: StockRow[]) => void }) {
  const { state } = useCompany();
  const [category, setCategory] = useState('');
  const categories = useMemo(() => [...new Set(Object.values(state.items).map((i) => i.category).filter(Boolean) as string[])].sort(), [state.items]);
  const add = () => {
    const have = new Set(rows.map((r) => r.itemId));
    const items = Object.values(state.items)
      .filter((i) => i.kind === 'stock' && !i.archived && !i.trackSerial && !have.has(i.id) && (!category || i.category === category))
      .sort((a, b) => a.code.localeCompare(b.code, 'ar', { numeric: true }));
    setRows([
      ...rows,
      ...items.map((i) => {
        const lc = state.stock[i.id]?.lastCost ?? 0;
        return { key: uid(), itemId: i.id, qty: '', cost: lc ? toInput(state, lc, state.info!.baseCurrency) : '', batch: '', expiry: '', serials: '' };
      }),
    ]);
  };
  return (
    <div className="toolbar">
      <select value={category} onChange={(e) => setCategory(e.target.value)}>
        <option value="">كل المواد</option>
        {categories.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <button type="button" onClick={add}>
        + أضف {category ? `مواد «${category}»` : 'كل المواد'} للجدول
      </button>
      {rows.length > 0 && (
        <button type="button" onClick={() => setRows(rows.filter((r) => Number(r.qty) > 0))}>
          شيل السطور الفاضية
        </button>
      )}
      <span className="muted">اكتب الكمية والتكلفة بس، والمواد اللي ما إلها كمية ما بتنحفظ. (المواد بأرقام تسلسلية بتنضاف لحالها.)</span>
    </div>
  );
}

const serialList = serialTokens;

function Opening() {
  const { state, call, notify, can } = useCompany();
  const base = state.info!.baseCurrency;
  const [date, setDate] = useState(today());
  const [warehouseId, setWarehouseId] = useState(firstWarehouse(state));
  const [rows, setRows] = useState<StockRow[]>([]);
  const [parties, setParties] = useState<{ key: string; partyId: string | null; amount: string; currency: string }[]>([]);
  const [cash, setCash] = useState<{ key: string; accountId: string; amount: string }[]>([
    { key: 'c1', accountId: '1101', amount: '' },
    ...(state.accounts['1108'] ? [{ key: 'c2', accountId: '1108', amount: '' }] : []),
  ]);

  const save = async () => {
    try {
      const draft = {
        date,
        warehouseId,
        accounts: cash
          .filter((c) => c.amount.trim())
          .map((c) => {
            const cur = state.accounts[c.accountId]?.currency ?? base;
            const v = parseAmount(state, c.amount, cur);
            return { accountId: c.accountId, ...(v >= 0 ? { debit: v } : { credit: -v }), currency: cur };
          }),
        parties: parties.filter((p) => p.partyId && p.amount.trim()).map((p) => ({ partyId: p.partyId!, amount: parseAmount(state, p.amount, p.currency), currency: p.currency })),
        stock: rows.filter((r) => Number(r.qty) > 0).map((r) => ({
          itemId: r.itemId,
          qty: Number(r.qty),
          unitCost: parsePrice(state, r.cost || '0', base),
          ...(r.batch ? { batch: r.batch } : {}),
          ...(r.expiry ? { expiry: r.expiry } : {}),
          ...(r.serials ? { serials: serialList(r.serials) } : {}),
        })),
      };
      if (!draft.accounts.length && !draft.parties.length && !draft.stock.length) return notify('لا يوجد ما يُحفظ', 'error');
      if (await call('postOpeningBalances', draft)) {
        notify('تم تسجيل الأرصدة الافتتاحية');
        if (can('items.manage')) {
          for (const r of rows) {
            const it = state.items[r.itemId];
            if (it && r.place !== undefined && r.place.trim() !== itemPlace(it, warehouseId)) await call('saveItem', withPlace(it, warehouseId, r.place));
          }
        }
        setRows([]);
        setParties([]);
        setCash(cash.map((c) => ({ ...c, amount: '' })));
      }
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };

  return (
    <section className="card">
      <p className="muted">عند بدء استخدام البرنامج: سجّل النقد الموجود، وديون العملاء والموردين، والبضاعة الموجودة بتكلفتها. الفرق يذهب إلى حساب "الأرصدة الافتتاحية".</p>
      <div className="form-grid four">
        <Field label="تاريخ البداية">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <WarehouseSelect value={warehouseId} onChange={setWarehouseId} />
      </div>
      <h4>النقد في الصناديق</h4>
      <div className="form-grid four">
        {cash.map((c) => (
          <Field key={c.key} label={state.accounts[c.accountId]?.name ?? c.accountId}>
            <input value={c.amount} onChange={(e) => setCash(cash.map((x) => (x.key === c.key ? { ...x, amount: e.target.value } : x)))} inputMode="decimal" />
          </Field>
        ))}
      </div>
      <h4>ديون العملاء والموردين (موجب = عليه لنا، سالب = له علينا)</h4>
      <table className="table lines">
        <tbody>
          {parties.map((p) => (
            <tr key={p.key}>
              <td style={{ width: '40%' }}>
                <Picker options={partyOptions(state)} value={p.partyId} onChange={(id) => setParties(parties.map((x) => (x.key === p.key ? { ...x, partyId: id } : x)))} />
              </td>
              <td>
                <input className="num-input" value={p.amount} onChange={(e) => setParties(parties.map((x) => (x.key === p.key ? { ...x, amount: e.target.value } : x)))} inputMode="decimal" />
              </td>
              <td>
                <CurrencySelect value={p.currency} onChange={(c) => setParties(parties.map((x) => (x.key === p.key ? { ...x, currency: c } : x)))} />
              </td>
              <td>
                <button className="icon" onClick={() => setParties(parties.filter((x) => x.key !== p.key))}>
                  <Icon name="close" size={16} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button onClick={() => setParties([...parties, { key: uid(), partyId: null, amount: '', currency: base }])}>+ دين</button>
      <h4>بضاعة أول المدة</h4>
      <BulkAdd rows={rows} setRows={setRows} />
      <ItemRows rows={rows} setRows={setRows} withCost withBatch="in" placeIn={can('items.manage') ? warehouseId : undefined} />
      <div className="form-actions">
        <button className="primary" onClick={save}>
          حفظ الأرصدة الافتتاحية
        </button>
      </div>
    </section>
  );
}

function Count({ initialWarehouse }: { initialWarehouse?: string }) {
  const { state, call, notify, can } = useCompany();
  const [date, setDate] = useState(today());
  const [warehouseId, setWarehouseId] = useState(initialWarehouse ?? firstWarehouse(state));
  const [query, setQuery] = useState('');
  // الجرد بينحفظ تلقائياً (مسودة) على هالجهاز لكل مستودع: بتسكّر وبترجع بتكمّل من وين وقفت
  const draftKey = (w: string) => `wazn.count.${state.info?.name ?? ''}:${w}`;
  const loadDraft = (w: string): { counted: Record<string, string>; found: Record<string, string[]> } => {
    try {
      const d = JSON.parse(localStorage.getItem(draftKey(w)) ?? 'null') as { counted?: Record<string, string>; found?: Record<string, string[]> } | null;
      return { counted: d?.counted ?? {}, found: d?.found ?? {} };
    } catch {
      return { counted: {}, found: {} };
    }
  };
  const [counted, setCounted] = useState<Record<string, string>>(() => loadDraft(initialWarehouse ?? firstWarehouse(state)).counted);
  // الأجهزة بالأرقام التسلسلية: الأرقام اللي انلقت عالرف لكل مادة
  const [found, setFound] = useState<Record<string, string[]>>(() => loadDraft(initialWarehouse ?? firstWarehouse(state)).found);
  const [restored] = useState(() => Object.keys(loadDraft(initialWarehouse ?? firstWarehouse(state)).counted).length);
  useEffect(() => {
    try {
      if (Object.values(counted).some((v) => v.trim())) localStorage.setItem(draftKey(warehouseId), JSON.stringify({ counted, found }));
      else localStorage.removeItem(draftKey(warehouseId));
    } catch {
      /* التخزين مسكّر: الجرد بيضل للجلسة بس */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counted, found, warehouseId]);
  const [category, setCategory] = useState('');
  const [view, setView] = useState<'all' | 'todo' | 'done' | 'diff'>('all');
  const [perScan, setPerScan] = useState('1');
  const [last, setLast] = useState<{ id: string; added: number } | null>(null);
  const categories = useMemo(() => [...new Set(Object.values(state.items).filter((i) => i.kind === 'stock' && !i.archived).map((i) => i.category).filter(Boolean) as string[])].sort(), [state.items]);
  const [serialOf, setSerialOf] = useState<Item | null>(null);
  const [scan, setScan] = useState('');
  const warehouses = Object.values(state.warehouses);
  const many = warehouses.length > 1;
  const bookSerials = (id: string) => Object.entries(state.stock[id]?.serials ?? {}).filter(([, w]) => w === warehouseId).map(([x]) => x);
  const setFoundFor = (id: string, list: string[]) => {
    setFound((f) => ({ ...f, [id]: list }));
    setCounted((c) => ({ ...c, [id]: String(list.length) }));
  };
  /** مسح سيريال من أي جهاز: بيتعلّم موجود عند مادته */
  const scanSerial = (raw: string) => {
    const x = raw.trim();
    if (!x) return;
    const id = Object.keys(state.stock).find((k) => state.stock[k]?.serials?.[x]);
    if (!id || !state.items[id]) return notify(`الرقم ${x} مش موجود بالمخزون. افتح «جرد بالسيريال» عند المادة لتضيفه`, 'error');
    if (state.stock[id]!.serials![x] !== warehouseId) return notify(`الرقم ${x} مسجّل بمستودع «${state.warehouses[state.stock[id]!.serials![x]!]?.name ?? ''}»`, 'error');
    const cur = found[id] ?? [];
    if (!cur.includes(x)) setFoundFor(id, [...cur, x]);
    notify(`✓ ${state.items[id]!.name} — ${x}`);
    setScan('');
  };
  // بأكتر من مستودع: افتراضياً المواد اللي إلها رصيد أو مكان بهالمستودع بس
  const [onlyHere, setOnlyHere] = useState(true);
  const items = useMemo(
    () =>
      Object.values(state.items)
        .filter((i) => i.kind === 'stock' && !i.archived && itemMatches(i, query))
        .filter((i) => !many || !onlyHere || (state.stock[i.id]?.qty[warehouseId] ?? 0) !== 0 || !!itemPlace(i, warehouseId) || counted[i.id] !== undefined)
        .filter((i) => !category || i.category === category)
        .filter((i) => {
          const v = (counted[i.id] ?? '').trim();
          if (view === 'todo') return v === '';
          if (view === 'done') return v !== '';
          if (view === 'diff') return v !== '' && Number(v) !== (state.stock[i.id]?.qty[warehouseId] ?? 0);
          return true;
        })
        .sort((a, b) => a.code.localeCompare(b.code, 'ar', { numeric: true })),
    [state.items, state.stock, query, many, onlyHere, warehouseId, counted, category, view],
  );
  const pickWarehouse = async (w: string) => {
    if (w === warehouseId) return;
    // الجرد يخص مستودعاً واحداً؛ جرد هالمستودع بيضل محفوظ كمسودة وبترجعله
    const d = loadDraft(w);
    setWarehouseId(w);
    setCounted(d.counted);
    setFound(d.found);
    setLast(null);
  };
  const changed = Object.entries(counted).filter(([, v]) => v.trim() !== '');
  const showCost = can('costs.view');
  const unitCost = (id: string) => {
    const lvl = state.stock[id];
    return lvl && lvl.totalQty > 0 ? lvl.value / lvl.totalQty : (lvl?.lastCost ?? 0);
  };
  const bookOf = (id: string) => state.stock[id]?.qty[warehouseId] ?? 0;
  const sum = changed.reduce(
    (t, [id, v]) => {
      const d = Number(v) - bookOf(id);
      if (d < 0) t.short += -d * unitCost(id);
      if (d > 0) t.over += d * unitCost(id);
      if (d !== 0) t.diffs++;
      return t;
    },
    { short: 0, over: 0, diffs: 0 },
  );
  const totalItems = Object.values(state.items).filter((i) => i.kind === 'stock' && !i.archived && (!category || i.category === category)).length;
  /** جرد بالمسح: كل مسحة باركود بتزيد الكمية المعدودة (الكرتونة بعدد قطعها، وباركود الميزان بوزنه). */
  const onScan = (code: string) => {
    const r = resolveScan(state, code);
    if (!r) return notify(`الباركود ${code} مش لمادة معروفة`, 'error');
    if (r.serial || r.item.trackSerial) return scanSerial(r.serial ?? code);
    if (r.item.kind !== 'stock') return notify(`${r.item.name} مش مادة مخزنية`, 'error');
    const factor = r.unit ? (r.item.units?.find((u) => u.name === r.unit)?.factor ?? 1) : 1;
    const per = Number(perScan.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))) || 1;
    const add = r.qty ?? per * factor;
    setCounted((cn) => ({ ...cn, [r.item.id]: String(Math.round((Number(cn[r.item.id] || 0) + add) * 1000) / 1000) }));
    setLast({ id: r.item.id, added: add });
  };
  /** كل المواد المعروضة اللي لسا ما انجردت = متل الدفتري (للي ما بدو يعدّ كل شي). */
  const matchRest = async () => {
    const todo = items.filter((i) => !i.trackSerial && (counted[i.id] ?? '').trim() === '');
    if (!todo.length) return;
    if (!(await askConfirm(`${todo.length} مادة لسا ما انجردت بالقائمة المعروضة. تعتبرها كلها مطابقة للدفتري (بدون فرق)؟`))) return;
    setCounted((cn) => ({ ...cn, ...Object.fromEntries(todo.map((i) => [i.id, String(bookOf(i.id))])) }));
  };

  return (
    <section className="card">
      {many && (
        <div className="preset-row" style={{ marginBottom: 12 }}>
          {warehouses.map((w) => (
            <button key={w.id} type="button" className={w.id === warehouseId ? 'primary' : ''} onClick={() => void pickWarehouse(w.id)}>
              <Icon name="check" size={16} /> جرد {w.name}
            </button>
          ))}
        </div>
      )}
      <p className="muted">
        {many ? <b>عم تجرد: {state.warehouses[warehouseId]?.name}. </b> : null}
        اكتب الكمية الفعلية الموجودة على الرف فقط للمواد التي جردتها، أو امسح الباركود وكل مسحة بتنعد. الفرق يُسجّل تلقائياً بالتكلفة الوسطية في حساب "فروقات الجرد". الجرد بينحفظ لحالو، فإذا سكّرت بتكمّل بعدين.
      </p>
      {restored > 0 && changed.length > 0 && (
        <p className="count-restored no-print">
          <Icon name="check" size={16} /> رجّعنالك الجرد اللي ما خلّص ({changed.length} مادة).{' '}
          <button
            type="button"
            className="link"
            onClick={async () => {
              if (await askConfirm('تمسح كل الكميات المكتوبة وتبدأ الجرد من جديد؟')) {
                setCounted({});
                setFound({});
                setLast(null);
              }
            }}
          >
            ابدأ من جديد
          </button>
        </p>
      )}
      <div className="count-scan no-print">
        <div className="count-scan-input">
          <b>جرد بالمسح:</b>
          <ScanInput onScan={onScan} placeholder="امسح باركود المادة… كل مسحة بتنعد" />
          <label>
            كل مسحة ={' '}
            <input className="num-input" value={perScan} onChange={(e) => setPerScan(e.target.value)} inputMode="decimal" style={{ width: 60 }} />
          </label>
        </div>
        {last && state.items[last.id] && (
          <div className="count-last">
            <ItemName item={state.items[last.id]!} strong /> <span className="good">+{qtyText(last.added)}</span> · المعدود: <b>{qtyText(Number(counted[last.id] || 0))}</b> {state.items[last.id]!.unit} · الدفتري: {qtyText(bookOf(last.id))}
            <button type="button" className="ghost small" onClick={() => setCounted((cn) => ({ ...cn, [last.id]: String(Math.max(0, Number(cn[last.id] || 0) - last.added)) }))}>
              تراجع
            </button>
          </div>
        )}
      </div>
      <div className="toolbar">
        <Field label="التاريخ">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {many && (
          <label className="check">
            <input type="checkbox" checked={onlyHere} onChange={(e) => setOnlyHere(e.target.checked)} /> بس مواد هالمستودع
          </label>
        )}
        <SearchBox value={query} onChange={setQuery} placeholder="ابحث عن مادة..." />
        {categories.length > 0 && (
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="التصنيف">
            <option value="">كل التصنيفات</option>
            {categories.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        )}
        <select value={view} onChange={(e) => setView(e.target.value as typeof view)} aria-label="عرض">
          <option value="all">كل المواد</option>
          <option value="todo">لسا ما انجردت</option>
          <option value="done">انجردت</option>
          <option value="diff">فيها فرق بس</option>
        </select>
        {items.some((x) => x.trackSerial) && (
          <input
            className="mono no-print"
            dir="ltr"
            placeholder="امسح سيريال / IMEI ↵"
            value={scan}
            onChange={(e) => setScan(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                scanSerial(scan);
              }
            }}
          />
        )}
        <PrintButtons kind="report" name="ورقة جرد" papers={['a4', 'a6']} />
      </div>
      {many && onlyHere && !query && items.length === 0 && <p className="muted">ما في مواد إلها رصيد أو مكان بهالمستودع. شيل علامة «بس مواد هالمستودع» لتشوف كل المواد.</p>}
      <div className="count-summary no-print">
        <span>
          انجرد: <b>{changed.length}</b> من {totalItems}
        </span>
        <span>
          فيها فرق: <b className={sum.diffs ? 'bad' : ''}>{sum.diffs}</b>
        </span>
        {showCost && (
          <>
            <span>
              نقص: <b className="bad">{money(state, Math.round(sum.short))}</b>
            </span>
            <span>
              زيادة: <b className="good">{money(state, Math.round(sum.over))}</b>
            </span>
          </>
        )}
        <button type="button" className="ghost small" onClick={() => void matchRest()}>
          الباقي مطابق
        </button>
      </div>
      <div className="print-area">
        <div className="print-only">
          <DocHeader title="ورقة جرد">
            <div>{state.warehouses[warehouseId]?.name}</div>
            <div className="ltr">{dateText(date)}</div>
          </DocHeader>
        </div>
        <table className="table compact">
          <thead>
            <tr>
              <th>الرمز</th>
              <th>المادة</th>
              <th>المكان</th>
              <th className="num">الدفتري</th>
              <th className="num">الفعلي</th>
              <th className="num">الفرق</th>
              {showCost && <th className="num no-print">قيمة الفرق</th>}
            </tr>
          </thead>
          <tbody>
            {items.map((i: Item) => {
              const book = state.stock[i.id]?.qty[warehouseId] ?? 0;
              const v = counted[i.id] ?? '';
              const diff = v.trim() === '' ? null : Number(v) - book;
              const lvl = state.stock[i.id];
              const unit = lvl && lvl.totalQty > 0 ? lvl.value / lvl.totalQty : (lvl?.lastCost ?? 0);
              return (
                <tr key={i.id}>
                  <td className="mono">{i.code}</td>
                  <td>
                    <ItemName item={i} />
                  </td>
                  <td>{itemPlace(i, warehouseId)}</td>
                  <td className="num">{qtyText(book)}</td>
                  <td className="num">
                    {i.trackSerial ? (
                      <button type="button" className="small no-print" onClick={() => setSerialOf(i)}>
                        {found[i.id] ? `${found[i.id]!.length} موجود` : 'جرد بالسيريال'}
                      </button>
                    ) : (
                      <span className="count-cell no-print">
                        <input className="num-input" value={v} onChange={(e) => setCounted({ ...counted, [i.id]: e.target.value })} inputMode="decimal" />
                        {v.trim() === '' && (
                          <button type="button" className="ghost small" title="الموجود متل الدفتري" onClick={() => setCounted({ ...counted, [i.id]: String(book) })}>
                            ✓ مطابق
                          </button>
                        )}
                      </span>
                    )}
                    <span className="print-only">______</span>
                  </td>
                  <td className={`num ${diff ? (diff < 0 ? 'bad' : 'good') : ''}`}>{diff === null ? '' : qtyText(diff)}</td>
                  {showCost && <td className="num no-print">{diff ? money(state, Math.round(diff * unit)) : ''}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="form-actions">
        <button
          className="primary"
          disabled={!changed.length}
          onClick={async () => {
            const res = await call('countStock', { date, warehouseId, lines: changed.map(([itemId, v]) => ({ itemId, counted: Number(v), ...(found[itemId] ? { serials: found[itemId] } : {}) })) });
            if (res) {
              notify('تم تسجيل الجرد');
              setCounted({});
              setFound({});
              setLast(null);
            }
          }}
        >
          اعتماد الجرد ({changed.length})
        </button>
      </div>
      {serialOf && (
        <SerialCount
          item={serialOf}
          book={bookSerials(serialOf.id)}
          value={found[serialOf.id] ?? []}
          onChange={(list) => setFoundFor(serialOf.id, list)}
          onClose={() => setSerialOf(null)}
        />
      )}
    </section>
  );
}

/** إضافة بضاعة للمخزون بدون فاتورة شراء (لمحل بيستعمل البرنامج نقطة بيع بس). التكلفة اختيارية: إذا فاضية بتنحسب من آخر تكلفة. */
function AddStock() {
  const { state, call, notify } = useCompany();
  const base = state.info!.baseCurrency;
  const [date, setDate] = useState(today());
  const [warehouseId, setWarehouseId] = useState(firstWarehouse(state));
  const [memo, setMemo] = useState('');
  const [rows, setRows] = useState<StockRow[]>([]);
  const valid = rows.filter((r) => Number(r.qty) > 0);
  return (
    <section className="card">
      <p className="muted">زيد كميات المواد عالمخزون بدون فاتورة شراء ولا مورّد. التكلفة اختيارية (منها بينحسب الربح)، وإذا تركتها فاضية بتنحسب من آخر تكلفة للمادة.</p>
      <div className="form-grid four">
        <Field label="التاريخ">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <WarehouseSelect value={warehouseId} onChange={setWarehouseId} />
        <Field label="ملاحظة" wide>
          <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="مثلاً: بضاعة جديدة" />
        </Field>
      </div>
      <ItemRows rows={rows} setRows={setRows} withCost withBatch="in" />
      <div className="form-actions">
        <button
          className="primary"
          disabled={!valid.length}
          onClick={async () => {
            const res = await call('adjustStock', {
              kind: 'opening',
              date,
              warehouseId,
              memo: memo.trim() || 'إضافة بضاعة',
              lines: valid.map((r) => ({
                itemId: r.itemId,
                qty: Number(r.qty),
                unitCost: r.cost.trim() ? parsePrice(state, r.cost, base) : (state.stock[r.itemId]?.lastCost ?? 0),
                ...(r.batch ? { batch: r.batch } : {}),
                ...(r.expiry ? { expiry: r.expiry } : {}),
                ...(r.serials ? { serials: serialList(r.serials) } : {}),
              })),
            });
            if (res) {
              notify(`تمت إضافة ${valid.length} مادة للمخزون`);
              setRows([]);
              setMemo('');
            }
          }}
        >
          إضافة للمخزون
        </button>
      </div>
    </section>
  );
}

function Damage() {
  const { state, call, notify } = useCompany();
  const [kind, setKind] = useState<'damage' | 'consumption'>('damage');
  const [date, setDate] = useState(today());
  const [warehouseId, setWarehouseId] = useState(firstWarehouse(state));
  const [memo, setMemo] = useState('');
  const [rows, setRows] = useState<StockRow[]>([]);
  return (
    <section className="card">
      <div className="form-grid four">
        <Field label="النوع">
          <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="damage">تالف / منتهي الصلاحية</option>
            <option value="consumption">استهلاك داخلي (للمحل نفسه)</option>
          </select>
        </Field>
        <Field label="التاريخ">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <WarehouseSelect value={warehouseId} onChange={setWarehouseId} />
        <Field label="السبب">
          <input value={memo} onChange={(e) => setMemo(e.target.value)} />
        </Field>
      </div>
      <ItemRows rows={rows} setRows={setRows} withBatch="out" />
      <div className="form-actions">
        <button
          className="primary"
          disabled={!rows.length}
          onClick={async () => {
            const res = await call('adjustStock', {
              kind,
              date,
              warehouseId,
              memo,
              lines: rows.map((r) => ({ itemId: r.itemId, qty: Number(r.qty), ...(r.batch ? { batch: r.batch } : {}), ...(r.serials ? { serials: serialList(r.serials) } : {}) })),
            });
            if (res) {
              notify('تم الحفظ');
              setRows([]);
              setMemo('');
            }
          }}
        >
          حفظ
        </button>
      </div>
    </section>
  );
}

function Transfer() {
  const { state, call, notify, can } = useCompany();
  const ids = Object.keys(state.warehouses);
  const [from, setFrom] = useState(ids[0] ?? 'main');
  const [to, setTo] = useState(ids[1] ?? ids[0] ?? 'main');
  const [date, setDate] = useState(today());
  const [rows, setRows] = useState<StockRow[]>([]);
  const [newName, setNewName] = useState('');
  const [abroad, setAbroad] = useState(false);
  const [country, setCountry] = useState('');
  const [onRoad, setOnRoad] = useState(true);
  const fromAbroad = !!state.warehouses[from]?.country && to !== TRANSIT_WAREHOUSE;
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  return (
    <section className="card">
      <h4>المستودعات / الفروع</h4>
      <div className="chips-row">
        <ul className="chips">
          {Object.values(state.warehouses).map((w) =>
            renaming?.id === w.id ? (
              <li key={w.id}>
                <form
                  className="inline-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (renaming.name.trim() && (await call('saveWarehouse', { ...w, name: renaming.name.trim() }))) {
                      notify('تم الحفظ');
                      setRenaming(null);
                    }
                  }}
                >
                  <input value={renaming.name} onChange={(e) => setRenaming({ id: w.id, name: e.target.value })} autoFocus aria-label="اسم المستودع" />
                  <button>حفظ</button>
                  <button type="button" onClick={() => setRenaming(null)}>
                    إلغاء
                  </button>
                </form>
              </li>
            ) : (
              <li key={w.id} data-wh={w.name}>
                {w.country ? '🌍 ' : ''}
                {warehouseLabel(w)}
                {can('stock.transfer') && (
                  <>
                    {' '}
                    <button className="link" title="تعديل الاسم" onClick={() => setRenaming({ id: w.id, name: w.name })}>
                      تعديل
                    </button>
                    {ids.length > 1 && ' '}
                    {ids.length > 1 && (
                      <button
                        className="link"
                        title="حذف المستودع"
                        onClick={async () => {
                          if (!(await askConfirm(`حذف المستودع «${w.name}»؟`))) return;
                          if (await call('deleteWarehouse', w.id)) notify('انحذف المستودع');
                        }}
                      >
                        حذف
                      </button>
                    )}
                  </>
                )}
              </li>
            ),
          )}
        </ul>
        {can('stock.transfer') && (
          <form
            className="inline-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (abroad && !country.trim()) return notify('اختار البلد', 'error');
              if (newName.trim() && (await call('saveWarehouse', { id: uid(), name: newName.trim(), ...(abroad ? { country: country.trim() } : {}) }))) {
                notify('تمت إضافة المستودع');
                setNewName('');
                setAbroad(false);
                setCountry('');
              }
            }}
          >
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={abroad ? 'اسم المستودع (مثلاً: مستودع إسطنبول)' : 'مستودع / فرع جديد'} />
            <label className="check">
              <input type="checkbox" checked={abroad} onChange={(e) => setAbroad(e.target.checked)} /> خارج القطر
            </label>
            {abroad && (
              <>
                <input list="abroad-countries" value={country} onChange={(e) => setCountry(e.target.value)} placeholder="البلد" aria-label="البلد" />
                <datalist id="abroad-countries">
                  {ABROAD_COUNTRIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </>
            )}
            <button>إضافة</button>
          </form>
        )}
      </div>
      {ids.length < 2 ? (
        <Empty>أضف مستودعاً ثانياً لتتمكن من التحويل</Empty>
      ) : (
        <>
          <div className="form-grid four">
            <WarehouseSelect label="من" value={from} onChange={setFrom} />
            <WarehouseSelect label="إلى" value={to} onChange={setTo} />
            <Field label="التاريخ">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </div>
          {fromAbroad && (
            <div className="ship-mode">
              <span>شحنة من {warehouseLabel(state.warehouses[from])}:</span>
              <label className="check">
                <input type="radio" name="ship-mode" checked={onRoad} onChange={() => setOnRoad(true)} /> لسا بالطريق (بتوصل بعدين)
              </label>
              <label className="check">
                <input type="radio" name="ship-mode" checked={!onRoad} onChange={() => setOnRoad(false)} /> وصلت
              </label>
            </div>
          )}
          <ItemRows rows={rows} setRows={setRows} withBatch="out" />
          <div className="form-actions">
            <button
              className="primary"
              disabled={!rows.length}
              onClick={async () => {
                const lines = rows.map((r) => ({ itemId: r.itemId, qty: Number(r.qty), ...(r.batch ? { batch: r.batch } : {}), ...(r.serials ? { serials: serialList(r.serials) } : {}) }));
                const res = fromAbroad ? await call('shipStock', { date, from, to, lines, arrived: !onRoad }) : await call('transferStock', { date, from, to, lines });
                if (res) {
                  notify(fromAbroad && onRoad ? 'انسجّلت الشحنة، وهي هلق «بضاعة بالطريق»' : 'تم التحويل');
                  setRows([]);
                }
              }}
            >
              {fromAbroad ? (onRoad ? 'تسجيل الشحنة' : 'تحويل') : 'تحويل'}
            </button>
          </div>
          <PendingShipments />
          <RecentTransfers />
        </>
      )}
    </section>
  );
}

/** شحنات طلعت من الخارج ولسا ما وصلت: «وصلت» بتنقلها للمستودع اللي رايحة عليه */
function PendingShipments() {
  const { state, call, notify, can } = useCompany();
  const [date, setDate] = useState(today());
  const list = pendingShipments(state);
  if (!list.length) return null;
  return (
    <div className="pending-shipments">
      <h4 style={{ marginTop: 18 }}>بضاعة بالطريق ({list.length})</h4>
      <p className="muted">لما توصل الشحنة اكبس «وصلت»: البضاعة بتنتقل للمستودع اللي رايحة عليه.</p>
      <Field label="تاريخ الوصول">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <table className="table compact">
        <tbody>
          {list.map((t) => (
            <tr key={t.id}>
              <td className="mono">#{t.number}</td>
              <td>{dateText(t.date)}</td>
              <td>
                {warehouseLabel(state.warehouses[t.from])} ← {warehouseLabel(state.warehouses[t.dest!])}
              </td>
              <td>{t.lines.map((l) => `${state.items[l.itemId]?.name ?? ''} × ${qtyText(l.qty)}`).join('، ')}</td>
              <td className="row-actions">
                {can('stock.transfer') && (
                  <button
                    className="small primary"
                    onClick={async () => {
                      if (await call('receiveShipment', t.id, date)) notify('وصلت الشحنة وانضافت للمستودع');
                    }}
                  >
                    وصلت
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** آخر التحويلات تحت شاشة التحويل: إذا غلطت، إلغاء التحويل بكبسة بيرجّع البضاعة لمكانها. */
function RecentTransfers() {
  const { state, call, notify, can } = useCompany();
  const wh = (id: string) => warehouseLabel(state.warehouses[id]);
  const list = [...state.transfers].sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number).slice(0, 8);
  if (!list.length) return null;
  return (
    <>
      <h4 style={{ marginTop: 18 }}>آخر التحويلات</h4>
      <p className="muted">غلطت بتحويل؟ اكبس «إلغاء» جنبه، والبضاعة بترجع للمستودع اللي طلعت منه.</p>
      <table className="table compact">
        <tbody>
          {list.map((t) => (
            <tr key={t.id} className={t.voided ? 'voided' : ''}>
              <td className="mono">#{t.number}</td>
              <td>{dateText(t.date)}</td>
              <td>
                {wh(t.from)} ← {wh(t.to)}
              </td>
              <td className="muted ellipsis">{t.lines.map((l) => `${state.items[l.itemId]?.name ?? ''} × ${qtyText(l.qty)}`).join('، ')}</td>
              <td>
                {t.voided ? (
                  <span className="tag bad">ملغى</span>
                ) : (
                  can('stock.transfer') && (
                    <ConfirmButton
                      className="small"
                      label="إلغاء"
                      confirmLabel="رجّعها؟"
                      onConfirm={async () => {
                        if (await call('voidTransfer', t.id, today())) notify(`انلغى التحويل رقم ${t.number} ورجعت البضاعة لـ ${wh(t.from)}`);
                      }}
                    />
                  )
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Expiry() {
  const { state } = useCompany();
  const [daysText, setDaysText] = useState('60');
  const days = Math.max(0, Number(daysText) || 0);
  const rows = expiringBatches(state, today(), days);
  return (
    <section className="card">
      <div className="toolbar">
        <Field label="خلال (يوم)">
          <input inputMode="numeric" value={daysText} onChange={(e) => setDaysText(e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^\d]/g, ''))} />
        </Field>
        <ExportButtons
          name="الصلاحية"
          sheets={() => [
            {
              name: 'قريبة الانتهاء',
              columns: [
                { header: 'المادة', key: 'name' },
                { header: 'الدفعة', key: 'batch' },
                { header: 'تاريخ الانتهاء', key: 'expiry' },
                { header: 'الكمية', key: 'qty', type: 'number' },
                { header: 'المستودع', key: 'wh' },
              ],
              rows: rows.map((r) => ({ name: r.item.name, batch: r.batch, expiry: dateText(r.expiry), qty: r.qty, wh: state.warehouses[r.warehouseId]?.name })),
            },
          ]}
        />
      </div>
      {rows.length === 0 ? (
        <Empty>لا توجد دفعات قريبة من الانتهاء</Empty>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>المادة</th>
              <th>الدفعة</th>
              <th>تاريخ الانتهاء</th>
              <th className="num">الكمية</th>
              <th>المستودع</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.item.id}-${r.warehouseId}-${r.batch}`} className={r.expired ? 'warn-row' : ''}>
                <td>{r.item.name}</td>
                <td className="mono">{r.batch}</td>
                <td className={r.expired ? 'bad' : ''}>
                  {dateText(r.expiry)} {r.expired && '(منتهية)'}
                </td>
                <td className="num">{qtyText(r.qty)}</td>
                <td>{state.warehouses[r.warehouseId]?.name}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

type HistLine = { itemId: string; qty: number; cost?: number; serials?: string[] };
type HistRow = { id: string; kind: 'adjust' | 'transfer' | 'production'; number: number; date: string; type: string; place: string; memo: string; lines: HistLine[]; value: number; by: string; voided?: { date: string; by: string }; isVoid?: boolean };

function History() {
  const { state, can, call, notify } = useCompany();
  const [editingAdj, setEditingAdj] = useState<string | null>(null);
  const showCost = can('costs.view');
  const [kind, setKind] = useState<'' | HistRow['kind']>('');
  const [open, setOpen] = useState<HistRow | null>(null);
  const wh = (id: string) => state.warehouses[id]?.name ?? '';
  const rows: HistRow[] = [
    ...state.adjustments.map((a) => {
      const v = state.adjustments.find((x) => x.voidOf === a.id);
      return { id: a.id, kind: 'adjust' as const, number: a.number, date: a.date, type: a.voidOf ? `إلغاء ${ADJUSTMENT_NAMES[a.kind]}` : ADJUSTMENT_NAMES[a.kind], place: wh(a.warehouseId), memo: a.memo, lines: a.lines, value: a.lines.reduce((s, l) => s + l.cost, 0), by: a.createdBy, ...(v ? { voided: { date: v.date, by: v.createdBy } } : {}), ...(a.voidOf ? { isVoid: true } : {}) };
    }),
    ...state.transfers.map((t) => ({ id: t.id, kind: 'transfer' as const, number: t.number, date: t.date, type: 'تحويل', place: `${wh(t.from)} ← ${wh(t.to)}`, memo: t.memo, lines: t.lines, value: 0, by: t.createdBy, ...(t.voided ? { voided: t.voided } : {}) })),
    ...state.productions.map((p) => ({ id: p.id, kind: 'production' as const, number: p.number, date: p.date, type: 'إنتاج', place: '', memo: p.memo, lines: p.outputs, value: p.outputs.reduce((s, o) => s + o.cost, 0), by: p.createdBy })),
  ]
    .filter((r) => !kind || r.kind === kind)
    .sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number);
  return (
    <section className="card">
      <div className="toolbar">
        <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="">كل العمليات</option>
          <option value="transfer">التحويلات بين المستودعات</option>
          <option value="adjust">الجرد والتالف والأرصدة</option>
          {state.productions.length > 0 && <option value="production">الإنتاج</option>}
        </select>
        <span className="muted">اكبس على أي عملية لتشوف المواد وتطبعها</span>
      </div>
      {!rows.length ? (
        <Empty>لا توجد عمليات</Empty>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>التاريخ</th>
              <th>العملية</th>
              <th>المستودع</th>
              <th>البيان</th>
              <th className="num">عدد المواد</th>
              {showCost && <th className="num">القيمة</th>}
              <th>المستخدم</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="clickable" onClick={() => setOpen(r)}>
                <td>{dateText(r.date)}</td>
                <td>
                  {r.type} <span className="muted">#{r.number}</span>
                  {r.voided && <span className="tag bad">ملغى</span>}
                </td>
                <td>{r.place}</td>
                <td>{r.memo}</td>
                <td className="num">{r.lines.length}</td>
                {showCost && <td className="num">{r.value ? money(state, r.value) : ''}</td>}
                <td className="muted">{state.users[r.by]?.displayName}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editingAdj && (
        <EditAdjustment
          id={editingAdj}
          onClose={(done) => {
            setEditingAdj(null);
            if (done) setOpen(null);
          }}
        />
      )}
      {open && (
        <Modal title={`${open.type} رقم ${open.number}`} onClose={() => setOpen(null)} width={760}>
          <div className="toolbar no-print">
            <PrintButtons kind="report" name={`${open.type} ${open.number}`} papers={['a4', 'a5', 'a6', '80mm']} />
            {open.kind === 'adjust' && !open.voided && !open.isVoid && can('stock.adjust') && ['opening', 'damage', 'consumption'].includes(state.adjustments.find((a) => a.id === open.id)?.kind ?? '') && (
              <button onClick={() => setEditingAdj(open.id)}>تعديل</button>
            )}
            {open.kind === 'adjust' && !open.voided && !open.isVoid && can('stock.adjust') && (
              <ConfirmButton
                label="إلغاء العملية (انعملت بالغلط)"
                confirmLabel="متأكد؟ ألغيها"
                onConfirm={async () => {
                  if (await call('voidAdjustment', open.id, today())) {
                    notify(`انلغت ${open.type} رقم ${open.number}: الكميات رجعت متل قبلها وأثرها عالربح انمحى`);
                    setOpen(null);
                  }
                }}
              />
            )}
            {open.kind === 'adjust' && !open.voided && !open.isVoid && can('stock.adjust') && can('items.manage') && state.adjustments.find((a) => a.id === open.id)?.kind === 'opening' && (
              <ConfirmButton
                className="danger"
                label="إلغاء الكميات وحذف المواد (استيراد غلط)"
                confirmLabel="متأكد؟ احذف"
                onConfirm={async () => {
                  const r = (await call<{ removed: number; kept: number }>('undoOpening', open.id, today()))?.value;
                  if (r) {
                    notify(`انلغت الكميات وانحذف ${r.removed} مادة${r.kept ? `، وضل ${r.kept} مادة لأن عليها شغل تاني (بس كميتها انلغت)` : ''}`);
                    setOpen(null);
                  }
                }}
              />
            )}
            {open.kind === 'transfer' && !open.voided && can('stock.transfer') && (
              <ConfirmButton
                label="إلغاء التحويل (رجّع البضاعة)"
                confirmLabel="متأكد؟ رجّعها"
                onConfirm={async () => {
                  if (await call('voidTransfer', open.id, today())) {
                    notify('انلغى التحويل ورجعت البضاعة للمستودع الأصلي');
                    setOpen(null);
                  }
                }}
              />
            )}
          </div>
          {open.voided && open.kind === 'adjust' && (
            <div className="banner bad no-print">
              هالعملية ملغاة بتاريخ {dateText(open.voided.date)}{state.users[open.voided.by] ? ` (${state.users[open.voided.by]!.displayName})` : ''}: الكميات رجعت متل قبلها وما بقى إلها أثر عالربح.
            </div>
          )}
          {open.kind === 'adjust' && !open.voided && !open.isVoid && can('stock.adjust') && (
            <p className="muted no-print">إذا في جرد بعد هالعملية لنفس المادة (متل تصفيرها قبل الحذف)، ألغِ الجرد اللي بعدها أول.</p>
          )}
          {open.voided && open.kind === 'transfer' && (
            <div className="banner bad no-print">
              هالتحويل ملغى بتاريخ {dateText(open.voided.date)}{state.users[open.voided.by] ? ` (${state.users[open.voided.by]!.displayName})` : ''}، والبضاعة رجعت للمستودع الأصلي.
            </div>
          )}
          <div className="print-area">
            <DocHeader title={`${open.type} رقم ${open.number}`}>
              <div className="ltr">{dateText(open.date)}</div>
              {open.place && <div>{open.place}</div>}
            </DocHeader>
            {open.memo && <p>{open.memo}</p>}
            <table className="table compact">
              <thead>
                <tr>
                  <th>الرمز</th>
                  <th>المادة</th>
                  <th className="num">الكمية</th>
                  {showCost && open.kind !== 'transfer' && <th className="num">القيمة</th>}
                </tr>
              </thead>
              <tbody>
                {open.lines.map((l, i) => {
                  const item = state.items[l.itemId];
                  return (
                    <tr key={i}>
                      <td className="mono">{item?.code}</td>
                      <td>
                        <ItemName item={item} />
                        {l.serials?.length ? <div className="muted mono">{l.serials.join(' · ')}</div> : null}
                      </td>
                      <td className="num">
                        {qtyText(l.qty)} {item?.unit}
                      </td>
                      {showCost && open.kind !== 'transfer' && <td className="num">{l.cost !== undefined ? money(state, l.cost) : ''}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="muted">
              عدد المواد: {open.lines.length} · بواسطة {state.users[open.by]?.displayName ?? ''}
            </p>
          </div>
        </Modal>
      )}
    </section>
  );
}

/** جرد مادة بالأرقام التسلسلية: علّم الموجود عالرف أو امسحه، والناقص بيطلع من المخزون عند الاعتماد. */
function SerialCount({ item, book, value, onChange, onClose }: { item: Item; book: string[]; value: string[]; onChange: (list: string[]) => void; onClose: () => void }) {
  const [entry, setEntry] = useState('');
  const set = new Set(value);
  const extra = value.filter((x) => !book.includes(x));
  const toggle = (x: string) => onChange(set.has(x) ? value.filter((y) => y !== x) : [...value, x]);
  const add = () => {
    const x = entry.trim();
    if (x && !set.has(x)) onChange([...value, x]);
    setEntry('');
  };
  return (
    <Modal title={`جرد بالسيريال: ${item.name}`} onClose={onClose} width={620}>
      <p className="muted">
        علّم الأجهزة الموجودة عالرف (أو امسح السيريال). اللي ما بيتعلّم بيعتبر ناقص وبيطلع من المخزون لما تعتمد الجرد. الدفتري {book.length}، الموجود {value.length}.
      </p>
      <div className="with-button">
        <input className="mono" dir="ltr" placeholder="امسح أو اكتب السيريال ↵" value={entry} autoFocus onChange={(e) => setEntry(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
        <button type="button" onClick={() => onChange([...new Set([...value, ...book])])}>
          كلهم موجودين
        </button>
        <button type="button" onClick={() => onChange([])}>
          مسح
        </button>
      </div>
      <div style={{ maxHeight: '50vh', overflow: 'auto', marginTop: 8 }}>
        {book.map((x) => (
          <label key={x} className={`check ${set.has(x) ? 'good' : 'bad'}`} style={{ display: 'flex' }}>
            <input type="checkbox" checked={set.has(x)} onChange={() => toggle(x)} /> <span className="mono">{x}</span>
            {!set.has(x) && <small className="muted"> — ناقص</small>}
          </label>
        ))}
        {extra.map((x) => (
          <label key={x} className="check good" style={{ display: 'flex' }}>
            <input type="checkbox" checked onChange={() => toggle(x)} /> <span className="mono">{x}</span>
            <small className="muted"> — زايد (مش بالمخزون، رح ينضاف)</small>
          </label>
        ))}
        {!book.length && !extra.length && <Empty>ما في أرقام مسجّلة لهالمادة بهالمستودع</Empty>}
      </div>
      <div className="form-actions">
        <button className="primary" onClick={onClose}>
          تم
        </button>
      </div>
    </Modal>
  );
}

/** تعديل عملية مخزون (رصيد افتتاحي، تالف، استهلاك): الكميات والتكلفة والتاريخ؛ الحفظ بيلغي القديمة بتاريخها وبيعمل جديدة. */
function EditAdjustment({ id, onClose }: { id: string; onClose: (done: boolean) => void }) {
  const { state, call, notify } = useCompany();
  const a = state.adjustments.find((x) => x.id === id)!;
  const base = state.info!.baseCurrency;
  const opening = a.kind === 'opening';
  const [date, setDate] = useState(a.date);
  const [rows, setRows] = useState(() =>
    // الدفعة والصلاحية بيضلّوا (كان التعديل يرفض «أدخل رقم الدفعة أو تاريخ الصلاحية» للمواد اللي إلها صلاحية)
    a.lines.map((l) => ({ key: uid(), itemId: l.itemId, qty: String(Math.abs(l.qty)), cost: opening && l.qty ? toInput(state, Math.round(Math.abs(l.cost) / Math.abs(l.qty)), base) : '', batch: l.batch ?? '', expiry: l.expiry ?? '' })),
  );
  const tracked = (itemId: string) => !!state.items[itemId]?.trackExpiry;
  const anyTracked = rows.some((r) => tracked(r.itemId));
  const options = useMemo(() => itemOptions(state, (i) => i.kind === 'stock'), [state]);
  const save = async () => {
    const lines = [];
    for (const r of rows) {
      const qty = Number(r.qty.replace(',', '.'));
      if (!r.itemId || !(qty > 0)) continue;
      let unitCost: number | undefined;
      if (opening) {
        try {
          unitCost = parsePrice(state, r.cost || '0', base);
        } catch {
          return notify('التكلفة مش مفهومة', 'error');
        }
      }
      lines.push({ itemId: r.itemId, qty, ...(unitCost !== undefined ? { unitCost } : {}), ...(r.batch.trim() ? { batch: r.batch.trim() } : {}), ...(r.expiry ? { expiry: r.expiry } : {}) });
    }
    if (!lines.length) return notify('ضيف مادة وحدة على الأقل', 'error');
    if (await call('editAdjustment', a.id, { kind: a.kind, date, warehouseId: a.warehouseId, lines, memo: a.memo })) {
      notify('تم تعديل العملية');
      onClose(true);
    }
  };
  return (
    <Modal title={`تعديل ${a.memo}`} onClose={() => onClose(false)} width={1040}>
      <p className="muted">لما تحفظ، العملية القديمة بتنلغى بتاريخها وبتنسجّل الجديدة، والأرباح والمخزون بيتصحّحوا لحالهن.</p>
      <Field label="التاريخ">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <table className="table lines" data-edit-adj>
        <thead>
          <tr>
            <th>المادة</th>
            <th style={{ width: 110 }}>الكمية</th>
            {opening && <th style={{ width: 130 }}>تكلفة الوحدة</th>}
            {anyTracked && <th>الدفعة</th>}
            {anyTracked && <th>الصلاحية</th>}
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>
                <Picker options={options} value={r.itemId} onChange={(v) => setRows(rows.map((x) => (x.key === r.key ? { ...x, itemId: v ?? '' } : x)))} />
              </td>
              <td>
                <input className="num-input" inputMode="decimal" value={r.qty} onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, qty: e.target.value } : x)))} />
              </td>
              {opening && (
                <td>
                  <input className="num-input" inputMode="decimal" value={r.cost} onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, cost: e.target.value } : x)))} />
                </td>
              )}
              {anyTracked && (
                <td>{tracked(r.itemId) && <input value={r.batch} onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, batch: e.target.value } : x)))} />}</td>
              )}
              {anyTracked && (
                <td>{tracked(r.itemId) && <input type="date" value={r.expiry} onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, expiry: e.target.value } : x)))} />}</td>
              )}
              <td>
                <button type="button" className="icon" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="form-actions">
        <button type="button" onClick={() => setRows([...rows, { key: uid(), itemId: '', qty: '1', cost: '', batch: '', expiry: '' }])}>
          + مادة
        </button>
        <button className="primary" onClick={() => void save()}>
          حفظ التعديل
        </button>
      </div>
    </Modal>
  );
}

/**
 * «طلبية النواقص»: المواد اللي تحت الحد الأدنى، مقسومة حسب آخر مورّد. الكمية مقترحة (لحد ضعف الحد الأدنى
 * أو قد مبيع آخر 30 يوم) وبتتعدّل، وبكبسة: فاتورة شراء معبّاية للمورّد، أو الطلبية عالواتساب.
 */
function Reorder() {
  const { state, navigate, notify } = useCompany();
  const groups = useMemo(() => reorderPlan(state, today()), [state]);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [off, setOff] = useState<Record<string, boolean>>({});
  const chosen = (g: (typeof groups)[number]) =>
    g.lines.filter((l) => !off[l.item.id]).map((l) => ({ item: l.item, qty: Number(qty[l.item.id] ?? l.suggest) || 0 })).filter((l) => l.qty > 0);
  const toInvoice = (g: (typeof groups)[number]) => {
    const lines = chosen(g);
    if (!lines.length) return notify('اختار مادة وحدة عالأقل', 'error');
    setInvoicePrefill({ partyId: g.partyId, lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty })), notes: 'طلبية النواقص' });
    navigate('purchase', `prefill:${uid()}`);
  };
  const toWhatsApp = (g: (typeof groups)[number]) => {
    const lines = chosen(g);
    if (!lines.length) return notify('اختار مادة وحدة عالأقل', 'error');
    void sendWhatsApp(g.phone, reorderText(g, state.info?.name ?? '', lines), notify);
  };
  if (!groups.length)
    return (
      <section className="card">
        <Empty>ما في نواقص. المواد اللي إلها «حد أدنى» ببطاقتها بتطلع هون لما توصل للحد.</Empty>
      </section>
    );
  return (
    <div data-reorder>
      <p className="muted">المواد اللي وصلت للحد الأدنى أو خلصت، مقسومة حسب آخر مورّد اشتريت منو. الكمية مقترحة لحد ضعف الحد الأدنى، أو قد مبيعك بآخر 30 يوم إذا أكتر، وفيك تعدّلها.</p>
      {groups.map((g) => (
        <section className="card" key={g.partyId ?? '-'} data-reorder-group={g.partyId ?? ''}>
          <div className="toolbar">
            <h3 style={{ margin: 0 }}>{g.name} <span className="muted">({g.lines.length})</span></h3>
            <div className="button-row">
              <button type="button" className="primary" data-reorder-invoice onClick={() => toInvoice(g)}>
                <Icon name="purchase" /> فاتورة شراء
              </button>
              <button type="button" data-reorder-wa onClick={() => toWhatsApp(g)}>
                واتساب للمورّد
              </button>
            </div>
          </div>
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 40 }} />
                <th>المادة</th>
                <th>الرصيد</th>
                <th>الحد الأدنى</th>
                <th>مبيع 30 يوم</th>
                <th style={{ width: 120 }}>الكمية للطلب</th>
              </tr>
            </thead>
            <tbody>
              {g.lines.map((l) => (
                <tr key={l.item.id} className={off[l.item.id] ? 'muted' : undefined}>
                  <td>
                    <input type="checkbox" aria-label="ضمن الطلبية" checked={!off[l.item.id]} onChange={(e) => setOff((o) => ({ ...o, [l.item.id]: !e.target.checked }))} />
                  </td>
                  <td>
                    <ItemName item={l.item} />
                  </td>
                  <td className={l.qty <= 0 ? 'neg' : undefined}>
                    {qtyText(l.qty)} {l.item.unit}
                  </td>
                  <td>{qtyText(l.min)}</td>
                  <td>{qtyText(l.sold30)}</td>
                  <td>
                    <input inputMode="decimal" data-reorder-qty={l.item.id} value={qty[l.item.id] ?? String(l.suggest)} onChange={(e) => setQty((q) => ({ ...q, [l.item.id]: e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^\d.]/g, '') }))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
