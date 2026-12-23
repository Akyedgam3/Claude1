import { useEffect, useRef, useState } from 'react';
import { useCompany } from '../api';
import { Picker } from './ui';

const SAMPLE = ['علي', 'رنا', 'رامي', 'سامر', 'محمد'].map((n, i) => ({ id: String(i), label: n }));

/**
 * «فحص الكيبورد»: خانة تجربة بتسجّل كل إشارة بيبعتها كيبورد الجوال (حتى نعرف ليش الاقتراح ما بيطلع من أول حرف).
 * الزبون بيكتب «ر» وبيبعت صورة الشاشة أو بينسخ السجل.
 */
export function KeyboardCheck() {
  const { info, notify } = useCompany();
  const [log, setLog] = useState<string[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current?.querySelector('input');
    if (!el) return;
    const t0 = performance.now();
    const add = (e: Event) => {
      const ie = e as InputEvent & KeyboardEvent & CompositionEvent;
      const tracker = (el as unknown as { _valueTracker?: { getValue(): string } })._valueTracker?.getValue();
      const parts = [
        `${Math.round(performance.now() - t0)}ms`,
        e.type,
        ie.inputType ? `type=${ie.inputType}` : '',
        ie.data !== undefined && ie.data !== null ? `data="${ie.data}"` : '',
        ie.key !== undefined ? `key=${ie.key}/${ie.keyCode}` : '',
        ie.isComposing ? 'composing' : '',
        `value="${el.value}"`,
        tracker !== undefined ? `react="${tracker}"` : '',
        `list=${box.current?.querySelectorAll('.picker-list li').length ?? 0}`,
      ];
      // التسجيل بعد ما تخلص الإشارة: إذا رسمنا الشاشة بنصها (عالكمبيوتر بيصير فوراً) React بيرجّع الخانة فاضية
      // قبل ما يوصلو الحرف، فالفحص نفسو كان يخرّب الكتابة ويطلّع إنو القائمة ما بتتفلتر
      const line = parts.filter(Boolean).join(' ');
      setTimeout(() => setLog((l) => [line, ...l].slice(0, 40)), 0);
      // بعد شوي: شو صار بالقائمة فعلاً (React بيرسم بعد الإشارة)
      if (e.type === 'input' || e.type === 'compositionupdate' || e.type === 'keyup')
        setTimeout(() => {
          const shown = [...(box.current?.querySelectorAll('.picker-list li') ?? [])].map((li) => (li as HTMLElement).innerText.split('\n')[0]).join('،');
          setLog((l) => [`  ↳ +300ms value="${el.value}" list=[${shown}]`, ...l].slice(0, 40));
        }, 300);
    };
    const types = ['keydown', 'keyup', 'beforeinput', 'input', 'compositionstart', 'compositionupdate', 'compositionend', 'change'];
    types.forEach((t) => el.addEventListener(t, add, true));
    return () => types.forEach((t) => el.removeEventListener(t, add, true));
  }, []);
  const head = () => {
    const el = box.current?.querySelector('input');
    return `v${info.version} kb=${el?.dataset['plainKb'] ?? '-'} ac=${el?.getAttribute('autocomplete') ?? '-'} ${navigator.userAgent}`;
  };
  const text = () => [head(), ...log].join('\n');
  return (
    <section className="card">
      <h3>فحص الكيبورد</h3>
      <p className="muted">اكتب حرف «ر» بالخانة تحت. لازم تطلع «رنا» و«رامي» فوراً. إذا ما طلعو، ابعتلنا صورة الشاشة أو اكبس «نسخ السجل» وابعتو.</p>
      <div ref={box} className="kb-check">
        <Picker options={SAMPLE} value={picked} onChange={setPicked} placeholder="اكتب هون…" />
      </div>
      <div className="button-row">
        <button type="button" onClick={() => void navigator.clipboard.writeText(text()).then(() => notify('انسخ السجل'), () => notify('ما قدرنا ننسخ، صوّر الشاشة', 'error'))}>
          نسخ السجل
        </button>
        <button type="button" className="ghost" onClick={() => setLog([])}>
          مسح
        </button>
      </div>
      <pre className="kb-log mono" dir="ltr">{[head(), ...log].join('\n')}</pre>
    </section>
  );
}
