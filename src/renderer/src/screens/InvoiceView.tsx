import { invoiceNo, PRICE_SCALE, roundPrice, type InvoiceLine, amountInWords, displayDecimals, attributesText, partyBalance, partyDebts, findRate, INVOICE_KIND_NAMES, invoicePartyBalance, invoiceProfit, lineAmount, weighingText, type CompanyState, type Invoice } from '../../../core';
import { sendToParty } from '../components/whatsapp';
import { api, convertPrice, dateText, fxRates, IS_MOBILE, money, parsePrice, plainMoney, qtyText, qtyTotalText, rateLine, today, useCompany } from '../api';
import { itemPrice } from './InvoiceEditor';
import { invoiceLabelItems, LabelSheet } from './Items';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { invoiceBrowseScope, setInvoiceBrowseScope } from '../components/sticky';
import { CommercialDoc, type DocModel } from '../components/CommercialDoc';
import { DocColumnsButton, itemColumns, useDocColumns } from '../components/columns';
import { ThermalReceipt, type ReceiptData } from '../components/ThermalReceipt';
import { PAPER_NAMES, PrintButtons, usePrinter } from '../components/print';
import { Icon } from '../components/icons';
import type { Paper } from '../../../core';
import { ConfirmButton, Empty, PageHeader } from '../components/ui';
import { canEditInvoice } from './Invoices';
import { PayForm } from './Debts';
import { printAsFor, printConv, setPrintAs, usePrintAs, type PrintConv } from '../components/printCurrency';

/** عنوان الفاتورة المطبوعة: فاتورة المبيع فيك تغيّر عنوانها أو تشيله من الإعدادات. */
function docTitle(state: CompanyState, inv: Invoice): string {
  if (inv.kind !== 'sale') return INVOICE_KIND_NAMES[inv.kind];
  const p = state.info?.print;
  return p?.hideSaleTitle ? '' : p?.saleTitle?.trim() || INVOICE_KIND_NAMES.sale;
}

// زر سريع بفاتورة المبيع: إظهار/إخفاء «سعر المستهلك» (نفس إعداد الطباعة)
function ConsumerToggle({ inv }: { inv: Invoice }) {
  const { state, call, notify, can } = useCompany();
  if (inv.kind !== 'sale' || !can('settings.manage')) return null;
  const print = state.info!.print ?? {};
  const on = !!print.showConsumerPrice;
  return (
    <label className="check consumer-toggle" title="عمود بالفاتورة بيعرّف زبون الجملة بقديش يبيع القطعة (من بطاقة المادة وإلا سعر المفرق)">
      <input
        type="checkbox"
        checked={on}
        onChange={async (e) => {
          const v = e.target.checked;
          if (await call('updateCompany', { print: { ...print, showConsumerPrice: v } })) notify(v ? 'صار «سعر المستهلك» يطلع بفواتير المبيع' : 'انخفى «سعر المستهلك» من الفواتير');
        }}
      />
      سعر المستهلك
    </label>
  );
}

// «اطبع بعملة»: بيعت بالدولار وبدك تعطي الزبون فاتورة بالليرة (أو العكس). عرض وطباعة بس، محفوظ على الجهاز لكل عملة فاتورة.
function PrintAsSelect({ inv }: { inv: Invoice }) {
  const { state } = useCompany();
  const as = usePrintAs(inv.currency);
  const opts = Object.values(state.currencies).filter((c) => c.code !== inv.currency && findRate(state, c.code, inv.date));
  if (!opts.length) return null;
  return (
    <label className="print-as no-print" title="الفاتورة بتضل بعملتها بالحسابات، بس بتنطبع وبتنبعت محوّلة بسعر صرف الفاتورة">
      اطبع بـ{' '}
      <select value={printConv(state, inv, as).cur} onChange={(e) => setPrintAs(inv.currency, e.target.value)}>
        <option value={inv.currency}>{state.currencies[inv.currency]?.nameAr ?? inv.currency} (عملة الفاتورة)</option>
        {opts.map((c) => (
          <option key={c.code} value={c.code}>
            {c.nameAr}
          </option>
        ))}
      </select>
    </label>
  );
}

// بعد حذف الفاتورة منرجع للشاشة اللي جينا منها (مراقبة المواد، كشف الحساب...)، إلا إذا كانت شاشة تعديل الفاتورة نفسها
const EDITOR_KEYS = new Set(['sale', 'purchase', 'sale_return', 'purchase_return']);

