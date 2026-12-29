import qrcode from 'qrcode-generator';
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import type { PrintSettings } from '../../../core';
import { qrLinkTarget, whatsappNumber } from '../../../core';
import { useCompany } from '../api';
import { DOC_COLUMNS, useDocColumns, type DocColumn } from './columns';

// قالب موحّد لكل المستندات التجارية (فاتورة، مرتجع، عرض سعر...) بثلاثة تصاميم:
// عصري (ألوان الشركة)، كلاسيكي (جداول بإطارات)، وبسيط (أبيض وأسود). الطابعات الحرارية تأخذ نسخة مضغوطة تلقائياً.

export type DocTemplate = 'modern' | 'classic' | 'minimal';
export type DocStamp = 'paid' | 'partial' | 'credit' | 'void' | 'quote' | 'draft' | null;

export interface DocLine {
  description: ReactNode;
  sub?: ReactNode[];
  qty: string;
  price: string;
  total: string;
  discount?: string;
  /** سعر المستهلك (عمود إضافي إذا موجود بأي سطر) */
  consumer?: string;
  /** صورة المادة (عمود إضافي إذا تفعّل بإعدادات الطباعة) */
  image?: string;
  /** قيم الأعمدة الإضافية (الرمز، رقم القطعة...) بتنطبع إذا انختارت من «أعمدة الطباعة» */
  cols?: Partial<Record<DocColumn, string>>;
}

export interface DocModel {
  title: string;
  number: number | string;
  meta: { label: string; value: ReactNode }[]; // التاريخ، صالح حتى، المندوب...
  party?: { label: string; name: string; phone?: string; address?: string; vatNumber?: string };
  refs?: ReactNode[]; // سيارة، طلب، طاولة...
  lines: DocLine[];
  totals: { label: string; value: string; muted?: boolean }[];
  grand: { label: string; value: string };
  after?: { label: string; value: string }[]; // المقبوض، الباقي، سعر الصرف
  words?: string;
  notes?: string;
  stamp: DocStamp;
  qrText?: string;
  signatures?: [string, string];
}

const STAMP_TEXT: Record<Exclude<DocStamp, null>, string> = { paid: 'مدفوعة', partial: 'مدفوعة جزئياً', credit: 'آجل', void: 'ملغاة', quote: 'عرض سعر', draft: 'مسودة' };

export function Qr({ text, size = 104 }: { text: string; size?: number }) {
  const qr = qrcode(0, 'M');
  qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8']!;
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c},${r}h1v1h-1z`;
  return (
    <svg className="doc-qr" width={size} height={size} viewBox={`-2 -2 ${n + 4} ${n + 4}`} shapeRendering="crispEdges">
      <rect x={-2} y={-2} width={n + 4} height={n + 4} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

/**
 * نفس الـQR بس صورة PNG (canvas): في جوالات أندرويد قديمة الـSVG الكبير ما بينرسم وبيطلع مربع أبيض فاضي.
 * للشاشات اللي لازم ينمسح منها (الاتصال عن بعد).
 */
export function QrImage({ text, size = 180 }: { text: string; size?: number }) {
  const src = useMemo(() => {
    try {
      const qr = qrcode(0, 'M');
      qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8']!;
      qr.addData(text, 'Byte');
      qr.make();
      const n = qr.getModuleCount();
      const scale = Math.max(4, Math.ceil((size * 2) / (n + 4)));
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = (n + 4) * scale;
      const g = canvas.getContext('2d');
      if (!g) return null;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = '#000';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + 2) * scale, (r + 2) * scale, scale, scale);
      return canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }, [text, size]);
  if (!src) return <Qr text={text} size={size} />;
  return <img className="doc-qr" src={src} width={size} height={size} alt="QR" style={{ imageRendering: 'pixelated' }} />;
}

/** رموز QR الإضافية (واتساب، شام كاش، محفظة...) بعد تنظيفها: الفاضي بيتشال، والرقم بيصير رابط واتساب. */
export function extraQrs(p: PrintSettings): { text: string; label: string }[] {
  return (p.extraQrs ?? [])
    .map((q) => {
      const v = (q.value ?? '').trim();
      // «نص» (رقم محفظة شام كاش، IBAN...) بينكتب بالـQR متل ما هو؛ واتساب ورابط بيصيروا روابط
      const text = !v ? '' : q.kind === 'text' ? v : q.kind === 'whatsapp' ? (whatsappNumber(v) ? `https://wa.me/${whatsappNumber(v)}` : '') : (qrLinkTarget(v) ?? '');
      return { text, label: (q.label ?? '').trim() };
    })
    // نفس الرمز مرتين (مكرر، أو نفس رابط الـQR الأساسي): بينطبع مرة وحدة
    .filter((q, i, all) => q.text && q.text !== qrLinkTarget(p.qrLink) && all.findIndex((x) => x.text === q.text) === i)
    .slice(0, 4);
}

