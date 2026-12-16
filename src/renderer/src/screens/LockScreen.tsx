import { useState } from 'react';
import { api, IS_MOBILE, IS_WEB, type AppInfo } from '../api';
import { AuthShell, ConnectForm } from './Welcome';
import { CloudConnectForm } from '../cloud/CloudConnect';
import { SalesContacts } from '../components/SalesContacts';

/** يظهر عند عدم وجود ترخيص صالح: لا يمكن فتح أي شركة على هذا الجهاز. */
export function LockScreen({ info, onChanged, notify }: { info: AppInfo; onChanged: () => Promise<void>; notify: (m: string, k?: 'ok' | 'error') => void }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [connect, setConnect] = useState<'lan' | 'cloud' | null>(null);
  const lic = info.license;
  // «جيب جارك»: كود صاحبك (اختياري) بالتجربة وبأول تفعيل
  const [ref, setRef] = useState('');
  const refField = (
    <label className="field ref-field">
      <span>كود صاحبك (اختياري)</span>
      <input value={ref} onChange={(e) => setRef(e.target.value)} dir="ltr" maxLength={12} autoCapitalize="characters" placeholder="ABC123" aria-label="كود صاحبك" />
      <small className="muted">إذا حدا دلّك على وزن اكتب كودو: إنت بتاخد أسبوعين زيادة لما تشترك، وهو بياخد شهر.</small>
    </label>
  );

  const activate = async () => {
    setBusy(true);
    try {
      await api.activate(key, lic.reason === 'none' || lic.trial ? ref.trim() || undefined : undefined);
      notify('تم تفعيل البرنامج');
      setKey('');
      await onChanged();
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const [acctU, setAcctU] = useState('');
  const [acctP, setAcctP] = useState('');
  const [showAcct, setShowAcct] = useState(false);
  const loginAcct = async () => {
    setBusy(true);
    try {
      await api.loginAccount(acctU, acctP);
      notify('تم تسجيل الدخول');
      setAcctP('');
      await onChanged();
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const trialOver = !!lic.trial && lic.reason === 'expired';
  const [trialName, setTrialName] = useState('');
  const [trialPhone, setTrialPhone] = useState('');
  const startTrial = async () => {
    setBusy(true);
    try {
      if (!trialName.trim()) {
        notify('اكتب اسمك أو اسم محلك', 'error');
        return;
      }
      // الآيفون (ويب): الرقم إجباري، لأن بصمة المتصفح بتنمسح إذا انمسحت بيانات سفاري
      if (IS_WEB && trialPhone.replace(/\D/g, '').length < 8) {
        notify('اكتب رقم موبايلك (واتساب)', 'error');
        return;
      }
      const s = await api.startTrial({ name: trialName.trim(), phone: trialPhone.trim(), ...(ref.trim() ? { ref: ref.trim() } : {}) });
      // تجربة خلصت من قبل (نفس الجهاز): الشاشة نفسها بتشرح وبتعطي الأرقام
      if (!s.locked) notify('أهلاً فيك! عندك 7 أيام تجرّب فيهن وزن ببلاش');
      await onChanged();
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell info={info}>
    <div className="welcome lock">
      <div className="auth-head">
        <h2>{trialOver ? 'خلصت فترة التجربة' : lic.reason === 'none' ? 'أهلاً فيك بوزن' : 'البرنامج متوقف'}</h2>
        <p className="muted">
          {trialOver
            ? 'إن شاء الله عجبك البرنامج. اشترك لترجع تشتغل، وكل شي سجّلتو بيضل محفوظ متل ما هو.'
            : lic.reason === 'none'
              ? 'جرّب البرنامج 7 أيام ببلاش، أو اكتب كود التفعيل إذا اشتريت.'
              : 'جدّد الترخيص أو تحقّق من جديد لترجع تشتغل.'}
        </p>
      </div>
      {lic.reason === 'none' && (
        <section className="card lock-card trial-card">
          <h3>جرّب وزن 7 أيام ببلاش</h3>
          <p className="muted">كل الميزات مفتوحة، وبدون أي دفع. بدها نت لحظة التفعيل بس. ولما تشترك بيضل كل شي سجّلتو.</p>
          <form
            className="trial-form"
            onSubmit={(e) => {
              e.preventDefault();
              void startTrial();
            }}
          >
            <label className="field">
              <span>اسمك أو اسم المحل</span>
              <input value={trialName} onChange={(e) => setTrialName(e.target.value)} maxLength={80} required aria-label="اسم المحل" />
            </label>
            <label className="field">
              <span>رقم الموبايل (واتساب)</span>
              <input value={trialPhone} onChange={(e) => setTrialPhone(e.target.value)} dir="ltr" inputMode="tel" maxLength={30} placeholder="09..." aria-label="رقم الموبايل" required={IS_WEB} />
            </label>
            {refField}
            <button className="primary big" disabled={busy || !trialName.trim() || (IS_WEB && !trialPhone.trim())}>
              ابدأ التجربة المجانية
            </button>
          </form>
        </section>
      )}
      {(trialOver || (lic.reason === 'expired' && !lic.trial)) && (
        <section className="card lock-card">
          <h3>للاشتراك تواصل معنا أو مع أقرب وكيل</h3>
          <SalesContacts />
        </section>
      )}
      <section className="card lock-card account-card">
        <h3>عندك حساب دخول؟</h3>
        {!showAcct ? (
          <>
            <p className="muted">إذا البائع أعطاك اسم مستخدم وكلمة سر، بتدخل فيهن بدون بصمة ولا كود، ومن أي جهاز.</p>
            <button onClick={() => setShowAcct(true)}>دخول بحساب</button>
          </>
        ) : (
          <form
            className="trial-form"
            onSubmit={(e) => {
              e.preventDefault();
              void loginAcct();
            }}
          >
            <label className="field">
              <span>اسم المستخدم</span>
              <input value={acctU} onChange={(e) => setAcctU(e.target.value)} dir="ltr" autoCapitalize="none" autoComplete="username" aria-label="اسم مستخدم الحساب" />
            </label>
            <label className="field">
              <span>كلمة السر</span>
              <input type="password" value={acctP} onChange={(e) => setAcctP(e.target.value)} dir="ltr" autoComplete="current-password" aria-label="كلمة سر الحساب" />
            </label>
            <button className="primary big" disabled={busy || !acctU.trim() || !acctP}>
              دخول
            </button>
          </form>
        )}
      </section>
      <section className="card lock-card">
        <h3>{lic.reason === 'none' ? 'عندك كود تفعيل؟' : trialOver ? 'اشتريت؟ اكتب كود التفعيل' : 'تجديد الترخيص'}</h3>
        {lic.message && !trialOver && <div className={`banner ${lic.reason === 'none' ? '' : 'bad'}`}>{lic.message}</div>}
        <div className="kv">
          <span>بصمة الجهاز</span>
          <strong className="mono selectable big-code">{lic.machineId}</strong>
          {lic.customer && (
            <>
              <span>الترخيص باسم</span>
              <strong>{lic.customer}</strong>
            </>
          )}
        </div>
        <p className="muted">
          اكتب <b>كود التفعيل</b> (16 حرف ورقم) يلي وصلك من البائع واضغط «تفعيل»، لازم يكون في نت لحظتها. أو ابعت بصمة الجهاز للبائع والصق المفتاح الطويل يلي بيبعتلك ياه.
        </p>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            void activate();
          }}
        >
          <textarea dir="ltr" className="mono" rows={3} placeholder="XXXX-XXXX-XXXX-XXXX  أو  MZN2-..." value={key} onChange={(e) => setKey(e.target.value)} />
        </form>
        {(lic.reason === 'none' || lic.trial) && refField}
        <div className="button-row">
          <button className="primary" disabled={!key.trim() || busy} onClick={activate}>
            تفعيل
          </button>
          {lic.onlineEnabled && lic.reason !== 'none' && (
            <button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const s = await api.refreshLicense();
                  notify(s.locked ? (s.message ?? 'ما زال الترخيص متوقفاً') : 'تم التحقق، البرنامج يعمل', s.locked ? 'error' : 'ok');
                  await onChanged();
                } catch (e) {
                  notify((e as Error).message, 'error');
                } finally {
                  setBusy(false);
                }
              }}
            >
              إعادة التحقق عبر الإنترنت
            </button>
          )}
          <button className="ghost" onClick={() => navigator.clipboard.writeText(lic.machineId).then(() => notify('تم نسخ البصمة'))}>
            نسخ البصمة
          </button>
        </div>
      </section>
      <section className="card lock-card">
        <h3>{IS_MOBILE ? 'متصل بجهاز المحل؟' : 'جهاز فرعي أو متصل عن بعد؟'}</h3>
        <p className="muted">
          {IS_WEB ? 'الجوال المتصل عن بعد بجهاز المحل' : IS_MOBILE ? 'الجوال المتصل بكمبيوتر المحل (على نفس الواي فاي أو عن بعد)' : 'الأجهزة الإضافية (كاشير تاني على نفس الشبكة، أو كمبيوتر بالبيت عن بعد)'} بتشتغل بترخيص الجهاز الرئيسي بالمحل وما بتحتاج مفتاح خاص.
        </p>
        {connect === 'cloud' ? (
          <CloudConnectForm notify={notify} onConnected={onChanged} />
        ) : connect === 'lan' ? (
          <ConnectForm info={info} notify={notify} onConnected={onChanged} />
        ) : (
          <div className="button-row">
            {!IS_WEB && <button onClick={() => setConnect('lan')}>على نفس الشبكة (واي فاي)</button>}
            <button onClick={() => setConnect('cloud')}>اتصال عن بعد</button>
          </div>
        )}
      </section>
    </div>
    </AuthShell>
  );
}
