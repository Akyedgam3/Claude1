import { Fragment, useMemo, useState } from 'react';
import { useSticky } from '../components/sticky';
import { invoiceNo, INVOICE_KIND_NAMES, invoiceProfit, lineAmount, openInvoiceAmounts, type Invoice, type InvoiceKind } from '../../../core';
import { dateText, major, money, qtyText, today, useCompany } from '../api';
import { ExportButtons } from '../components/print';
import { ConfirmButton, Empty, Field, matches, PageHeader, SearchBox } from '../components/ui';
import { Icon } from '../components/icons';
import { DraftsList } from '../components/DraftsList';
import { invoicePaidNow } from './InvoiceView';

/** صلاحية تعديل الفاتورة: إلغاء + إنشاء من نفس النوع، ومش طالعة من طلب أو مشروع. */
export function canEditInvoice(inv: Invoice, can: (p: never) => boolean): boolean {
  const create = inv.kind === 'purchase' || inv.kind === 'purchase_return' ? 'purchases.create' : inv.kind === 'sale_return' ? 'returns.create' : 'sales.create';
  return !inv.voidEntryId && !inv.source && can('sales.void' as never) && can(create as never);
}

type Side = 'sale' | 'purchase' | 'drafts';
const sideOf = (k: InvoiceKind): Side => (k === 'purchase' || k === 'purchase_return' ? 'purchase' : 'sale');
const SIDE_KINDS: Record<Side, InvoiceKind[]> = { sale: ['sale', 'sale_return'], purchase: ['purchase', 'purchase_return'], drafts: [] };

