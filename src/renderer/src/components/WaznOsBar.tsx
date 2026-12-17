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
      {open && <SystemPanel info={info} onClose={() => setOpen(false)} onKeyboard={() => (setKb(true), setOpen(false))} onChanged={() => void api.os.info().then(setInfo, () => undefined)} />}
    </>
  );
}

function SystemPanel({ info, onClose, onChanged, onKeyboard }: { info: Info; onClose: () => void; onChanged: () => void; onKeyboard: () => void }) {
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
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setMsg('المس النقاط اللي رح تطلع عالشاشة وحدة ورا التانية (4 نقاط).');
              api.os.calibrate().then(
                () => setMsg('تمّت معايرة اللمس، وبتنحفظ لكل مرة.'),
                (e) => setMsg(String(e?.message ?? e)),
              ).finally(() => setBusy(false));
            }}
          >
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
