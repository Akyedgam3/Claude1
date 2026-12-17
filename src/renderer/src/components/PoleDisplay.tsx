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
  const [found, setFound] = useState<{ n: number; config: { port: string; baud: number; kind: Kind } }[] | null>(null);
  const [seen, setSeen] = useState('');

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
  const scan = async () => {
    setBusy(true);
    setFound(null);
    setSeen('');
    try {
      setFound(await api.pole.scan());
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const pick = async () => {
    const hit = found?.find((f) => String(f.n) === seen.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
    if (!hit) {
      notify('هالرقم مش من الأرقام اللي بعتناها. اكتب الرقم اللي طالع عالشاشة متل ما هو.', 'error');
      return;
    }
    setOn(true);
    setPort(hit.config.port);
    setBaud(hit.config.baud);
    setKind(hit.config.kind);
    try {
      await api.pole.set(hit.config);
      await api.pole.test(hit.config);
      setFound(null);
      notify(`لقيناها: ${hit.config.port} · ${hit.config.baud}. الشاشة صارت شغّالة وطلع عليها 1234.50`);
    } catch (e) {
      notify((e as Error).message, 'error');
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
      <p className="muted">إذا جهاز الكاشير فيه شاشة أرقام صغيرة للزبون، بتعرض المبلغ وقت البيع والباقي بعد الدفع. غالباً بتكون على منفذ COM جوّا الجهاز: كبوس «بحث تلقائي» وقلنا شو الرقم اللي طلع عليها.</p>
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
      {found && (
        <div className="pole-scan">
          <p>{`بعتنا أرقام من 1 لـ ${found[found.length - 1]?.n ?? 0} على كل المنافذ. شو الرقم اللي طالع هلق عالشاشة الرقمية؟`}</p>
          <div className="button-row">
            <input inputMode="numeric" value={seen} onChange={(e) => setSeen(e.target.value)} placeholder="الرقم" style={{ width: 90 }} />
            <button type="button" className="primary" disabled={!seen.trim()} onClick={() => void pick()}>
              اعتمد
            </button>
            <button type="button" onClick={() => setFound(null)}>
              ما طلع شي
            </button>
          </div>
        </div>
      )}
      <div className="form-actions">
        <button type="button" disabled={busy} onClick={() => void scan()}>
          {busy ? 'عم نجرّب...' : 'بحث تلقائي'}
        </button>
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
