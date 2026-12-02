import { useEffect, useState } from 'react';
import { api } from '../api';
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
        </Modal>
      )}
    </>
  );
}
