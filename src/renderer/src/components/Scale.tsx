import { useEffect, useState } from 'react';
import { api, IS_MOBILE, useCompany, type ScaleConfig } from '../api';
import { qtyFromScale, unitGrams } from '../../../core/scale';
import { Field } from './ui';

// الميزان الموصول عالكمبيوتر (RS-232 / USB): الإعداد على هالجهاز بس، والقراءة بنقطة البيع والفاتورة.

let cached: ScaleConfig | null | undefined;
const listeners = new Set<(c: ScaleConfig | null) => void>();
const load = (): Promise<ScaleConfig | null> =>
  IS_MOBILE
    ? Promise.resolve(null)
    : api.scale.get().then(
        (r) => (cached = r.config),
        () => (cached = null),
      );
const publish = (c: ScaleConfig | null) => {
  cached = c;
  listeners.forEach((f) => f(c));
};

/** هل في ميزان مضبوط على هالجهاز. */
export function useScaleOn(): boolean {
  const [on, setOn] = useState(!!cached);
  useEffect(() => {
    const f = (c: ScaleConfig | null) => setOn(!!c);
    listeners.add(f);
    if (cached === undefined) void load().then(f);
    else f(cached);
    return () => void listeners.delete(f);
  }, []);
  return on;
}

/** الوحدة وزن (كيلو، غرام...)؟ */
export const isWeightUnit = (unit: string | undefined) => unitGrams(unit) !== null;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * بيقرا الوزن من الميزان (بيستنى لحد ما يثبت، لحد 3 محاولات) وبيرجّعو بوحدة السطر.
 * null مع رسالة إذا ما زبط.
 */
export async function weighFor(unit: string | undefined, notify: (m: string, k?: 'error') => void): Promise<number | null> {
  if (!isWeightUnit(unit)) {
    notify(`وحدة «${unit || 'المادة'}» مش وزن: الميزان بيعبّي الكمية للمواد بالكيلو أو الغرام`, 'error');
    return null;
  }
  try {
    let last: { kg: number; stable: boolean } | null = null;
    for (let i = 0; i < 3; i++) {
      last = await api.scale.read();
      if (last && last.stable) break;
      await sleep(300);
    }
    if (!last) {
      notify('ما وصل وزن من الميزان: تأكد إنو شغّال وموصول، وجرّب «بحث تلقائي» بالإعدادات', 'error');
      return null;
    }
    if (!(last.kg > 0)) {
      notify('الميزان عم يقرا صفر: حط الغرض عالميزان', 'error');
      return null;
    }
    if (!last.stable) notify('الوزن لسا عم يتحرّك، أخدنا آخر قراءة');
    return qtyFromScale(last.kg, unit);
  } catch (e) {
    notify((e as Error).message, 'error');
    return null;
  }
}

/** زر «الوزن» جنب الكمية: بيعبّي الكمية من الميزان. */
export function ScaleButton({ unit, onWeight, className }: { unit: string | undefined; onWeight: (qty: number) => void; className?: string }) {
  const { notify } = useCompany();
  const on = useScaleOn();
  const [busy, setBusy] = useState(false);
  if (!on || !isWeightUnit(unit)) return null;
  return (
    <button
      type="button"
      className={`scale-btn ${className ?? ''}`}
      data-scale-read
      title="خود الوزن من الميزان"
      disabled={busy}
      onMouseDown={(e) => e.preventDefault()}
      onClick={async () => {
        setBusy(true);
        const q = await weighFor(unit, notify);
        setBusy(false);
        if (q !== null) onWeight(q);
      }}
    >
      {busy ? '...' : '⚖'}
    </button>
  );
}

const REQ_LABEL: Record<ScaleConfig['request'], string> = {
  none: 'الميزان بيبعت لحالو',
  enq: 'طلب CAS (ENQ)',
  w: 'طلب «W»',
  si: 'طلب «SI» (Mettler/SICS)',
};

