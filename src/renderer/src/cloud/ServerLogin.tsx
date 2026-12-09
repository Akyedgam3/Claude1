import { useEffect, useState } from 'react';
import { api } from '../api';
import { Field } from '../components/ui';

/** وزن سحابي: الشركة على السيرفر، بدون جهاز رئيسي ولا تنزيل. اسم الشركة + المستخدم + كلمة السر. */
export function ServerLoginForm({ notify, onConnected }: { notify: (m: string, k?: 'ok' | 'error') => void; onConnected: () => Promise<void> }) {
  const [f, setF] = useState({ company: '', username: '', password: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void api
      .serverLast()
      .then((l) => l && setF((x) => ({ ...x, company: l.company, username: l.username })))
      .catch(() => undefined);
  }, []);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const go = async () => {
    setBusy(true);
    try {
      await api.serverConnect(f);
      await onConnected();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="form-grid server-login"
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
    >
      <p className="muted wide">بيانات محلك على السيرفر: بتدخل من أي جهاز ومن المتصفح، بدون تنزيل وبدون ما يكون كمبيوتر المحل شغّال.</p>
      <Field label="اسم الشركة (المعرّف)" wide>
        <input dir="ltr" className="mono" name="company" value={f.company} onChange={set('company')} placeholder="my-shop" autoComplete="organization" />
      </Field>
      <Field label="اسم المستخدم">
        <input dir="ltr" name="username" value={f.username} onChange={set('username')} autoComplete="username" />
      </Field>
      <Field label="كلمة السر">
        <input type="password" name="password" value={f.password} onChange={set('password')} autoComplete="current-password" />
      </Field>
      <div className="wide button-row">
        <button type="submit" className="primary" disabled={busy || !f.company || !f.username || !f.password}>
          دخول
        </button>
      </div>
    </form>
  );
}