export function InvoiceView({ id }: { id: string }) {
  const { back, canBack, prevKey, state, call, notify, navigate, can } = useCompany();
  const inv = state.invoices.find((i) => i.id === id);
  if (!inv) return <Empty>الفاتورة غير موجودة</Empty>;
  // فواتير الشراء فيها أسعار الشراء: بصلاحيتها بس
  if ((inv.kind === 'purchase' || inv.kind === 'purchase_return') && !can('purchases.view')) return <Empty>ما عندك صلاحية تشوف فواتير الشراء</Empty>;
  if (IS_MOBILE) return <MobileInvoiceView inv={inv} />;
  const party0 = inv.partyId ? state.parties[inv.partyId] : undefined;

  return (
    <div className="page">
      <PageHeader title={`${INVOICE_KIND_NAMES[inv.kind]} رقم ${invoiceNo(inv)}`}>
        <PrintButtons kind={inv.kind === 'sale' || inv.kind === 'sale_return' ? 'invoice' : 'report'} name={`${INVOICE_KIND_NAMES[inv.kind]} ${invoiceNo(inv)}`} />
        <ConsumerToggle inv={inv} />
        <PrintAsSelect inv={inv} />
        <DocColumnsButton />
        {canEditInvoice(inv, can as never) && <button onClick={() => navigate(inv.kind, inv.id)}>تعديل</button>}
        {!inv.voidEntryId && can('sales.void') && (
          <ConfirmButton
            label="حذف الفاتورة"
            confirmLabel="تأكيد الحذف"
            onConfirm={async () => {
              if (await call('deleteInvoice', inv.id, today())) {
                notify('انحذفت الفاتورة ورجع المخزون والحسابات متل ما كانوا');
                (canBack && !EDITOR_KEYS.has(prevKey ?? '') ? back() : navigate('invoices'));
              }
            }}
          />
        )}
        <button className="whatsapp" title={party0?.waGroup ? 'ابعت الفاتورة عمجموعة الواتساب' : party0?.phone ? `ابعت الفاتورة لـ ${party0.phone}` : 'ابعت الفاتورة عالواتساب (بتختار المحادثة)'} onClick={() => void sendToParty(party0, invoiceText(state, inv), notify)}>
          واتساب
        </button>
        <button title="نص جاهز للإرسال عبر واتساب" onClick={() => void navigator.clipboard.writeText(invoiceText(state, inv)).then(() => notify('تم نسخ نص الفاتورة، الصقه في واتساب'))}>
          نسخ كنص
        </button>
        {(can('sales.create') || can('purchases.create')) && (
          <button className="primary" onClick={() => navigate(inv.kind)}>
            + جديدة
          </button>
        )}
      </PageHeader>
      {inv.voidEntryId && (() => {
        const next = state.invoices.find((x) => x.replaces === inv.id);
        return (
          <div className="banner bad">
            {inv.deleted ? 'هذه الفاتورة محذوفة' : 'هذه الفاتورة ملغاة'}
            {next && (
              <>
                {' '}— انعدّلت، والنسخة الجديدة{' '}
                <button className="link" onClick={() => navigate('invoice', next.id)}>
                  من هون
                </button>
              </>
            )}
          </div>
        );
      })()}
      {inv.replaces && (
        <div className="banner info">
          فاتورة معدّلة.{' '}
          <button className="link" onClick={() => navigate('invoice', inv.replaces!)}>
            شوف النسخة القديمة
          </button>
        </div>
      )}
      {inv.kind === 'sale' && !inv.voidEntryId && can('profits.view') && state.info!.print?.showInvoiceProfit !== false && <ProfitToggle key={inv.id} inv={inv} />}
      <InvoiceInfoBar inv={inv} />
      <div className="paper-preview">
        <InvoiceDocument inv={inv} />
      </div>
    </div>
  );
}

/** الباقي من هالفاتورة هلق (بعد كل الدفعات اللي إجت بعدها، بالأقدم أول) بعملتها. */
export function invoiceRemaining(state: CompanyState, inv: Invoice, cache?: Map<string, ReturnType<typeof partyDebts>>): number {
  if (inv.voidEntryId) return 0;
  if (!inv.partyId) return Math.max(0, inv.total - inv.paid);
  let debts = cache?.get(inv.partyId);
  if (!debts) {
    debts = partyDebts(state, inv.partyId);
    cache?.set(inv.partyId, debts);
  }
  const d = debts.find((x) => x.currency === inv.currency);
  const m = d?.movements.find((x) => x.entryId === inv.entryId);
  return m ? Math.abs(m.remaining) : 0;
}

/**
 * المقبوض من الفاتورة هلق: اللي انقبض وقت البيع + السندات والدفعات اللي انوزّعت عليها بعدين
 * (كانت الفاتورة المطبوعة والسجل يبيّنوا بس اللي انقبض وقت البيع).
 */
export function invoicePaidNow(state: CompanyState, inv: Invoice, cache?: Map<string, ReturnType<typeof partyDebts>>): number {
  if (inv.voidEntryId) return inv.paid;
  return Math.max(inv.paid, inv.total - invoiceRemaining(state, inv, cache));
}

/** ختم الفاتورة حسب الوضع هلق: مدفوعة، مدفوعة جزئياً، أو آجل. */
export function invoiceStamp(state: CompanyState, inv: Invoice): 'paid' | 'partial' | 'credit' {
  const rem = invoiceRemaining(state, inv);
  return rem <= 0 ? 'paid' : rem < inv.total ? 'partial' : 'credit';
}

