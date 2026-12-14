// «جيب جارك»: كود دعوة لكل رخصة، والزبون بيبعتو لصاحبو عالواتساب.
// ما في أسعار ولا أرقام هون (ممنوعة جوّا البرنامج): بس الكود ورابط الموقع.
import { useEffect } from 'react';
import type { LicenseStatus } from '../../../license/manager';
import { refCodeOf } from '../../../license/referral';
import { sendWhatsApp } from './whatsapp';

/** الكود بيطلع بس لرخصة مدفوعة شغّالة (مش تجربة ولا جهاز فرعي). */
export function referralCode(lic: LicenseStatus): string | null {
  return lic.licenseId && !lic.locked && !lic.trial ? refCodeOf(lic.licenseId) : null;
}

export function referralMessage(code: string): string {
  return `جرّب وزن، برنامج محاسبة وإدارة محلات بيشتغل بدون إنترنت، على الكمبيوتر والجوال.\nحمّلو من https://waznsy.com\nولما تشترك اكتب كودي: ${code}\nوبتاخد أسبوعين زيادة ببلاش.`;
}

export function ReferralCard({ lic, notify }: { lic: LicenseStatus; notify: (m: string, kind?: 'ok' | 'error') => void }) {
  const code = referralCode(lic);
  if (!code) return null;
  return (
    <section className="card referral-card">
      <h3>جيب جارك وخود شهر ببلاش</h3>
      <p className="muted">
        ابعت كودك لصاحبك أو جارك صاحب المحل. لما يشترك بوزن ويكتب كودك، إنت بتاخد شهر ببلاش على اشتراكك (والاشتراك الدائم بياخد شهر «اتصال عن بعد»)، وهو بياخد أسبوعين زيادة.
      </p>
      <div className="referral-code">
        <span>كودك</span>
        <strong className="mono selectable" dir="ltr">
          {code}
        </strong>
      </div>
      {!!lic.refs && <p className="referral-count">اشترك عن طريقك لحد هلق: {lic.refs}</p>}
      <div className="button-row">
        <button className="primary" onClick={() => void sendWhatsApp(undefined, referralMessage(code), notify)}>
          ابعتو عالواتساب
        </button>
        <button onClick={() => navigator.clipboard.writeText(code).then(() => notify('تم نسخ الكود'))}>نسخ الكود</button>
      </div>
    </section>
  );
}

/** لما يزيد عدد يلي اشتركوا بكود هالرخصة (من القائمة الموقّعة): مبروك مرة وحدة. */
export function useReferralCelebration(lic: LicenseStatus | undefined, notify: (m: string, kind?: 'ok' | 'error') => void): void {
  const id = lic?.licenseId;
  const refs = lic?.refs ?? 0;
  useEffect(() => {
    if (!id || !refs) return;
    const k = `wazn.refsSeen.${id}`;
    let seen = 0;
    try {
      seen = Number(localStorage.getItem(k) || 0);
    } catch {
      return;
    }
    if (refs <= seen) return;
    try {
      localStorage.setItem(k, String(refs));
    } catch {
      /* ما في تخزين */
    }
    notify(refs - seen > 1 ? `مبروك! ${refs - seen} من أصحابك اشتركوا بوزن عن طريقك، وانضافلك أيام ببلاش.` : 'مبروك! صاحبك اشترك بوزن عن طريقك، وانضافلك شهر ببلاش.');
  }, [id, refs, notify]);
}
