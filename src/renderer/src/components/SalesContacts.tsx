import { useEffect, useState } from 'react';
import { api, useCompany } from '../api';
import type { SalesContacts as Contacts } from '../../../license/manager';
import { Icon } from './icons';
import { Modal } from './ui';

const HELLO = 'مرحبا، جرّبت برنامج وزن وبدي اشترك';

/** أرقام البيع: فريق وزن والوكلاء (من لوحة الإدارة، وآخر نسخة محفوظة إذا ما في نت). */
export function SalesContacts() {
  const [c, setC] = useState<Contacts | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    void api.salesContacts(false).then((s) => live && s && setC(s)).catch(() => undefined);
    void api
      .salesContacts(true)
      .then((s) => live && s && setC(s))
      .catch(() => undefined)
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, []);
  const row = (x: { name: string; phone: string; city?: string }, i: number) => (
    <li key={`${x.phone}-${i}`} className="sales-contact">
      <span>
        <b>{x.name}</b>
        {x.city && <small className="muted"> · {x.city}</small>}
        <span className="mono ltr selectable">{x.phone}</span>
      </span>
      <button type="button" className="primary" onClick={() => void api.whatsapp(x.phone, HELLO).catch(() => undefined)}>
        <Icon name="message" size={16} /> واتساب
      </button>
    </li>
  );
  if (!c) return <p className="muted">{loading ? 'عم نجيب أرقام التواصل…' : 'وصّل النت لتطلعلك أرقامنا وأرقام الوكلاء.'}</p>;
  return (
    <div className="sales-contacts">
      {c.team.length > 0 && (
        <>
          <h4>فريق وزن</h4>
          <ul>{c.team.map(row)}</ul>
        </>
      )}
      {c.agents.length > 0 && (
        <>
          <h4>الوكلاء</h4>
          <ul>{c.agents.map(row)}</ul>
        </>
      )}
    </div>
  );
}

/** شريط التجربة: كم يوم باقي، وزر «اشترك» بيفتح الأرقام. */
export function TrialBar({ daysLeft }: { daysLeft: number | null | undefined }) {
  const [open, setOpen] = useState(false);
  const { notify, reloadInfo } = useCompany();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  // الزبون اشترى قبل ما تخلص التجربة: بيكتب الكود هون وبيصير مشترك فوراً (كل شغلو بيضل)
  const activate = async () => {
    setBusy(true);
    try {
      const s = await api.activate(code);
      if (s.trial) throw new Error('هالكود لسا تجربة. تأكد من الكود اللي وصلك من الوكيل');
      notify('مبروك! صرت مشترك، وكل شغلك محفوظ');
      setCode('');
      setOpen(false);
      await reloadInfo();
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="banner trial-bar">
        <span>
          <b>نسخة تجريبية</b> · {daysLeft !== null && daysLeft !== undefined ? (daysLeft <= 0 ? 'آخر يوم' : `باقي ${daysLeft} ${daysLeft === 1 ? 'يوم' : daysLeft === 2 ? 'يومين' : 'أيام'}`) : ''}. كل شي بتشتغلو بيضل محفوظ لما تشترك.
        </span>
        <button type="button" className="primary" onClick={() => setOpen(true)}>
          اشترك هلق
        </button>
      </div>
      {open && (
        <Modal title="اشترك بوزن" onClose={() => setOpen(false)} width={560}>
          <p className="muted">تواصل معنا أو مع أقرب وكيل إلك، وبيبعتلك كود التفعيل. بياناتك كلها بتضل متل ما هي.</p>
          <SalesContacts />
          <h4>اشتريت؟ اكتب كود التفعيل</h4>
          <form
            className="inline-form trial-code"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim() && !busy) void activate();
            }}
          >
            <input dir="ltr" className="mono" placeholder="XXXX-XXXX-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value)} aria-label="كود التفعيل" />
            <button className="primary" disabled={!code.trim() || busy}>
              تفعيل
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