/** شريط فوق الفاتورة: حالتها، المقبوض والباقي هلق، رصيد الزبون، قبض دفعة، واتساب، كشف الحساب، والفاتورة السابقة/التالية. */
function InvoiceInfoBar({ inv }: { inv: Invoice }) {
  const { state, navigate, can, notify } = useCompany();
  const [paying, setPaying] = useState(false);
  const party = inv.partyId ? state.parties[inv.partyId] : null;
  const m = (v: number, c = inv.currency) => money(state, v, c);
  const remaining = invoiceRemaining(state, inv);
  const paidNow = inv.total - remaining;
  const status = inv.voidEntryId
    ? { t: inv.deleted ? 'محذوفة' : 'ملغاة', c: 'void' }
    : remaining <= 0
      ? { t: 'مدفوعة بالكامل', c: 'paid' }
      : paidNow > 0
        ? { t: 'مدفوع جزء منها', c: 'partial' }
        : { t: inv.kind === 'sale' || inv.kind === 'purchase_return' ? 'آجل (ما انقبض شي)' : 'آجل (ما اندفع شي)', c: 'credit' };
  // من كشف حساب الشخص أو الديون: السابقة/التالية على فواتيرو هو بس (كل الأنواع، حسب التاريخ)
  const [onlyParty, setOnlyParty] = useState(() => invoiceBrowseScope() === 'party' && !!inv.partyId);
  const [labels, setLabels] = useState(false);
  const labelData = invoiceLabelItems(state, inv.lines);
  const sameKind = onlyParty
    ? state.invoices.filter((x) => x.partyId === inv.partyId && !x.deleted).sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.number - b.number)
    : state.invoices.filter((x) => x.kind === inv.kind && !x.deleted).sort((a, b) => a.number - b.number);
  const idx = sameKind.findIndex((x) => x.id === inv.id);
  const prev = idx > 0 ? sameKind[idx - 1] : undefined;
  const next = idx >= 0 && idx < sameKind.length - 1 ? sameKind[idx + 1] : undefined;
  const bal = party ? Object.entries(partyBalance(state, party.id).byCurrency).filter(([, v]) => v !== 0) : [];
  const saleSide = inv.kind === 'sale' || inv.kind === 'purchase_return';
  const user = state.users?.[inv.createdBy]?.displayName;
  return (
    <section className="card invoice-info no-print">
      <div className="invoice-info-row">
        <span className={`inv-status ${status.c}`}>{status.t}</span>
        <span>
          <small>الإجمالي</small>
          <b>{m(inv.total)}</b>
        </span>
        <span>
          <small>{saleSide ? 'انقبض' : 'اندفع'}</small>
          <b className="good">{m(paidNow)}</b>
        </span>
        <span>
          <small>الباقي من هالفاتورة</small>
          <b className={remaining > 0 ? 'bad' : ''}>{m(remaining)}</b>
        </span>
        {inv.dueDate && !inv.voidEntryId && remaining > 0 && (
          <span>
            <small>تاريخ الاستحقاق</small>
            <b className={inv.dueDate < today() ? 'due-late' : ''}>
              {dateText(inv.dueDate)}
              {inv.dueDate < today() ? ' (مستحقة)' : ''}
            </b>
          </span>
        )}
        {party && can('balances.view') && (
          <span>
            <small>حساب {party.name} كله</small>
            <b>{bal.length ? bal.map(([c, v]) => `${v > 0 ? 'عليه' : 'إلو'} ${m(Math.abs(v), c)}`).join(' + ') : 'مصفّى'}</b>
          </span>
        )}
        <span className="muted inv-meta">
          {dateText(inv.date)}
          {user ? ` · سجّلها ${user}` : ''}
        </span>
      </div>
      <div className="button-row">
        {party && remaining > 0 && can('vouchers.create') && (
          <button className="primary small" onClick={() => setPaying(true)}>
            {saleSide ? 'قبض دفعة' : 'دفع دفعة'}
          </button>
        )}
        {party?.phone && (
          <button className="ghost small" onClick={() => void api.whatsapp(party.phone!, invoiceText(state, inv)).catch((e: Error) => notify(e.message, 'error'))}>
            إرسال واتساب
          </button>
        )}
        {party && (can('reports.financial') || can('vouchers.create')) && (
          <button className="ghost small" onClick={() => navigate('statement', `party:${party.id}`)}>
            كشف حسابه
          </button>
        )}
        {!IS_MOBILE && inv.kind === 'purchase' && labelData.items.length > 0 && (
          <button className="ghost small" data-invoice-labels onClick={() => setLabels(true)}>
            <Icon name="printer" size={15} /> طباعة ملصقات
          </button>
        )}
        {labels && <LabelSheet items={labelData.items} qty={labelData.qty} onClose={() => setLabels(false)} />}
        <span className="inv-nav">
          {party && (
            <label className="check small" title="السابقة والتالية على فواتير هالشخص بس">
              <input
                type="checkbox"
                checked={onlyParty}
                onChange={(e) => {
                  setOnlyParty(e.target.checked);
                  setInvoiceBrowseScope(e.target.checked ? 'party' : null);
                }}
              />{' '}
              فواتير {party.name} بس
            </label>
          )}
          <button className="ghost small" disabled={!prev} onClick={() => prev && navigate('invoice', prev.id)} title="الفاتورة السابقة">
            ‹ السابقة
          </button>
          <button className="ghost small" disabled={!next} onClick={() => next && navigate('invoice', next.id)} title="الفاتورة التالية">
            التالية ›
          </button>
        </span>
      </div>
      {paying && party && <PayForm party={party} direction={saleSide ? 'in' : 'out'} invoice={{ entryId: inv.entryId, currency: inv.currency, number: invoiceNo(inv) }} onClose={() => setPaying(false)} />}
    </section>
  );
}

/**
 * الفاتورة عالجوال: ملخص مرتب (المواد كبطاقات والإجماليات واضحة) مع أزرار «معاينة» و«طباعة».
 * المعاينة بتعرض الورقة نفسها مصغّرة لتساع الشاشة (متل ما رح تنطبع)، والطباعة بتطبع الورقة الأصلية.
 */
