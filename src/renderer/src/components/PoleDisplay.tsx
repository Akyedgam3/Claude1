import { useEffect, useState } from 'react';
import { api, IS_MOBILE, useCompany } from '../api';
import { Field } from './ui';

type Kind = 'led' | 'vfd';

/**
 * الشاشة الرقمية الصغيرة للزبون (بأجهزة الكاشير الجاهزة): بتنوصل على منفذ COM وبتعرض المبلغ
 * وقت البيع والباقي بعد الدفع. الإعداد على هالجهاز بس.
 */
export function PoleDisplayCard() {
  const { notify } = useCompany();
  const [ports, setPorts] = useState<string[] | null>(null);
  const [on, setOn] = useState(false);
  const [port, setPort] = useState('');
  const [baud, setBaud] = useState(2400);
  const [kind, setKind] = useState<Kind>('led');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (IS_MOBILE) return;
    api.pole.get().then(
      (r) => {
        setPorts(r.ports);
        if (r.config) {
          setOn(true);
          setPort(r.config.port);
          setBaud(r.config.baud);
          setKind(r.config.kind);
        } else setPort(r.ports[0] ?? '');
      },
      () => setPorts([]),
    );
  }, []);
  if (IS_MOBILE || ports === null) return null;

  const cfg = { port, baud, kind };
  const test = async () => {
    setBusy(true);
    try {
      await api.pole.test(cfg);
      notify('انبعت 1234.50 عالشاشة. إذا طلع الرقم صح كبسة «حفظ».');
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    try {
      await api.pole.set(on ? cfg : null);
      notify(on ? 'الشاشة الرقمية صارت شغّالة' : 'وقّفنا الشاشة الرقمية');
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };
  const list = port && !ports.includes(port) ? [port, ...ports] : ports;
  return (
    <section className="card pole-display">
      <h3>الشاشة الرقمية للزبون</h3>
      <p className="muted">إذا جهاز الكاشير فيه شاشة أرقام صغيرة للزبون، بتعرض المبلغ وقت البيع والباقي بعد الدفع. غالباً بتكون على منفذ COM جوّا الجهاز: جرّب المنافذ لحتى يطلع الرقم.</p>
      <label className="check">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> شغّل الشاشة الرقمية
      </label>
      {on && (
        <div className="form-grid">
          <Field label="المنفذ">
            <select value={port} onChange={(e) => setPort(e.target.value)}>
              {list.length === 0 && <option value="">ما لقينا منافذ</option>}
              {list.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </Field>
          <Field label="نوع الشاشة">
            <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              <option value="led">أرقام LED (8 خانات)</option>
              <option value="vfd">VFD سطرين</option>
            </select>
          </Field>
          <Field label="السرعة (Baud)">
            <select value={baud} onChange={(e) => setBaud(Number(e.target.value))}>
              {[2400, 9600, 4800, 19200, 1200, 38400, 57600, 115200].map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}
      <div className="form-actions">
        {on && (
          <button type="button" disabled={busy || !port} onClick={() => void test()}>
            تجربة
          </button>
        )}
        <button className="primary" disabled={on && !port} onClick={() => void save()}>
          حفظ
        </button>
      </div>
    </section>
  );
}
