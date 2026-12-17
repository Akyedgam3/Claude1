import { useEffect, useState } from 'react';
import { api, IS_MOBILE } from '../api';
import { Icon } from './icons';
import { TouchKeyboard } from './TouchKeyboard';
import { Modal } from './ui';

type Info = Awaited<ReturnType<typeof api.os.info>>;
type Net = Awaited<ReturnType<typeof api.os.wifi>>[number];

/**
 * نظام وزن (شاشات الكاشير): ما في غير وزن عالشاشة، فالكيبورد والنت والطابعات والإطفاء
 * زرّين صغار بزاوية البرنامج. بيطلعوا بس على نظام وزن.
 */
export function WaznOsBar() {
  const [info, setInfo] = useState<Info | null>(null);
  const [open, setOpen] = useState(false);
  const [kb, setKb] = useState(false);
  const [cal, setCal] = useState(false);
  const [mouse, setMouse] = useState(true);

  useEffect(() => {
    if (IS_MOBILE) return;
    let alive = true;
    const load = () => api.os.info().then((i) => alive && setInfo(i), () => undefined);
    void load();
    const t = setInterval(load, 15_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  // السهم بيطلع بس إذا في ماوس موصول (شاشة لمس لحالها = بلا سهم)
  useEffect(() => {
    if (!info?.on) return;
    let alive = true;
    const check = () => api.os.mouse().then((m) => alive && setMouse(m), () => undefined);
    void check();
    const t = setInterval(check, 4000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [info?.on]);
  useEffect(() => {
    document.body.classList.toggle('wos-nocursor', !!info?.on && !mouse);
  }, [info?.on, mouse]);

  if (!info?.on) return null;
  return (
    <>
      <div className="wos-bar" data-no-print>
        <button type="button" title="الكيبورد عالشاشة" className={kb ? 'on' : ''} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => setKb(!kb)}>
          <Icon name="keyboard" size={22} />
        </button>
        <button type="button" title="النظام" onClick={() => setOpen(true)}>
          <Icon name={info.online ? 'wifi' : 'wifiOff'} size={22} />
          <Icon name="power" size={20} />
        </button>
      </div>
      {kb && <TouchKeyboard onClose={() => setKb(false)} />}
      {cal && <TouchCalibrate onClose={() => setCal(false)} />}
      {open && <SystemPanel info={info} onClose={() => setOpen(false)} onKeyboard={() => (setKb(true), setOpen(false))} onCalibrate={() => (setCal(true), setOpen(false))} onChanged={() => void api.os.info().then(setInfo, () => undefined)} />}
    </>
  );
}

function SystemPanel({ info, onClose, onChanged, onKeyboard, onCalibrate }: { info: Info; onClose: () => void; onChanged: () => void; onKeyboard: () => void; onCalibrate: () => void }) {
  const [nets, setNets] = useState<Net[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [pick, setPick] = useState<Net | null>(null);
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [ask, setAsk] = useState<'off' | 'reboot' | null>(null);

  const scan = () => {
    setScanning(true);
    api.os
      .wifi()
      .then(setNets, () => setNets([]))
      .finally(() => setScanning(false));
  };
  useEffect(scan, []);

  const connect = async () => {
    if (!pick) return;
    setBusy(true);
    setMsg('');
    try {
      await api.os.wifiConnect(pick.ssid, pass);
      setMsg(`انوصلت على ${pick.ssid}`);
      setPick(null);
      setPass('');
      onChanged();
      scan();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="النظام" onClose={onClose} width={560}>
      <div className="wos-panel">
        <p className="wos-status">
          <Icon name={info.online ? 'wifi' : 'wifiOff'} />
          {info.online ? `موصول عالنت${info.network ? ` (${info.network})` : ''}` : 'مش موصول عالنت'}
        </p>

        <h4>
          شبكات الواي فاي
          <button type="button" className="secondary" disabled={scanning} onClick={scan}>
            {scanning ? 'عم يدوّر...' : 'تحديث'}
          </button>
        </h4>
        {nets && !nets.length && !scanning && <p className="muted">ما لقينا شبكات. إذا في كابل نت ركّبه وبيوصل لحالو.</p>}
        <div className="wos-nets">
          {nets?.map((n) => (
            <button type="button" key={n.ssid} className={`wos-net${n.active ? ' active' : ''}${pick?.ssid === n.ssid ? ' picked' : ''}`} onClick={() => !n.active && (setPick(n), setPass(''), setMsg(''))}>
              <span>{n.ssid}</span>
              <small>{n.active ? 'موصول' : `${n.signal}%${n.secure ? ' · بكلمة سر' : ''}`}</small>
            </button>
          ))}
        </div>
        {pick && (
          <div className="wos-connect">
            {pick.secure && <input type="password" placeholder={`كلمة سر ${pick.ssid}`} value={pass} autoFocus onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void connect()} />}
            <button type="button" disabled={busy || (pick.secure && pass.length < 8)} onClick={() => void connect()}>
              {busy ? 'عم يوصل...' : 'وصول'}
            </button>
          </div>
        )}
        {msg && <p className="wos-msg">{msg}</p>}

        <h4>الجهاز</h4>
        <div className="wos-actions">
          <button type="button" className="secondary" onClick={onKeyboard}>
            <Icon name="keyboard" /> الكيبورد عالشاشة
          </button>
          <button type="button" className="secondary" onClick={() => void api.os.printers().catch(() => undefined)}>
            <Icon name="printer" /> إعداد الطابعات
          </button>
          <button type="button" className="secondary" onClick={onCalibrate}>
            <Icon name="settings" /> معايرة اللمس
          </button>
          <button type="button" className="secondary" onClick={() => setAsk('reboot')}>
            <Icon name="restart" /> إعادة تشغيل
          </button>
          <button type="button" className="danger" onClick={() => setAsk('off')}>
            <Icon name="power" /> إطفاء
          </button>
        </div>
        {ask && (
          <div className="wos-confirm">
            <span>{ask === 'off' ? 'أكيد بدك تطفي الجهاز؟' : 'أكيد بدك تعيد تشغيل الجهاز؟'}</span>
            <button type="button" className={ask === 'off' ? 'danger' : ''} onClick={() => void api.os.power(ask).catch((e) => setMsg(String(e?.message ?? e)))}>
              نعم
            </button>
            <button type="button" className="secondary" onClick={() => setAsk(null)}>
              لا
            </button>
          </div>
        )}
        {info.version && <p className="muted wos-ver">نظام وزن {info.version}</p>}
      </div>
    </Modal>
  );
}

/** النقاط اللي بيلمسها (نسبة من الشاشة). */
const TARGETS: [number, number][] = [
  [0.1, 0.1],
  [0.9, 0.1],
  [0.9, 0.9],
  [0.1, 0.9],
];

/** معايرة اللمس: 4 نقاط، وكل لمسة منسجّل وين إجت، والتصحيح بيتحسب بالبرنامج وبينطبق على شاشة اللمس. */
function TouchCalibrate({ onClose }: { onClose: () => void }) {
  const [pts, setPts] = useState<{ ox: number; oy: number; ex: number; ey: number }[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const step = pts.length;
  const done = step >= TARGETS.length;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [onClose]);

  useEffect(() => {
    if (!done || busy || msg) return;
    setBusy(true);
    api.os.calibrate(pts).then(
      () => setMsg('تمّت معايرة اللمس، وبتنحفظ لكل مرة.'),
      (e) => setMsg(String(e?.message ?? e)),
    ).finally(() => setBusy(false));
  }, [done, busy, msg, pts]);

  const tap = (e: React.PointerEvent) => {
    e.preventDefault();
    if (done) return;
    const t = TARGETS[step]!;
    setPts([...pts, { ox: e.clientX / innerWidth, oy: e.clientY / innerHeight, ex: t[0], ey: t[1] }]);
  };
  const t = TARGETS[Math.min(step, TARGETS.length - 1)]!;
  return (
    <div className="wos-cal" onPointerDown={tap} data-no-print>
      {!done && <span className="wos-cal-dot" style={{ left: `${t[0] * 100}%`, top: `${t[1] * 100}%` }} />}
      <div className="wos-cal-box" onPointerDown={(e) => e.stopPropagation()}>
        <strong>معايرة اللمس</strong>
        <p>{done ? (busy ? 'عم نحفظ...' : msg) : `المس النقطة الحمرا بنصها تماماً (${step + 1} من ${TARGETS.length})`}</p>
        <div className="button-row">
          {done && !busy && (
            <button type="button" onClick={() => (setPts([]), setMsg(''))}>
              عيد المعايرة
            </button>
          )}
          <button type="button" className="secondary" onClick={() => void api.os.touchReset().then(() => (setPts([]), setMsg('')), () => undefined)}>
            رجّع اللمس متل ما كان
          </button>
          <button type="button" className="secondary" onClick={onClose}>
            {done && !busy ? 'تم' : 'إلغاء'}
          </button>
        </div>
      </div>
    </div>
  );
}