function MobileInvoiceView({ inv }: { inv: Invoice }) {
  const { back, canBack, prevKey, state, call, notify, navigate, can } = useCompany();
  const printer = usePrinter();
  const kind = inv.kind === 'sale' || inv.kind === 'sale_return' ? 'invoice' : 'report';
  const [paper, setPaper] = useState<Paper>(printer.defaultPaper(kind));
  const [preview, setPreview] = useState(false);
  const [more, setMore] = useState(false);
  const party = inv.partyId ? state.parties[inv.partyId] : null;
  const saleSide = inv.kind === 'sale' || inv.kind === 'sale_return';
  const moneyIn = inv.kind === 'sale' || inv.kind === 'purchase_return';
  const m = (v: number) => money(state, v, inv.currency);
  const remaining = invoiceRemaining(state, inv);
  const stampNow = invoiceStamp(state, inv);
  const status = inv.voidEntryId ? { t: inv.deleted ? 'محذوفة' : 'ملغاة', c: 'void' } : stampNow === 'paid' ? { t: 'مدفوعة', c: 'paid' } : stampNow === 'partial' ? { t: 'مدفوعة جزئياً', c: 'credit' } : { t: 'آجل', c: 'credit' };
  const name = `${INVOICE_KIND_NAMES[inv.kind]} ${invoiceNo(inv)}`;
  const doPrint = (pdf: boolean) => {
    setPreview(false);
    // نسكّر المعاينة أول (الورقة بترجع لمكانها) وبعدين منطبع
    setTimeout(() => void (pdf ? printer.pdf(name, paper) : printer.print(kind, paper)), 60);
  };
  const next = inv.voidEntryId ? state.invoices.find((x) => x.replaces === inv.id) : undefined;
  // الفاتورة بتفتح من فوق (مش من مكان ما كنا نازلين بالسجل)
  useLayoutEffect(() => {
    document.querySelector('.content')?.scrollTo({ top: 0 });
  }, [inv.id]);
  const profit = inv.kind === 'sale' && !inv.voidEntryId && can('profits.view') && state.info!.print?.showInvoiceProfit !== false ? invoiceProfit(state, inv) : null;
  // ربح الفاتورة مخفي افتراضياً بكل فاتورة (الزبون ممكن يكون واقف قدام الشاشة)، وبيبيّن بكبسة
  const [showProfit, setShowProfit] = useState(false);
  useLayoutEffect(() => setShowProfit(false), [inv.id]);
  // «سند قبض من هون» (طلب زبون): الدفعة بتسدّ هالفاتورة أول
  const [paying, setPaying] = useState(false);

  return (
    <div className="page m-inv-page">
      <section className={`m-inv-hero s-${status.c}`}>
        <div className="m-inv-top">
          <span className="m-inv-kind">
            {state.info!.print?.logo && <img src={state.info!.print.logo} alt="" className="m-inv-logo" />}
            {INVOICE_KIND_NAMES[inv.kind]}
          </span>
          <span className={`m-inv-chip ${status.c}`}>{status.t}</span>
        </div>
        <div className="m-inv-num">
          رقم <b className="ltr">{invoiceNo(inv)}</b> · <span className="ltr">{dateText(inv.date)}</span>
        </div>
        <div className="m-inv-total ltr">{m(inv.total)}</div>
        <div className="m-inv-party">{party?.name ?? (saleSide ? 'زبون نقدي' : 'مورد نقدي')}</div>
      </section>

      {party && !inv.voidEntryId && remaining > 0 && can('vouchers.create') && (
        <div className="m-inv-pay">
          <span>
            الباقي من هالفاتورة <b className="bad ltr">{m(remaining)}</b>
          </span>
          <button className="primary" onClick={() => setPaying(true)}>
            <Icon name="wallet" size={18} /> {moneyIn ? 'سند قبض' : 'سند دفع'}
          </button>
        </div>
      )}
      {paying && party && <PayForm party={party} direction={moneyIn ? 'in' : 'out'} invoice={{ entryId: inv.entryId, currency: inv.currency, number: invoiceNo(inv) }} onClose={() => setPaying(false)} />}

      {inv.voidEntryId && next && (
        <div className="banner bad">
          انعدّلت هالفاتورة —{' '}
          <button className="link" onClick={() => navigate('invoice', next.id)}>
            افتح النسخة الجديدة
          </button>
        </div>
      )}

      <div className="m-inv-actions">
        <button className="primary" onClick={() => setPreview(true)}>
          <Icon name="eye" size={18} /> معاينة
        </button>
        <button onClick={() => doPrint(false)}>
          <Icon name="printer" size={18} /> طباعة
        </button>
        <button onClick={() => setMore((v) => !v)}>{more ? 'أقل' : 'المزيد'}</button>
      </div>
      <PrintAsSelect inv={inv} />
      {more && (
        <div className="m-inv-more">
          <select className="paper-select" value={paper} onChange={(e) => setPaper(e.target.value as Paper)}>
            {(['a4', 'a5', 'a6', '80mm', '58mm'] as Paper[]).map((p) => (
              <option key={p} value={p}>
                ورق {PAPER_NAMES[p]}
              </option>
            ))}
          </select>
          <button onClick={() => doPrint(true)}>PDF / مشاركة</button>
          <button className="whatsapp" onClick={() => void sendToParty(party, invoiceText(state, inv), notify)}>
            واتساب
          </button>
          <ConsumerToggle inv={inv} />
          <button onClick={() => void navigator.clipboard.writeText(invoiceText(state, inv)).then(() => notify('تم نسخ نص الفاتورة، الصقه في واتساب'))}>نسخ كنص</button>
          {canEditInvoice(inv, can as never) && <button onClick={() => navigate(inv.kind, inv.id)}>تعديل</button>}
          {inv.replaces && <button onClick={() => navigate('invoice', inv.replaces!)}>النسخة القديمة</button>}
          {!inv.voidEntryId && can('sales.void') && (
            <ConfirmButton
              label="حذف الفاتورة"
              confirmLabel="تأكيد الحذف"
              onConfirm={async () => {
                if (await call('deleteInvoice', inv.id, today())) {
                  notify('انحذفت الفاتورة ورجع المخزون والحسابات متل ما كانوا');
                  (canBack && !EDITOR_KEYS.has(prevKey ?? '') ? back() : navigate('invoices'));
                }
              }}
            />
          )}
        </div>
      )}

      <section className="card m-inv-lines">
        <h3>المواد ({inv.lines.length})</h3>
        {inv.lines.map((l, i) => {
          const item = l.itemId ? state.items[l.itemId] : null;
          return (
            <div className="m-inv-line" key={i}>
              <div className="m-inv-line-main">
                <b>{l.description}</b>
                <small>
                  <span className="ltr">{qtyText(l.qty)}</span> {l.unit ?? item?.unit ?? ''} × <span className="ltr">{m(l.price)}</span>
                  {l.discount > 0 && <> · خصم <span className="ltr">{m(l.discount)}</span></>}
                </small>
                {l.attributes && <small>{attributesText(l.attributes)}</small>}
                {l.costParts && (
                  <small className="cost-line">
                    معمل {plainMoney(state, l.costParts.factory, inv.currency)} + شحن {plainMoney(state, l.costParts.shipping, inv.currency)} + ضريبة {plainMoney(state, l.costParts.tax, inv.currency)} + جمارك{' '}
                    {plainMoney(state, l.costParts.customs, inv.currency)}
                    {l.costParts.other ? <> + مصاريف {plainMoney(state, l.costParts.other, inv.currency)}</> : null} = الكلفة الكاملة {plainMoney(state, l.price, inv.currency)}
                  </small>
                )}
                {l.note && <small>{l.note}</small>}
              </div>
              <strong className="ltr">{m(lineAmount(l))}</strong>
            </div>
          );
        })}
      </section>

      <section className="card m-inv-sums">
        <div>
          <span>المجموع</span>
          <b className="ltr">{m(inv.subtotal)}</b>
        </div>
        {inv.discount > 0 && (
          <div>
            <span>الخصم</span>
            <b className="ltr">{m(inv.discount)}</b>
          </div>
        )}
        {inv.taxLines.map((t) => (
          <div key={t.taxId}>
            <span>{state.taxes[t.taxId]?.name ?? 'ضريبة'}</span>
            <b className="ltr">{m(t.amount)}</b>
          </div>
        ))}
        <div className="grand">
          <span>الإجمالي</span>
          <b className="ltr">{m(inv.total)}</b>
        </div>
        <div>
          <span>{moneyIn ? 'المقبوض' : 'المدفوع'}</span>
          <b className="ltr">{m(Math.max(invoicePaidNow(state, inv), inv.paid + (invoicePartyBalance(state, inv)?.extraPaid ?? 0)))}</b>
        </div>
        {inv.split?.length ? (
          <div>
            <span>طريقة الدفع</span>
            <b>
              {[
                ...(inv.paid - inv.split.reduce((t, x) => t + x.amount, 0) > 0 ? [`${state.accounts[inv.cashAccountId]?.name ?? 'الصندوق'} ${m(inv.paid - inv.split.reduce((t, x) => t + x.amount, 0))}`] : []),
                // صندوق بعملة تانية: المبلغ اللي دخلو بعملته
                ...inv.split.map((x) => `${state.accounts[x.cashAccountId]?.name ?? 'صندوق'} ${x.boxCurrency && x.boxAmount ? money(state, x.boxAmount, x.boxCurrency) : m(x.amount)}`),
              ].join(' + ')}
            </b>
          </div>
        ) : null}
        {remaining > 0 && (
          <div className="rest">
            <span>الباقي</span>
            <b className="ltr">{m(remaining)}</b>
          </div>
        )}
        {profit && (showProfit ? (
          <div className={profit.profit < 0 ? 'loss' : 'gain'} onClick={() => setShowProfit(false)}>
            <span>{profit.profit < 0 ? 'خسارة هالفاتورة' : 'ربح هالفاتورة'}</span>
            <b className="ltr">{money(state, Math.abs(profit.profit))}</b>
          </div>
        ) : (
          <button type="button" className="ghost profit-show" onClick={() => setShowProfit(true)}>
            إظهار ربح الفاتورة
          </button>
        ))}
        {inv.dueDate && !inv.voidEntryId && <DueLine inv={inv} />}
        {inv.ref?.trim() && <p className="muted">رقم البرنامج: <b className="ltr">{inv.number}</b></p>}
        {inv.notes && <p className="muted">{inv.notes}</p>}
        {inv.extras && inv.extras.length > 0 && (
          <div className="extra-sum">
            <b>تكاليف إضافية دخلت بتكلفة المواد:</b>{' '}
            {inv.extras
              .map((x) => `${money(state, x.amount, inv.currency)}${x.memo ? ` (${x.memo})` : ''} — ${x.pay === 'cash' ? `من ${state.accounts[x.cashAccountId ?? '']?.name ?? 'الصندوق'}` : x.pay === 'supplier' ? 'على المورد' : `على ${state.parties[x.partyId ?? '']?.name ?? 'جهة تانية'}`}`)
              .join('، ')}
          </div>
        )}
      </section>

      {/* الورقة الحقيقية: مخفية عالشاشة (بتطلع بالمعاينة) وبتنطبع متل ما هي */}
      {preview ? (
        <div className="m-preview no-print" role="dialog">
          <div className="m-preview-bar">
            <button className="m-preview-close" onClick={() => setPreview(false)}>
              ✕ إغلاق
            </button>
            <span>{name}</span>
            <button className="primary" onClick={() => doPrint(false)}>
              <Icon name="printer" size={16} /> طباعة
            </button>
          </div>
          <FitPage>
            <div className="paper-preview m-paper">
              <InvoiceDocument inv={inv} />
            </div>
          </FitPage>
        </div>
      ) : (
        <div className="paper-preview m-doc-hidden">
          <InvoiceDocument inv={inv} />
        </div>
      )}
    </div>
  );
}

