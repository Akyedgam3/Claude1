import { useState } from 'react';
import type { CompanyState } from '../../../core/types';
import { cleanNumber, parseDiscount } from '../api';

/**
 * خانة الخصم: مبلغ وتحتها نسبة %، مربوطين ببعض (طلب زبون: «فرق مئوي تحت مبلغ الخصم»).
 * بتكتب المبلغ بتطلع النسبة، وبتكتب النسبة بيطلع المبلغ. القيمة المحفوظة نص واحد:
 * «10%» للنسبة، و«5$» للمبلغ (والنص القديم بدون علامة = مبلغ).
 */
export function DiscountPair({ state, currency, of, value, onChange, invalid, title }: {
  state: CompanyState;
  currency: string;
  /** المجموع قبل الخصم (أصغر وحدة) */
  of: number;
  value: string;
  onChange: (v: string) => void;
  invalid?: boolean;
  title?: string;
}) {
  const [focus, setFocus] = useState<null | { f: 'a' | 'p'; raw: string }>(null);
  const dec = state.currencies[currency]?.decimals ?? 2;
  const t = cleanNumber((value ?? '').replace(/[$=]/g, '').trim());
  const isPct = t.includes('%');
  const amount = t ? parseDiscount(state, value, currency, of) : 0;
  const amountText = !t ? '' : isPct ? (amount ? String(amount / 10 ** dec) : '') : t;
  const pctText = !t ? '' : isPct ? t.replace('%', '') : of > 0 && amount > 0 ? String(Math.round((amount / of) * 10000) / 100) : '';
  const shown = (f: 'a' | 'p', v: string) => (focus?.f === f ? focus.raw : v);
  const cls = `num-input${invalid ? ' invalid' : ''}`;
  return (
    <span className="disc-pair" style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flex: 1 }}>
      <input
        className={cls}
        value={shown('a', amountText)}
        placeholder="مبلغ الخصم"
        title={title ?? 'مبلغ الخصم'}
        inputMode="decimal"
        onFocus={() => setFocus({ f: 'a', raw: amountText })}
        onBlur={() => setFocus(null)}
        onChange={(e) => {
          const raw = e.target.value;
          setFocus({ f: 'a', raw });
          const n = raw.trim();
          onChange(!n ? '' : n.includes('%') ? n : `${n}$`);
        }}
      />
      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <input
          className={cls}
          style={{ flex: 1, minWidth: 0, fontSize: '0.9em', padding: '2px 6px' }}
          value={shown('p', pctText)}
          placeholder="نسبة"
          title="نسبة الخصم %"
          inputMode="decimal"
          onFocus={() => setFocus({ f: 'p', raw: pctText })}
          onBlur={() => setFocus(null)}
          onChange={(e) => {
            const raw = e.target.value;
            setFocus({ f: 'p', raw });
            const n = raw.replace(/%/g, '').trim();
            onChange(n ? `${n}%` : '');
          }}
        />
        <small className="muted">%</small>
      </span>
    </span>
  );
}
