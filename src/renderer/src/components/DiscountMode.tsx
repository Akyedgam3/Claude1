import { setDiscountPctMode, useDiscountPctMode } from '../api';

/** زر «%» جنب خانة الخصم: إذا مفعّل الرقم لحالو بيصير نسبة (والمبلغ بـ 5$). بينحفظ على هالجهاز. */
export function DiscountModeToggle() {
  const on = useDiscountPctMode();
  return (
    <button
      type="button"
      className={`ghost small disc-mode${on ? ' active' : ''}`}
      aria-pressed={on}
      title={on ? 'الرقم = نسبة %. للمبلغ اكتب 5$' : 'الرقم = مبلغ. للنسبة اكتب 10%'}
      onClick={() => setDiscountPctMode(!on)}
      style={on ? { background: 'var(--primary)', color: '#fff' } : undefined}
    >
      %
    </button>
  );
}

export const discountPlaceholder = (on: boolean): string => (on ? 'نسبة % (أو 5$)' : 'مبلغ أو %');