/** بتصغّر ورقة A4 (794px) لتساع عرض الشاشة، وكبسة عليها بتكبّرها للحجم الحقيقي. */
function FitPage({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(0);
  const [zoom, setZoom] = useState(false);
  const PAGE = 794;
  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(1, (window.innerWidth - 24) / PAGE));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    setHeight(el.offsetHeight);
    return () => ro.disconnect();
  }, []);
  const s = zoom ? 1 : scale;
  return (
    <div className="m-fit" onClick={() => setZoom((z) => !z)}>
      <div style={{ width: PAGE * s, height: height * s, margin: '0 auto', position: 'relative' }}>
        <div ref={inner} style={{ width: PAGE, transform: `scale(${s})`, transformOrigin: 'top right', position: 'absolute', top: 0, right: 0 }}>
          {children}
        </div>
      </div>
    </div>
  );
}

export function InvoiceDocument({ inv }: { inv: Invoice }) {
  const { state } = useCompany();
  const company = state.info!;
  // «اطبع بعملة تانية»: كل المبالغ المطبوعة بتتحوّل (الفاتورة نفسها ما بتتغيّر)
  const as = usePrintAs(inv.currency);
  const conv = printConv(state, inv, as);
  const cur = conv.cur;
  const print = company.print ?? {};
  const colOn = useDocColumns();
  const party = inv.partyId ? state.parties[inv.partyId] : null;
  const src = inv.source;
  const repair = src?.type === 'repair' ? state.repairs[src.id] : undefined;
  const vehicle = repair ? state.vehicles[repair.vehicleId] : undefined;
  const order = src?.type === 'order' ? state.orders[src.id] : undefined;
  const table = order?.tableId ? state.tables[order.tableId] : undefined;
  const m = (v: number) => money(state, conv.cv(v), cur);
  // الباقي والمقبوض هلق (مع السندات اللي انوزّعت عالفاتورة بعدين)
  const remaining = invoiceRemaining(state, inv);
  const paidNow = invoicePaidNow(state, inv);
  const usdRate = inv.currency === 'USD' ? null : findRate(state, 'USD', inv.date);
  const showUsd = print.showUsdEquivalent && inv.currency !== 'USD' && cur !== 'USD' && usdRate;
  const decimals = state.currencies[inv.currency]?.decimals ?? 2;
  const saleSide = inv.kind === 'sale' || inv.kind === 'sale_return';
  const moneyIn = inv.kind === 'sale' || inv.kind === 'purchase_return';
  // فاتورة عن طريق مسوّق: الزبون بيشوف الإجمالي بس (بدون حساب سابق ولا مقبوض ولا باقي ولا ختم مدفوعة/دين)
  const viaMarketer = inv.kind === 'sale' && !!inv.marketerId;
  const account = viaMarketer ? null : partyAccountRows(state, inv, conv);
  // سعر المستهلك لكل سطر (فاتورة المبيع، إذا تفعّل من إعدادات الطباعة)
  const consumer = print.showConsumerPrice && inv.kind === 'sale' ? inv.lines.map((l) => consumerPrice(state, inv, l)) : [];
  // صور المواد بالفاتورة (لازم تكون صور المواد مفعّلة بالإعدادات + خيار الطباعة)
  const showImages = !!company.itemImages && !!print.showItemImages;

  const refs: ReactNode[] = [];
  if (vehicle) {
    refs.push(
      <>
        {vehicle.kind === 'device' ? 'الجهاز: ' : 'السيارة: '}
        <strong>
          {vehicle.make} {vehicle.model} {vehicle.year ?? ''} {vehicle.plate ? `— ${vehicle.plate}` : ''}
        </strong>
        {repair?.odometer ? ` · العداد: ${repair.odometer.toLocaleString('en')} كم` : ''}
      </>,
    );
  }
  const shipment = src?.type === 'shipment' ? state.shipments?.[src.id] : undefined;
  if (shipment) {
    const row = (label: string, v?: string | number) => (v ? <>{label}: <strong>{v}</strong></> : null);
    for (const r of [
      row('اسم السائق', shipment.driver),
      row('رقم السيارة', shipment.plate),
      row('رقم البراد', shipment.trailer),
      shipment.driverPhone ? <>رقم السائق: <strong className="ltr">{shipment.driverPhone}</strong></> : null,
      row('من', shipment.origin),
      row('الوجهة', shipment.destination),
      row('المعبر', shipment.border),
      row('نوع البضاعة', shipment.goods ? `${shipment.goods}${shipment.refrigerated ? ' (مبرّد)' : ''}` : ''),
      row('عدد الطرود', shipment.packages),
      row('الوزن', shipment.weight ? `${shipment.weight} كغ` : ''),
      row('رقم البيان', shipment.declaration),
      row('رقم الحاوية', shipment.container),
    ])
      if (r) refs.push(r);
  }
  if (order) refs.push(`طلب رقم ${order.number}${table ? ` · ${table.name}` : order.type === 'takeaway' ? ' · سفري' : order.type === 'delivery' ? ' · توصيل' : ''}`);

  const model: DocModel = {
    title: docTitle(state, inv),
    number: invoiceNo(inv),
    meta: [
      { label: 'التاريخ', value: <span className="ltr">{dateText(inv.date)}</span> },
      ...(inv.salesman ? [{ label: 'المندوب', value: inv.salesman }] : []),
      ...(inv.dueDate ? [{ label: 'تاريخ الاستحقاق', value: <span className="ltr">{dateText(inv.dueDate)}</span> }] : []),
      ...(cur !== company.baseCurrency ? [{ label: 'العملة', value: state.currencies[cur]?.nameAr ?? cur }] : []),
    ],
    party: {
      label: saleSide ? 'السيد/ة' : 'المورد',
      name: party?.name ?? (saleSide ? 'زبون نقدي' : 'مورد نقدي'),
      ...(party?.phone ? { phone: party.phone } : {}),
      ...(party?.address ? { address: party.address } : {}),
      ...((inv.vatNumber ?? party?.vatNumber) ? { vatNumber: inv.vatNumber ?? party!.vatNumber! } : {}),
    },
    refs,
    lines: inv.lines.map((l, i) => {
      const item = l.itemId ? state.items[l.itemId] : null;
      const sub: ReactNode[] = [];
      if (item?.partNumber && !colOn('partNumber')) sub.push(<span className="mono">{item.partNumber}</span>);
      if (l.batches?.some((b) => b.batch)) sub.push(`الدفعة: ${l.batches.map((b) => `${b.batch}${b.expiry ? ` (${dateText(b.expiry)})` : ''}`).join('، ')}`);
      if (l.serials?.length) sub.push(<span className="mono">{l.serials.join(' · ')}</span>);
      if (item?.warrantyMonths && inv.kind === 'sale') sub.push(`كفالة ${item.warrantyMonths} شهراً`);
      if (l.weighing) sub.push(weighingText(l.weighing, l.unit ?? item?.unit ?? 'كغ'));
      if (l.attributes && !company.print?.hideAttributes) sub.push(attributesText(l.attributes));
      if (l.note) sub.push(l.note);
      if (l.costParts) {
        const cp = l.costParts;
        const pm = (v: number) => plainMoney(state, conv.cv(v), cur);
        sub.push(
          <span className="cost-line">
            {[['معمل', cp.factory], ['شحن', cp.shipping], ['ضريبة', cp.tax], ['جمارك', cp.customs], ...(cp.other ? [['مصاريف', cp.other]] : [])].map(([k, v], i) => (
              <span key={k as string}>{i > 0 ? '+ ' : ''}{k} {pm(v as number)} </span>
            ))}
            <span>= الكلفة الكاملة {pm(l.price)}</span>
          </span>,
        );
      }
      return {
        description: l.description,
        sub,
        qty: `${qtyText(l.qty)} ${l.unit ?? item?.unit ?? ''}`,
        price: m(l.price),
        total: m(lineAmount(l)),
        ...(l.discount > 0 ? { discount: m(l.discount) } : {}),
        ...(consumer[i] ? { consumer: m(consumer[i]!) } : {}),
        ...(showImages && item?.image ? { image: item.image } : {}),
        cols: itemColumns(item, l.unit),
      };
    }),
    totals: [
      { label: 'مجموع الكمية', value: qtyTotalText(inv.lines.map((l) => ({ qty: l.qty, unit: l.unit ?? (l.itemId ? state.items[l.itemId]?.unit : undefined) }))) },
      { label: 'المجموع', value: m(inv.subtotal) },
      ...(inv.discount > 0 ? [{ label: 'الخصم', value: m(inv.discount) }] : []),
      ...inv.taxLines.map((t) => ({ label: state.taxes[t.taxId]?.name ?? 'ضريبة', value: m(t.amount) })),
    ],
    grand: { label: 'الإجمالي', value: m(inv.total) },
    after: [
      // تكاليف الشراء الإضافية (نقل، جمركة...) ما بتدخل بالإجمالي بس دخلت بتكلفة المواد: منبيّنها حتى ما تضيع
      ...(inv.extras?.length ? [{ label: `تكاليف إضافية${inv.extras.some((x) => x.memo) ? ` (${inv.extras.map((x) => x.memo).filter(Boolean).join('، ')})` : ''}`, value: m(inv.extras.reduce((t, x) => t + x.amount, 0)) }] : []),
      ...(viaMarketer
        ? []
        : [
            ...(account?.before ?? []),
            // المدفوع كله مع الفاتورة: إذا دفع أكتر من قيمتها، الزيادة نزلت من حسابه القديم وبتبيّن هون
            { label: moneyIn ? 'المقبوض' : 'المدفوع', value: m(Math.max(inv.paid + (invoicePartyBalance(state, inv)?.extraPaid ?? 0), paidNow)) },
            ...(account ? account.after : []),
            // الباقي من هالفاتورة هلق (بعد السندات اللي انوزّعت عليها)؛ مع الحساب السابق بيبيّن بس إذا انقبض شي بعدين
            ...(remaining > 0 && (!account || paidNow > inv.paid) ? [{ label: account ? 'الباقي من الفاتورة' : 'الباقي', value: m(remaining) }] : []),
          ]),
      // المحوّلة بتنطبع كأنها فاتورة بهالعملة (بدون سطر سعر الصرف)
      ...(inv.currency !== company.baseCurrency && !conv.on && !print.hideRate ? [{ label: 'سعر الصرف', value: rateLine(state, inv.currency, inv.rate) }] : []),
      ...(showUsd ? [{ label: 'المقابل بالدولار', value: money(state, Math.round(((inv.total * inv.rate) / usdRate) * 10 ** (2 - decimals)), 'USD') }] : []),
    ],
    ...(print.showAmountInWords !== false ? { words: amountInWords(conv.cv(inv.total), cur, displayDecimals(state, cur)) } : {}),
    ...(inv.notes && !shipment ? { notes: inv.notes } : shipment?.notes ? { notes: shipment.notes } : {}),
    // الختم حسب الوضع هلق: إذا انقبض الباقي بعدين بيصير «مدفوعة»
    stamp: inv.voidEntryId ? 'void' : viaMarketer ? null : invoiceStamp(state, inv),
    qrText: [company.name, `${INVOICE_KIND_NAMES[inv.kind]} رقم ${invoiceNo(inv)}`, dateText(inv.date), `الإجمالي: ${m(inv.total)}`, party ? party.name : ''].filter(Boolean).join('\n'),
  };
  // نسخة الطابعة الحرارية: أرقام بدون رمز العملة حتى تساع الأعمدة، وتفاصيل الطلب (طاولة، كابتن...) إذا الفاتورة من مطعم
  const plain = (v: number) => plainMoney(state, conv.cv(v), cur);
  const created = new Date(inv.createdAt);
  const receipt: ReceiptData = {
    title: docTitle(state, inv),
    number: invoiceNo(inv),
    date: dateText(inv.date),
    time: Number.isNaN(created.getTime()) ? '' : created.toLocaleString('en-GB'),
    ...(table ? { table: table.name } : {}),
    ...(order && !table ? { orderType: order.type === 'delivery' ? 'توصيل' : 'سفري' } : {}),
    ...(order ? { orderNo: order.number } : {}),
    ...(order?.waiter ? { captain: order.waiter } : {}),
    ...(order?.guests ? { guests: order.guests } : {}),
    ...(state.users[inv.createdBy] ? { cashier: state.users[inv.createdBy]!.displayName } : {}),
    ...(party ? { customer: party.name } : {}),
    ...((inv.vatNumber ?? party?.vatNumber) ? { customerVat: inv.vatNumber ?? party!.vatNumber! } : {}),
    // خصم السطر ما إلو عمود بالحراري، فبينكتب تحت الصنف (بينطفى من تصميم الإيصال)
    lines: inv.lines.map((l, i) => ({ name: l.description, sub: model.lines[i]!.sub!, ...(l.discount ? { discount: plain(l.discount) } : {}), ...(l.itemId && state.items[l.itemId]?.code ? { code: state.items[l.itemId]!.code } : {}), qty: qtyText(l.qty), price: plain(l.price), total: plain(lineAmount(l)), ...(consumer[i] ? { consumer: plain(consumer[i]!) } : {}) })),
    totals: model.totals,
    grand: { label: 'الصافي', value: m(inv.total) },
    after: model.after!,
    ...(inv.notes || inv.dueDate ? { note: [inv.dueDate ? `الاستحقاق: ${dateText(inv.dueDate)}` : '', !order ? inv.notes ?? '' : ''].filter(Boolean).join(' — ') } : {}),
    ...(model.words ? { words: model.words } : {}),
    qrText: model.qrText!,
  };
  return (
    <>
      <CommercialDoc model={model} className="has-thermal" />
      <ThermalReceipt data={receipt} />
    </>
  );
}