export function CommercialDoc({ model, className, preview }: { model: DocModel; className?: string; preview?: PrintSettings }) {
  const { state } = useCompany();
  const c = state.info!;
  const p = preview ?? c.print ?? {};
  const template: DocTemplate = p.template ?? 'modern';
  const color = p.color ?? '#0f6e5c';
  const style = { ['--doc-color' as string]: color } as CSSProperties;
  const qrText = qrLinkTarget(p.qrLink) ?? model.qrText;
  const showQr = p.showQr !== false && !!qrText;
  const showStamp = p.showStamp !== false && model.stamp;
  const colOn = useDocColumns();
  const consumerCol = colOn('consumer') && model.lines.some((l) => l.consumer);
  const imageCol = colOn('image') && model.lines.some((l) => l.image);
  // الأعمدة الإضافية: بس اللي انختارت وإلها قيمة بسطر واحد عالأقل
  const extraCols = DOC_COLUMNS.filter((c) => c.extra && c.key !== 'discount' && colOn(c.key) && model.lines.some((l) => l.cols?.[c.key]));
  const discountCol = colOn('discount') && model.lines.some((l) => l.discount);
  const qtyCol = colOn('qty');
  const priceCol = colOn('price');
  const totalCol = colOn('total');
  const details = colOn('details');
  const signatures = model.signatures ?? (p.showSignatures ? (['توقيع المستلم', 'توقيع المحاسب'] as [string, string]) : undefined);
  // فاتورة فيها بنود كتير (26 مثلاً): مضغوطة لحالها حتى تساع بصفحة وحدة، إلا إذا مطفية من الإعدادات
  const compact = p.compactLines === true || (p.compactLines !== false && model.lines.length > 14);
  const totals = p.hideQtyTotal ? model.totals.filter((t) => t.label !== 'مجموع الكمية') : model.totals;

  return (
    <div className={`print-area invoice-doc doc-${template} ${compact ? 'doc-compact' : ''} ${p.hideLineDetails ? 'doc-nodetails' : ''} ${className ?? ''}`} style={style}>
      <header className="doc-head">
        <div className="doc-brand">
          {p.logo && <img src={p.logo} alt="" className="doc-logo" />}
          <div>
            <h1>{c.name}</h1>
            {p.header && <div className="doc-tagline">{p.header}</div>}
            <div className="doc-contact">
              {c.address && <span>{c.address}</span>}
              {c.phone && <span className="ltr">{c.phone}</span>}
              {c.vatNumber && <span>الرقم الضريبي: <span className="ltr">{c.vatNumber}</span></span>}
              {c.taxNumber && <span>السجل التجاري: <span className="ltr">{c.taxNumber}</span></span>}
            </div>
          </div>
        </div>
        <div className="doc-titlebox">
          {model.title && <h2>{model.title}</h2>}
          <div className="doc-number">
            رقم <b className="ltr">{model.number}</b>
          </div>
        </div>
      </header>

      <section className="doc-info">
        {model.party && (
          <div className="doc-card party">
            <span className="doc-label">{model.party.label}</span>
            <strong>{model.party.name}</strong>
            {model.party.phone && <span className="ltr">{model.party.phone}</span>}
            {model.party.address && <span>{model.party.address}</span>}
            {model.party.vatNumber && <span>الرقم الضريبي: <span className="ltr">{model.party.vatNumber}</span></span>}
          </div>
        )}
        {model.meta.map((m, i) => (
          <div className="doc-card" key={i}>
            <span className="doc-label">{m.label}</span>
            <strong>{m.value}</strong>
          </div>
        ))}
        {/* الختم بالخانة الفاضية جنب التاريخ (مكانه ثابت مهما كان طول الترويسة، وما بيغطّي الجدول) */}
        {showStamp && model.stamp !== 'void' && <div className={`doc-stamp in-info ${model.stamp}`}>{STAMP_TEXT[model.stamp!]}</div>}
      </section>
      {model.refs && model.refs.length > 0 && (
        <div className="doc-refs">
          {model.refs.map((r, i) => (
            <div key={i}>{r}</div>
          ))}
        </div>
      )}

      <table className="doc-lines">
        <thead>
          <tr>
            <th className="n">#</th>
            {imageCol && <th className="doc-img-col">صورة</th>}
            {extraCols.filter((c) => c.key === 'code').map((c) => <th key={c.key}>{c.label}</th>)}
            <th>البيان</th>
            {extraCols.filter((c) => c.key !== 'code').map((c) => <th key={c.key}>{c.label}</th>)}
            {qtyCol && <th>الكمية</th>}
            {priceCol && <th>السعر</th>}
            {discountCol && <th>الخصم</th>}
            {consumerCol && <th>سعر المستهلك</th>}
            {totalCol && <th>المجموع</th>}
          </tr>
        </thead>
        <tbody>
          {model.lines.map((l, i) => (
            <tr key={i}>
              <td className="n">{i + 1}</td>
              {imageCol && <td className="doc-img-col">{l.image && <img className="doc-line-img" src={l.image} alt="" />}</td>}
              {extraCols.filter((c) => c.key === 'code').map((c) => <td key={c.key} className="nowrap mono">{l.cols?.[c.key] ?? ''}</td>)}
              <td>
                {l.description}
                {details &&
                  l.sub?.map((s, j) => (
                    <div className="doc-sub" key={j}>
                      {s}
                    </div>
                  ))}
              </td>
              {extraCols.filter((c) => c.key !== 'code').map((c) => <td key={c.key} className={`nowrap ${c.key === 'partNumber' || c.key === 'barcode' ? 'mono' : ''}`}>{l.cols?.[c.key] ?? ''}</td>)}
              {qtyCol && <td className="nowrap">{l.qty}</td>}
              {priceCol && <td className="nowrap">{l.price}</td>}
              {discountCol && <td className="nowrap">{l.discount ?? ''}</td>}
              {consumerCol && <td className="nowrap doc-consumer">{l.consumer ?? ''}</td>}
              {totalCol && (
                <td className="nowrap">
                  {l.total}
                  {l.discount && !discountCol && <div className="doc-sub">خصم {l.discount}</div>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      <section className="doc-bottom">
        <div className="doc-side">
          {showQr && (
            <div className="doc-qr-box">
              <Qr text={qrText!} />
              {p.qrLink?.trim() && p.qrCaption?.trim() && <small>{p.qrCaption}</small>}
            </div>
          )}
          {extraQrs(p).map((q, i) => (
            <div key={i} className="doc-qr-box">
              <Qr text={q.text} />
              {q.label && <small>{q.label}</small>}
            </div>
          ))}
          <div>
            {model.words && <p className="doc-words">{model.words}</p>}
            {model.notes && <p className="doc-notes">{model.notes}</p>}
          </div>
        </div>
        <div className="doc-totals">
          {totals.map((t, i) => (
            <div key={i} className={t.muted ? 'muted' : ''}>
              <span>{t.label}</span>
              <strong>{t.value}</strong>
            </div>
          ))}
          <div className="grand">
            <span>{model.grand.label}</span>
            <strong>{model.grand.value}</strong>
          </div>
          {model.after?.map((t, i) => (
            <div key={i} className="after">
              <span>{t.label}</span>
              <strong>{t.value}</strong>
            </div>
          ))}
        </div>
      </section>

      {showStamp && model.stamp === 'void' && <div className={`doc-stamp ${model.stamp}`}>{STAMP_TEXT[model.stamp!]}</div>}
      {p.terms && <div className={`doc-terms${p.terms.trim().split('\n').length > 3 || p.terms.length > 260 ? ' long' : ''}`}>{p.terms}</div>}
      {signatures && (
        <div className="doc-signatures">
          <span>{signatures[0]}</span>
          <span>{signatures[1]}</span>
        </div>
      )}
      <footer className="doc-foot">{p.footer || 'شكراً لتعاملكم معنا'}</footer>
    </div>
  );
}

/** فاتورة تجريبية لمعاينة التصميم في الإعدادات. */
/** فاتورة تجريبية للمعاينة: بأسماء مواد المحل نفسه إذا في (كانت «زيت محرك» لكل الأنشطة). */
export function sampleModel(currencySymbol: string, names: string[] = []): DocModel {
  const f = (n: number) => `${n.toLocaleString('en', { minimumFractionDigits: 2 })} ${currencySymbol}`;
  return {
    title: 'فاتورة مبيع',
    number: 128,
    meta: [{ label: 'التاريخ', value: <span className="ltr">11/10/2026</span> }],
    party: { label: 'السيد/ة', name: 'أبو خالد', phone: '0933 111 222' },
    lines: [
      { description: names[0] ?? 'مادة أولى', qty: '2', price: f(3500), total: f(7000) },
      { description: names[1] ?? 'مادة تانية', qty: '1', price: f(750), total: f(750) },
      { description: names[2] ?? 'خدمة', qty: '1', price: f(500), total: f(500) },
    ],
    totals: [{ label: 'المجموع', value: f(8250) }],
    grand: { label: 'الإجمالي', value: f(8250) },
    after: [{ label: 'المقبوض', value: f(8250) }],
    words: 'فقط ثمانية آلاف ومئتان وخمسون ليرة سورية لا غير',
    stamp: 'paid',
    qrText: 'وزن — فاتورة تجريبية',
  };
}