/** بطاقة الإعدادات: المنفذ والسرعة والبحث التلقائي وتجربة القراءة. */
export function ScaleCard() {
  const { notify } = useCompany();
  const [ports, setPorts] = useState<string[] | null>(null);
  const [on, setOn] = useState(false);
  const [cfg, setCfg] = useState<ScaleConfig>({ port: '', baud: 9600, request: 'none', unit: 'kg' });
  const [busy, setBusy] = useState<'' | 'scan' | 'test'>('');
  const [seen, setSeen] = useState('');

  useEffect(() => {
    if (IS_MOBILE) return;
    api.scale.get().then(
      (r) => {
        setPorts(r.ports);
        if (r.config) {
          setOn(true);
          setCfg(r.config);
        } else setCfg((c) => ({ ...c, port: r.ports[0] ?? '' }));
      },
      () => setPorts([]),
    );
  }, []);
  if (IS_MOBILE || ports === null) return null;

  const set = (patch: Partial<ScaleConfig>) => setCfg((c) => ({ ...c, ...patch }));
  const show = (r: { kg: number; stable: boolean; frame: string } | null) =>
    setSeen(r ? `${r.kg.toLocaleString('en-US', { maximumFractionDigits: 3 })} كغ${r.stable ? '' : ' (عم يتحرّك)'} · «${r.frame}»` : 'ما وصل وزن مفهوم');
  const test = async () => {
    setBusy('test');
    try {
      show(await api.scale.read(cfg));
    } catch (e) {
      setSeen('');
      notify((e as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };
  const scan = async () => {
    setBusy('scan');
    setSeen('');
    try {
      const hit = await api.scale.scan();
      if (!hit) {
        notify('ما لقينا الميزان: تأكد إنو شغّال وموصول بالكمبيوتر، وحط شي عليه وجرّب كمان مرة', 'error');
        return;
      }
      setOn(true);
      setCfg(hit.config);
      await api.scale.set(hit.config);
      publish(hit.config);
      show({ ...hit.reading });
      notify(`لقينا الميزان على ${hit.config.port} · ${hit.config.baud}، وصار شغّال`);
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setBusy('');
    }
  };
  const save = async () => {
    try {
      await api.scale.set(on ? cfg : null);
      publish(on ? cfg : null);
      notify(on ? 'الميزان صار شغّال' : 'وقّفنا الميزان');
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };
  const list = cfg.port && !ports.includes(cfg.port) ? [cfg.port, ...ports] : ports;
  return (
    <section className="card scale-card" data-scale-card>
      <h3>الميزان</h3>
      <p className="muted">إذا عندك ميزان إلكتروني موصول عالكمبيوتر (منفذ RS-232 أو USB، متل CAS)، وزن بياخد الوزن منه لحالو: بنقطة البيع والفاتورة، المادة اللي وحدتها كيلو أو غرام بتنعبّى كميتها من الميزان، وفي زر ⚖ جنب الكمية. حط شي عالميزان وكبوس «بحث تلقائي».</p>
      <label className="check">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} data-scale-on /> شغّل الميزان
      </label>
      {on && (
        <div className="form-grid">
          <Field label="المنفذ">
            <select value={cfg.port} onChange={(e) => set({ port: e.target.value })} data-scale-port>
              {list.length === 0 && <option value="">ما لقينا منافذ</option>}
              {list.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </Field>
          <Field label="السرعة (Baud)">
            <select value={cfg.baud} onChange={(e) => set({ baud: Number(e.target.value) })}>
              {[9600, 2400, 4800, 19200, 1200, 38400, 57600, 115200].map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </Field>
          <Field label="طريقة القراءة">
            <select value={cfg.request} onChange={(e) => set({ request: e.target.value as ScaleConfig['request'] })}>
              {(Object.keys(REQ_LABEL) as ScaleConfig['request'][]).map((r) => (
                <option key={r} value={r}>
                  {REQ_LABEL[r]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="إذا الرقم بلا وحدة">
            <select value={cfg.unit} onChange={(e) => set({ unit: e.target.value as ScaleConfig['unit'] })}>
              <option value="kg">بالكيلو</option>
              <option value="g">بالغرام</option>
            </select>
          </Field>
        </div>
      )}
      {seen && (
        <p className="scale-seen" data-scale-seen>
          {seen}
        </p>
      )}
      <div className="form-actions">
        <button type="button" disabled={!!busy} onClick={() => void scan()} data-scale-scan>
          {busy === 'scan' ? 'عم نجرّب كل المنافذ...' : 'بحث تلقائي'}
        </button>
        {on && (
          <button type="button" disabled={!!busy || !cfg.port} onClick={() => void test()} data-scale-test>
            {busy === 'test' ? 'عم نقرا...' : 'اقرا الوزن'}
          </button>
        )}
        <button className="primary" disabled={on && !cfg.port} onClick={() => void save()} data-scale-save>
          حفظ
        </button>
      </div>
    </section>
  );
}