export function Invoices({ initial }: { initial?: string } = {}) {
  const { state, navigate, can, call, notify, user } = useCompany();
  // بدون صلاحية «فواتير باقي المستخدمين» بيشوف فواتيره هو بس
  const mineOnly = !can('invoices.all');
  const users = state.users;
  const [query, setQuery] = useSticky('invoices.query', '', undefined, false, true);
  // قسمين: فواتير المبيع (مع مرتجعاتها) وفواتير الشراء (مع مرتجعاتها)، والقسم بينحفظ
  const [side, setSideState] = useState<Side>(() => {
    if (initial === 'drafts') return 'drafts';
    try {
      return localStorage.getItem('wazn.invoiceSide') === 'purchase' && can('purchases.view') ? 'purchase' : 'sale';
    } catch {
      return 'sale';
    }
  });
  const setSide = (v: Side) => {
    setSideState(v);
    setKind('all');
    try {
      localStorage.setItem('wazn.invoiceSide', v);
    } catch {
      /* ما في تخزين */
    }
  };
  const [kind, setKind] = useSticky<InvoiceKind | 'all'>('invoices.kind', 'all', undefined, false, true);
  const counts = useMemo(() => {
    const c = { sale: 0, purchase: 0, drafts: 0 };
    for (const i of state.invoices) if (!i.deleted) c[sideOf(i.kind)]++;
    return c;
  }, [state.invoices]);
  const [from, setFrom] = useSticky('invoices.from', '', undefined, false, true);
  const [to, setTo] = useSticky('invoices.to', '', undefined, false, true);
  // طلب زبون: «يا الفواتير بتفاصيلها، يا بس العناوين»، وسهم لكل فاتورة بيفتح موادها لحالها
  const [details, setDetailsState] = useState(() => {
    try {
      return localStorage.getItem('wazn.invoices.details') === '1';
    } catch {
      return false;
    }
  });
  const setDetails = (v: boolean) => {
    setDetailsState(v);
    try {
      localStorage.setItem('wazn.invoices.details', v ? '1' : '0');
    } catch {
      /* التخزين مسكّر */
    }
  };
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const toggleRow = (id: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const [showDeleted, setShowDeleted] = useState(false);
  const deletedCount = useMemo(() => state.invoices.filter((i) => i.deleted).length, [state.invoices]);
  // الملغاة (والنسخ القديمة من الفواتير المعدّلة) بقائمة لحالها، مش مخلوطة بالفواتير الشغّالة
  const [showVoided, setShowVoided] = useState(false);
  // المدفوع هلق (مع السندات اللي انوزّعت عالفاتورة بعدين)؛ ديون كل زبون بتنحسب مرة وحدة
  const paidOf = useMemo(() => {
    const cache = new Map();
    const memo = new Map<string, number>();
    return (i: Invoice) => {
      let v = memo.get(i.id);
      if (v === undefined) memo.set(i.id, (v = invoicePaidNow(state, i, cache)));
      return v;
    };
  }, [state]);
  const voidedCount = useMemo(() => state.invoices.filter((i) => i.voidEntryId && !i.deleted && sideOf(i.kind) === side).length, [state.invoices, side]);
  // قائمة الكبسة اليمين على الفاتورة
  const [menu, setMenu] = useState<{ inv: Invoice; x: number; y: number } | null>(null);
  // ربح كل فاتورة مبيع (بس لأصحاب صلاحية التكلفة، وبينطفى من الإعدادات)
  const showProfit = can('profits.view') && state.info!.print?.showInvoiceProfit !== false;

  const rows = useMemo(
    () =>
      state.invoices
        .filter(
          (i) =>
            (showDeleted || !i.deleted) &&
            (i.deleted ? true : showVoided ? !!i.voidEntryId : !i.voidEntryId) &&
            (!mineOnly || i.createdBy === user.id) &&
            sideOf(i.kind) === side &&
            (kind === 'all' || i.kind === kind) &&
            (!from || i.date >= from) &&
            (!to || i.date <= to) &&
            matches(query, i.number, i.ref, i.partyId ? state.parties[i.partyId]?.name : 'نقدي', i.notes, i.salesman, ...i.lines.flatMap((l) => l.serials ?? [])),
        )
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, 1000),
    [state, query, side, kind, from, to, showDeleted, showVoided, mineOnly, user.id],
  );

  return (
    <div className="page">
      <PageHeader title="سجل الفواتير">
        {side === 'sale' && can('returns.create') && <button onClick={() => navigate('sale_return')}>مرتجع مبيع</button>}
        {side === 'purchase' && can('purchases.create') && <button onClick={() => navigate('purchase_return')}>مرتجع شراء</button>}
        <ExportButtons
          name={side === 'sale' ? 'فواتير المبيع' : 'فواتير الشراء'}
          sheets={() => [
            {
              name: side === 'sale' ? 'فواتير المبيع' : 'فواتير الشراء',
              columns: [
                { header: 'النوع', key: 'kind' },
                { header: 'الرقم', key: 'number', type: 'number' },
                { header: 'التاريخ', key: 'date' },
                { header: 'العميل / المورد', key: 'party' },
                { header: 'العملة', key: 'currency' },
                { header: 'الإجمالي', key: 'total', type: 'money' },
                { header: 'المدفوع', key: 'paid', type: 'money' },
                { header: 'الباقي', key: 'rest', type: 'money' },
                { header: 'المستخدم', key: 'user' },
                { header: 'الحالة', key: 'status' },
              ],
              rows: rows.map((i) => ({
                kind: INVOICE_KIND_NAMES[i.kind],
                number: i.number,
                date: dateText(i.date),
                party: i.partyId ? state.parties[i.partyId]?.name : 'نقدي',
                currency: i.currency,
                total: major(state, i.total, i.currency),
                paid: major(state, paidOf(i), i.currency),
                rest: major(state, Math.max(0, i.total - paidOf(i)), i.currency),
                user: users[i.createdBy]?.displayName ?? i.createdBy,
                status: i.deleted ? 'محذوفة' : i.voidEntryId ? 'ملغاة' : '',
              })),
            },
          ]}
        />
      </PageHeader>
      <div className="segmented invoice-sides">
        <button className={side === 'sale' ? 'active' : ''} onClick={() => setSide('sale')}>
          فواتير المبيع ({counts.sale})
        </button>
        {can('purchases.view') && (
          <button className={side === 'purchase' ? 'active' : ''} onClick={() => setSide('purchase')}>
            فواتير الشراء ({counts.purchase})
          </button>
        )}
        <button className={side === 'drafts' ? 'active' : ''} onClick={() => setSide('drafts')}>
          المسودات ({Object.keys(state.drafts ?? {}).length})
        </button>
      </div>
      {side === 'drafts' && (
        <>
          <div className="toolbar">
            <SearchBox value={query} onChange={setQuery} placeholder="ابحث برقم المسودة أو اسم الزبون أو مادة..." />
          </div>
          <DraftsList query={query} />
        </>
      )}
      {side !== 'drafts' && (<>
      <div className="toolbar">
        <SearchBox value={query} onChange={setQuery} placeholder="ابحث برقم الفاتورة أو الورقة، اسم العميل، المندوب، أو رقم IMEI..." />
        <select value={kind} onChange={(e) => setKind(e.target.value as InvoiceKind | 'all')}>
          <option value="all">الكل (مع المرتجعات)</option>
          {SIDE_KINDS[side].map((k) => [k, INVOICE_KIND_NAMES[k]] as const).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <div className="period">
          <Field label="من">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="إلى">
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
        <div className="segmented" role="group" aria-label="طريقة العرض">
          <button type="button" className={!details ? 'active' : ''} onClick={() => (setDetails(false), setExpanded(new Set()))}>
            عناوين بس
          </button>
          <button type="button" className={details ? 'active' : ''} onClick={() => setDetails(true)}>
            مع التفاصيل
          </button>
        </div>
        {(voidedCount > 0 || showVoided) && (
          <button type="button" className={showVoided ? 'primary' : 'ghost'} onClick={() => setShowVoided(!showVoided)}>
            {showVoided ? '← الفواتير الشغّالة' : `الملغاة (${voidedCount})`}
          </button>
        )}
        {deletedCount > 0 && (
          <label className="check">
            <input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} /> إظهار المحذوفة ({deletedCount})
          </label>
        )}
      </div>
      {rows.length === 0 ? (
        <Empty>{side === 'sale' ? 'لا توجد فواتير مبيع' : 'لا توجد فواتير شراء'}</Empty>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>النوع</th>
              <th>الرقم</th>
              <th>التاريخ</th>
              <th>{side === 'sale' ? 'العميل' : 'المورد'}</th>
              <th className="num">الإجمالي</th>
              <th className="num">المدفوع</th>
              {showProfit && side === 'sale' && <th className="num">الربح</th>}
              <th>المستخدم</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => {
              const open = details || expanded.has(i.id);
              const im = (v: number) => money(state, v, i.currency);
              return (
              <Fragment key={i.id}>
              <tr
                className={`clickable ${i.voidEntryId ? 'voided' : ''}`}
                onClick={() => navigate('invoice', i.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenu({ inv: i, x: e.clientX, y: e.clientY });
                }}
              >
                <td>
                  <button type="button" className="ghost row-expand" title={open ? 'خبّي المواد' : 'شوف المواد'} aria-expanded={open} onClick={(e) => (e.stopPropagation(), details ? setDetails(false) : toggleRow(i.id))}>
                    {open ? '▾' : '◂'}
                  </button>
                  {INVOICE_KIND_NAMES[i.kind]}
                </td>
                <td className="mono">
                  {invoiceNo(i)}
                  {i.ref?.trim() && <small className="muted"> ({i.number})</small>}
                </td>
                <td>
                  {dateText(i.date)}
                  {i.dueDate && !i.voidEntryId && (() => {
                    const rest = openInvoiceAmounts(state).get(i.id);
                    if (!rest || rest.remaining <= 0) return null;
                    const late = i.dueDate < today();
                    return <small className={late ? 'due-late' : 'muted'}> · {late ? 'مستحقة' : 'تستحق'} {dateText(i.dueDate)}</small>;
                  })()}
                </td>
                <td>{i.partyId ? state.parties[i.partyId]?.name : 'نقدي'}</td>
                <td className="num">{money(state, i.total, i.currency)}</td>
                <td className="num">{money(state, paidOf(i), i.currency)}</td>
                {showProfit && side === 'sale' && (
                  <td className="num">
                    {i.kind === 'sale' && !i.voidEntryId
                      ? (() => {
                          const p = invoiceProfit(state, i).profit;
                          return <span className={p < 0 ? 'bad' : 'good'}>{money(state, p)}</span>;
                        })()
                      : '—'}
                  </td>
                )}
                <td className="muted">{users[i.createdBy]?.displayName}</td>
                <td>
                  {i.deleted ? <span className="tag bad">محذوفة</span> : i.voidEntryId && <span className="tag bad">ملغاة{state.invoices.some((x) => x.replaces === i.id) ? ' (معدّلة)' : ''}</span>}
                  {i.replaces && <span className="tag">معدّلة</span>}
                </td>
              </tr>
              {open && i.lines.length > 0 && (
                <tr className={`st-items ${i.voidEntryId ? 'voided' : ''}`} onClick={() => navigate('invoice', i.id)}>
                  <td />
                  <td colSpan={showProfit && side === 'sale' ? 8 : 7}>
                    <ul>
                      {i.lines.map((l, n) => {
                        const unit = l.unit ?? (l.itemId ? state.items[l.itemId]?.unit : '') ?? '';
                        return (
                          <li key={n}>
                            {l.description} <span>— {qtyText(l.qty)} {unit} × {im(l.price)}{l.discount > 0 ? ` (خصم ${im(l.discount)})` : ''} = {im(lineAmount(l))}</span>
                          </li>
                        );
                      })}
                      {i.discount > 0 && <li>خصم على الفاتورة: <span>{im(i.discount)}</span></li>}
                      {i.notes?.trim() && <li>ملاحظات: <span>{i.notes}</span></li>}
                    </ul>
                  </td>
                </tr>
              )}
              </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
      {menu && (
        <div className="ctx-backdrop" onClick={() => setMenu(null)} onContextMenu={(e) => (e.preventDefault(), setMenu(null))}>
          <div className="ctx-menu" style={{ left: Math.min(menu.x, window.innerWidth - 220), top: Math.min(menu.y, window.innerHeight - 160) }} onClick={(e) => e.stopPropagation()}>
            <b>
              {INVOICE_KIND_NAMES[menu.inv.kind]} رقم {invoiceNo(menu.inv)}
            </b>
            <button onClick={() => (setMenu(null), navigate('invoice', menu.inv.id))}>
              <Icon name="file" size={16} /> فتح الفاتورة
            </button>
            {canEditInvoice(menu.inv, can as never) ? (
              <button onClick={() => (setMenu(null), navigate(menu.inv.kind, menu.inv.id))}>
                <Icon name="customize" size={16} /> تعديل الفاتورة
              </button>
            ) : (
              <span className="muted">{menu.inv.voidEntryId ? 'الفاتورة ملغاة' : menu.inv.source ? 'بتتعدّل من الطلب أو المشروع تبعها' : 'ما عندك صلاحية التعديل'}</span>
            )}
            {!menu.inv.voidEntryId && can('sales.void') && (
              <ConfirmButton
                label="حذف الفاتورة"
                confirmLabel="متأكد؟ احذفها"
                onConfirm={async () => {
                  const id = menu.inv.id;
                  setMenu(null);
                  if (await call('deleteInvoice', id, today())) notify('انحذفت الفاتورة ورجع المخزون والحسابات متل ما كانوا');
                }}
              />
            )}
          </div>
        </div>
      )}
      </>)}
    </div>
  );
}