/** سعر المستهلك لسطر (بعملة الفاتورة، لوحدة السطر): من بطاقة المادة، وإلا سعر الفاتورة + ربح المحل (إذا محدد)، وإلا سعر المفرق. */
export function consumerPrice(state: CompanyState, inv: Invoice, l: InvoiceLine): number | null {
  const item = l.itemId ? state.items[l.itemId] : null;
  if (!item || item.kind === 'service') return null;
  const rates = fxRates(state, inv.date);
  if (item.consumerPrice !== undefined) {
    const factor = item.units?.find((u) => u.name === l.unit)?.factor ?? 1;
    const v = convertPrice(state, Math.round(roundPrice(item.consumerPrice * factor) * PRICE_SCALE), item.priceCurrency, inv.currency, rates);
    return v === null || v <= 0 ? null : Math.round(v / PRICE_SCALE);
  }
  const markup = state.info?.print?.consumerMarkup;
  if (markup && markup > 0 && l.qty > 0) {
    const net = (l.price * l.qty - (l.discount ?? 0)) / l.qty;
    const v = Math.round(net * (1 + markup / 100));
    return v > 0 ? v : null;
  }
  const t = itemPrice(state, item, { ...(l.unit ? { unit: l.unit } : {}), currency: inv.currency, date: inv.date, list: 'retail', rates });
  const v = t ? Math.round(parsePrice(state, t, inv.currency)) : 0;
  return v > 0 ? v : null;
}

