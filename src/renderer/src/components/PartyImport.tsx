import { useState } from 'react';
import type { CompanyState, Party } from '../../../core';
import type { PartyImportRow } from '../../../core/ledger';
import { api, cleanNumber, parseAmount, today, useCompany } from '../api';
import { Field, Modal } from './ui';

// استيراد العملاء والموردين من Excel: نفس أعمدة التصدير، أو أعمدة برامج تانية (الاسم، الموبايل، الرصيد، مدين/دائن...)
const COLS: Record<string, string[]> = {
  name: ['الاسم', 'اسم العميل', 'اسم الزبون', 'اسم المورد', 'العميل', 'الزبون', 'المورد', 'اسم الحساب', 'الحساب', 'name'],
  kind: ['النوع', 'نوع الحساب', 'الصفة', 'type'],
  phone: ['الهاتف', 'الموبايل', 'الجوال', 'رقم الهاتف', 'رقم الموبايل', 'رقم الجوال', 'التلفون', 'هاتف', 'phone', 'mobile'],
  address: ['العنوان', 'المنطقة', 'المدينة', 'address'],
  notes: ['ملاحظات', 'الملاحظات', 'notes'],
  vat: ['الرقم الضريبي', 'رقم ضريبي'],
  balance: ['الرصيد (موجب = عليه)', 'الرصيد', 'الرصيد الحالي', 'رصيد', 'المبلغ', 'الدين', 'balance'],
  debit: ['مدين', 'عليه', 'المدين', 'لنا'],
  credit: ['دائن', 'إلو', 'الدائن', 'له', 'علينا'],
  currency: ['العملة', 'عملة الرصيد', 'currency'],
};

const key = (t: string) => t.trim().replace(/\s+/g, ' ').replace(/[أإآ]/g, 'ا').toLowerCase();

function col(r: Record<string, string | number>, field: string): string {
  const byKey = new Map(Object.keys(r).map((k) => [key(k), k]));
  for (const n of COLS[field]!) {
    const k = byKey.get(key(n));
    if (k !== undefined && String(r[k] ?? '').trim() !== '') return String(r[k]).trim();
  }
  return '';
}

function kindOf(t: string): Party['kind'] | undefined {
  const k = key(t);
  if (!k) return undefined;
  if (/(عميل|زبون).*(مورد)|(مورد).*(عميل|زبون)|both/.test(k)) return 'both';
  if (/مورد|supplier|vendor/.test(k)) return 'supplier';
  if (/عميل|زبون|customer|client/.test(k)) return 'customer';
  return undefined;
}

function currencyOf(state: CompanyState, t: string): string | undefined {
  const k = key(t);
  if (!k) return undefined;
  for (const c of Object.values(state.currencies)) {
    if ([c.code, c.symbol, c.nameAr].some((x) => x && key(x) === k)) return c.code;
  }
  if (/دولار|usd|\$/.test(k)) return state.currencies.USD ? 'USD' : undefined;
  if (/ليره|ليرة|syp|ل\.س/.test(k)) return state.currencies.SYP ? 'SYP' : undefined;
  if (/تركي|try|tl/.test(k)) return state.currencies.TRY ? 'TRY' : undefined;
  return undefined;
}

export interface PartyParse {
  rows: PartyImportRow[];
  errors: string[];
}

/** أسطر Excel ← أسطر جاهزة للاستيراد (المبالغ بأصغر وحدة). */
export function parsePartyRows(state: CompanyState, raw: Record<string, string | number>[]): PartyParse {
  const base = state.info!.baseCurrency;
  const rows: PartyImportRow[] = [];
  const errors: string[] = [];
  raw.forEach((r, i) => {
    const name = col(r, 'name');
    if (!name) return;
    const curText = col(r, 'currency');
    const currency = curText ? currencyOf(state, curText) : base;
    if (!currency) {
      errors.push(`السطر ${i + 2} (${name}): ما عرفنا العملة «${curText}»`);
      return;
    }
    const num = (t: string) => {
      const c = cleanNumber(t).replace(/[^\d.-]/g, '');
      return c && !Number.isNaN(Number(c)) ? c : '';
    };
    let balance = 0;
    const b = num(col(r, 'balance'));
    if (b) balance = (b.startsWith('-') ? -1 : 1) * parseAmount(state, b.replace('-', ''), currency);
    else {
      const dr = num(col(r, 'debit'));
      const cr = num(col(r, 'credit'));
      balance = (dr ? parseAmount(state, dr.replace('-', ''), currency) : 0) - (cr ? parseAmount(state, cr.replace('-', ''), currency) : 0);
    }
    rows.push({
      name,
      ...(kindOf(col(r, 'kind')) ? { kind: kindOf(col(r, 'kind')) } : {}),
      ...(col(r, 'phone') ? { phone: col(r, 'phone') } : {}),
      ...(col(r, 'address') ? { address: col(r, 'address') } : {}),
      ...(col(r, 'notes') ? { notes: col(r, 'notes') } : {}),
      ...(col(r, 'vat') ? { vatNumber: col(r, 'vat') } : {}),
      ...(balance ? { balance, currency } : {}),
    });
  });
  return { rows, errors };
}

