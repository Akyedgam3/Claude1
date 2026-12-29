import { useMemo, useState } from 'react';
import type { CompanyState, SavedDraft } from '../../../core';
import { money, qtyText, useCompany } from '../api';
import { ItemName, PageHeader, SearchBox, Tabs } from '../components/ui';

/** حجوزات نقطة البيع (بالمحل أو أونلاين): مسودات مبيع ملاحظتها «حجز من نقطة البيع». */
export const RESERVE_NOTE = 'حجز من نقطة البيع';

export function reservationsOf(state: CompanyState): SavedDraft[] {
  return Object.values(state.drafts ?? {})
    .filter((d) => d.kind === 'sale' && d.notes === RESERVE_NOTE)
    .sort((a, b) => b.number - a.number);
}

type PosLine = { itemId: string; qty: number; unit?: string; ret?: boolean };

/** المواد المحجوزة: كمية كل مادة بوحدتها الأساسية من كل الحجوزات. */
export function reservedQty(state: CompanyState, list = reservationsOf(state)): Record<string, { qty: number; count: number }> {
  const out: Record<string, { qty: number; count: number }> = {};
  for (const d of list) {
    const cart = ((d.data as { pos?: { cart?: PosLine[] } } | undefined)?.pos?.cart ?? []).filter((l) => !l.ret);
    const seen = new Set<string>();
    for (const l of cart) {
      const item = state.items[l.itemId];
      if (!item) continue;
      const factor = (l.unit && item.units?.find((u) => u.name === l.unit)?.factor) || 1;
      const e = (out[item.id] ??= { qty: 0, count: 0 });
      e.qty += l.qty * factor;
      if (!seen.has(item.id)) {
        e.count++;
        seen.add(item.id);
      }
    }
  }
  return out;
}

export function Reservations() {
  const { state, call, notify, can, navigate } = useCompany();
  const [tab, setTab] = useState<'list' | 'items'>('list');
  const [q, setQ] = useState('');
  const [ask, setAsk] = useState<string | null>(null);
  const list = reservationsOf(state);
  const reserved = useMemo(() => reservedQty(state, list), [state, list]);
  const term = q.trim();
  const shown = term
    ? list.filter((d) => String(d.number).includes(term) || d.title.includes(term) || (d.partyId && (state.parties[d.partyId]?.phone ?? '').includes(term)) || d.lines.some((l) => l.description.includes(term)))
    : list;
  const items = Object.entries(reserved)
    .map(([id, r]) => ({ item: state.items[id]!, ...r, stock: state.stock[id]?.totalQty ?? 0 }))
    .filter((r) => !term || r.item.name.includes(term) || r.item.code.includes(term) || (r.item.barcode ?? '').includes(term))
    .sort((a, b) => b.qty - a.qty);
  const cancel = async (d: SavedDraft) => {
    if (ask !== d.id) return setAsk(d.id);
    setAsk(null);
    if (await call('deleteDraft', d.id, 'sale')) notify(`انلغى الحجز رقم ${d.number}`);
  };
  const total = (c: string) => list.filter((d) => d.currency === c).reduce((s, d) => s + d.total, 0);
  const curs = [...new Set(list.map((d) => d.currency))];

  return (
    <div className="screen">
      <PageHeader title="الحجوزات">
        {can('pos.use') && <button onClick={() => navigate('pos')}>نقطة البيع (حجز جديد)</button>}
      </PageHeader>
      <div className="stats">
        <div className="stat">
          <span>حجوزات مفتوحة</span>
          <strong>{list.length}</strong>
        </div>
        <div className="stat">
          <span>قطع محجوزة</span>
          <strong>{qtyText(Object.values(reserved).reduce((s, r) => s + r.qty, 0))}</strong>
        </div>
        <div className="stat">
          <span>مبلغ الحجوزات</span>
          <strong>{curs.length ? curs.map((c) => money(state, total(c), c)).join(' + ') : money(state, 0)}</strong>
        </div>
      </div>
      <Tabs
        tabs={[
          { key: 'list', label: `الحجوزات (${list.length})` },
          { key: 'items', label: `شو المحجوز من كل مادة (${Object.keys(reserved).length})` },
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder={tab === 'list' ? 'رقم الحجز، اسم الزبون، رقمو أو مادة...' : 'اسم المادة أو الرمز...'} />
      </div>
      {tab === 'list' ? (
        shown.length === 0 ? (
          <p className="muted center">{list.length ? 'ما في حجز بهالبحث' : 'ما في حجوزات. من نقطة البيع: حط القطع بالسلة (واختار الزبون إذا أونلاين) واكبس «حجز وطباعة كود».'}</p>
        ) : (
          <div className="card">
            <table className="data" data-reservations>
              <thead>
                <tr>
                  <th>رقم</th>
                  <th>الوقت</th>
                  <th>الزبون</th>
                  <th>المواد</th>
                  <th>القطع</th>
                  <th>المبلغ</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((d) => {
                  const party = d.partyId ? state.parties[d.partyId] : undefined;
                  return (
                    <tr key={d.id} data-reservation={d.number}>
                      <td className="num">{d.number}</td>
                      <td className="muted">{new Date(d.createdAt).toLocaleString('ar', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                      <td>
                        {party?.name ?? d.title}
                        {party?.phone && <div className="muted mono">{party.phone}</div>}
                      </td>
                      <td>{d.lines.map((l) => `${l.description} × ${qtyText(l.qty)}`).join('، ')}</td>
                      <td className="num">{qtyText(d.lines.reduce((t, l) => t + l.qty, 0))}</td>
                      <td className="num">{money(state, d.total, d.currency)}</td>
                      <td className="row-actions">
                        {can('pos.use') && (
                          <button type="button" className="small" onClick={() => navigate('pos', `reserve:${d.id}`)} title="بتنفتح بالسلة وبتقبضها">
                            قبض بنقطة البيع
                          </button>
                        )}
                        <button type="button" className="ghost small danger" data-reservation-del={d.number} onClick={() => void cancel(d)}>
                          {ask === d.id ? 'متأكد؟' : 'إلغاء'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : items.length === 0 ? (
        <p className="muted center">ما في مواد محجوزة</p>
      ) : (
        <div className="card">
          <table className="data" data-reserved-items>
            <thead>
              <tr>
                <th>المادة</th>
                <th>محجوز</th>
                <th>بكم حجز</th>
                {can('stock.qty') && <th>الرصيد</th>}
                {can('stock.qty') && <th>المتاح للبيع</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.item.id} data-reserved-item={r.item.code}>
                  <td>
                    <ItemName item={r.item} />
                  </td>
                  <td className="num">{qtyText(r.qty)}</td>
                  <td className="num">{r.count}</td>
                  {can('stock.qty') && <td className="num">{qtyText(r.stock)}</td>}
                  {can('stock.qty') && <td className={`num ${r.stock - r.qty <= 0 ? 'bad' : 'good'}`}>{qtyText(r.stock - r.qty)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