/**
 * الحساب السابق للزبون أو المورد على الفاتورة: «حساب سابق» و«الإجمالي مع السابق» قبل المقبوض،
 * و«الباقي بذمته» بعده. بيظهر بس إذا كان عليه أو إله شي قبل الفاتورة (ومنطفّيه من الإعدادات).
 */
export function partyAccountRows(state: CompanyState, inv: Invoice, conv?: PrintConv): { before: { label: string; value: string }[]; after: { label: string; value: string }[] } | null {
  if (state.info!.print?.showPreviousBalance === false || inv.voidEntryId) return null;
  const bal = invoicePartyBalance(state, inv);
  if (!bal || bal.previous === 0) return null;
  // كسور صغيرة (أقل من 5 سنت) من تقريب دفعة قبل: ما منطبعها «حساب سابق» حتى ما تحيّر الزبون
  const dec = state.currencies[inv.currency]?.decimals ?? 0;
  if (dec >= 2 && Math.abs(bal.previous) < 5 * 10 ** (dec - 2)) return null;
  const m = (v: number) => (conv?.on ? money(state, conv.cv(v), conv.cur) : money(state, v, inv.currency));
  const sale = inv.kind === 'sale' || inv.kind === 'sale_return';
  const s = sale ? 1 : -1; // موجب = بالاتجاه الطبيعي: الزبون مديون إلنا، أو نحنا مديونين للمورد
  const prev = s * bal.previous;
  const after = s * bal.after;
  let nowRaw = 0;
  for (const e of state.entries) for (const l of e.lines) if (l.partyId === inv.partyId && l.currency === inv.currency) nowRaw += l.debit - l.credit;
  const now = Object.keys(bal.others).length || bal.others.length ? after : s * nowRaw;
  const adds = inv.kind === 'sale' || inv.kind === 'purchase';
  return {
    before: [
      { label: prev > 0 ? 'حساب سابق' : sale ? 'رصيد سابق إله' : 'رصيد سابق إلنا', value: m(Math.abs(prev)) },
      // دين بعملة تانية (فاتورة قديمة بالدولار مثلاً): انحسب محوّل بسعر اليوم، ومنكتب أصله
      ...(bal.others.length
        ? [{ label: 'منه بعملة تانية', value: bal.others.map((o) => money(state, Math.abs(o.amount), o.currency) + (s * o.amount < 0 ? ' (إله)' : '')).join(' + ') }]
        : []),
      ...(adds && prev > 0 ? [{ label: 'الإجمالي مع الحساب السابق', value: m(prev + inv.total) }] : []),
    ],
    // بعد الفاتورة صار في دفعات أو مرتجعات: الرصيد وقت الفاتورة صار قديم ومتناقض مع «المقبوض» (تقرير 2.0.14)،
    // فمنكتب الحساب كلّه هلق بدالو
    after: [now === after ? { label: after >= 0 ? (sale ? 'الباقي بذمته' : 'الباقي علينا') : sale ? 'رصيد إله عندنا' : 'رصيد إلنا عنده', value: m(Math.abs(after)) } : { label: now >= 0 ? (sale ? 'حسابه كلّه هلق' : 'حسابنا كلّه هلق') : sale ? 'رصيد إله عندنا هلق' : 'رصيد إلنا عنده هلق', value: m(Math.abs(now)) }],
  };
}