/** زر «استيراد من Excel» بشاشة العملاء والموردين + نافذة المراجعة. */
export function PartyImportButton() {
  const { state, call, notify } = useCompany();
  const [parsed, setParsed] = useState<(PartyParse & { file: string }) | null>(null);
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);

  const pick = async () => {
    try {
      const raw = await api.importExcel();
      if (!raw) return;
      const p = parsePartyRows(state, raw);
      if (!p.rows.length) {
        notify('ما لقينا أسماء بالملف. لازم يكون فيه عمود «الاسم»', 'error');
        return;
      }
      setParsed({ ...p, file: await api.importLastName() });
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };

  const template = () =>
    api.exportExcel('نموذج العملاء والموردين', [
      {
        name: 'العملاء والموردون',
        columns: [
          { header: 'الاسم', key: 'name' },
          { header: 'النوع', key: 'kind' },
          { header: 'الهاتف', key: 'phone' },
          { header: 'العنوان', key: 'address' },
          { header: 'الرصيد (موجب = عليه)', key: 'balance' },
          { header: 'العملة', key: 'currency' },
          { header: 'ملاحظات', key: 'notes' },
        ],
        rows: [
          { name: 'محمد أحمد', kind: 'عميل', phone: '0933000000', address: '', balance: 150000, currency: state.currencies[state.info!.baseCurrency]?.symbol ?? '', notes: '' },
          { name: 'مستودع الشام', kind: 'مورد', phone: '', address: '', balance: -500000, currency: state.currencies[state.info!.baseCurrency]?.symbol ?? '', notes: '' },
        ],
      },
    ]);

  const existing = new Set(Object.values(state.parties).filter((p) => !p.archived).map((p) => key(p.name)));
  const fresh = parsed?.rows.filter((r) => !existing.has(key(r.name))) ?? [];
  const withBalance = fresh.filter((r) => r.balance).length;

  const run = async () => {
    if (!parsed) return;
    setBusy(true);
    const r = await call<{ added: number; updated: number; balances: number }>('importParties', parsed.rows, date);
    setBusy(false);
    if (!r) return;
    notify(
      [
        r.value.added ? `تمت إضافة ${r.value.added} اسم` : '',
        r.value.balances ? `مع رصيد ${r.value.balances} منهم` : '',
        r.value.updated ? `وتحدّثت بيانات ${r.value.updated} اسم موجود` : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
    setParsed(null);
  };

  return (
    <>
      <button onClick={pick} data-party-import>
        استيراد من Excel
      </button>
      {parsed && (
        <Modal title="استيراد العملاء والموردين" onClose={() => setParsed(null)} width={640}>
          <p>
            الملف: <b>{parsed.file || 'Excel'}</b>
          </p>
          <ul data-party-import-summary>
            <li>أسماء جديدة: {fresh.length}{withBalance ? ` (${withBalance} منهم إلهم رصيد، بينسجّل «دين سابق»)` : ''}</li>
            {parsed.rows.length - fresh.length > 0 && <li>موجودين من قبل: {parsed.rows.length - fresh.length} (بتتحدّث بياناتهم بس، رصيدهم ما بيتغيّر)</li>}
          </ul>
          {parsed.errors.length > 0 && (
            <div className="error-text" style={{ color: "var(--danger, #c0392b)" }}>
              {parsed.errors.slice(0, 8).map((e) => (
                <div key={e}>{e}</div>
              ))}
              {parsed.errors.length > 8 && <div>و{parsed.errors.length - 8} غيرهن</div>}
            </div>
          )}
          {withBalance > 0 && (
            <Field label="تاريخ الأرصدة">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          )}
          <p className="muted">الرصيد الموجب = عليه (إلنا)، والسالب = إلو (علينا).</p>
          <div className="form-actions">
            <button className="primary" onClick={run} disabled={busy} data-party-import-run>
              استيراد
            </button>
            <button onClick={template}>نموذج Excel فاضي</button>
            <button onClick={() => setParsed(null)}>إلغاء</button>
          </div>
        </Modal>
      )}
    </>
  );
}