/** نص مختصر للفاتورة يُرسل للزبون برسالة. */
export function invoiceText(state: CompanyState, inv: Invoice): string {
  // نفس «اطبع بـ» تبع الفاتورة المطبوعة
  const conv = printConv(state, inv, printAsFor(inv.currency));
  const m = (v: number) => money(state, conv.cv(v), conv.cur);
  const party = inv.partyId ? state.parties[inv.partyId] : null;
  const lines = inv.lines.map((l) => `• ${l.description} × ${qtyText(l.qty)} = ${m(lineAmount(l))}`);
  return [
    `*${state.info!.name}*`,
    `${INVOICE_KIND_NAMES[inv.kind]} رقم ${invoiceNo(inv)} — ${dateText(inv.date)}`,
    party ? `السيد/ة: ${party.name}` : '',
    '',
    ...lines,
    '',
    inv.discount ? `الخصم: ${m(inv.discount)}` : '',
    `*الإجمالي: ${m(inv.total)}*`,
    ...(inv.kind === 'sale' && inv.marketerId
      ? [] // فاتورة مسوّق: الإجمالي بس
      : [
          inv.total - inv.paid > 0 ? `المدفوع: ${m(inv.paid)} — الباقي: ${m(inv.total - inv.paid)}` : 'مدفوعة بالكامل',
          ...((acc) => (acc ? [...acc.before, ...acc.after].map((r) => `${r.label}: ${r.value}`) : []))(partyAccountRows(state, inv)),
        ]),
    '',
    state.info!.print?.footer || 'شكراً لتعاملكم معنا',
  ]
    .filter((x, i, a) => x !== '' || (a[i - 1] !== '' && i > 0))
    .join('\n');
}

/** سطر تاريخ الاستحقاق بشاشة الفاتورة: أحمر إذا فات ولسا عليها باقي. */
function DueLine({ inv }: { inv: Invoice }) {
  const { state } = useCompany();
  const rest = invoiceRemaining(state, inv);
  const open = rest > 0;
  const late = open && inv.dueDate! < today();
  return (
    <p className={late ? 'due-late' : 'muted'}>
      تاريخ الاستحقاق: <b className="ltr">{dateText(inv.dueDate)}</b>
      {late ? ` — مستحقة وعليها ${money(state, rest, inv.currency)}` : !open ? ' — مسدّدة' : ''}
    </p>
  );
}

/** ربح الفاتورة: مخفي افتراضياً، وزر «إظهار» / «إخفاء» لكل فاتورة. */
function ProfitToggle({ inv }: { inv: Invoice }) {
  const { state } = useCompany();
  const [show, setShow] = useState(false);
  if (!show)
    return (
      <div className="no-print profit-toggle">
        <button type="button" className="ghost" onClick={() => setShow(true)}>
          إظهار ربح الفاتورة
        </button>
      </div>
    );
  const p = invoiceProfit(state, inv);
  return (
    <div className={`profit-box no-print ${p.profit < 0 ? 'loss' : ''}`} style={{ maxWidth: 420 }}>
      <span>{p.profit < 0 ? 'خسارة هالفاتورة' : 'ربح هالفاتورة'}</span>
      <strong>{money(state, Math.abs(p.profit))}</strong>
      {p.revenue > 0 && <small>{Math.round((p.profit / p.revenue) * 100)}% · المبيع بدون الضريبة {money(state, p.revenue)} · التكلفة {money(state, p.cost)} · قبل المصاريف</small>}
      <button type="button" className="link" onClick={() => setShow(false)}>
        إخفاء
      </button>
    </div>
  );
}
