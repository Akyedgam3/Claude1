import { useState } from 'react';
import logo from '../assets/logo.png';

const nav = (typeof navigator !== 'undefined' ? navigator : {}) as Navigator & { standalone?: boolean };
export const WEB_IOS = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const SHARE = (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v12M8 7l4-4 4 4" />
    <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
  </svg>
);
const ADD = (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <path d="M12 8v8M8 12h8" />
  </svg>
);
const PHONE = typeof navigator !== 'undefined' && (WEB_IOS || /Android/i.test(navigator.userAgent));

/** نسخة الويب مفتوحة من المتصفح (مش من أيقونة الشاشة الرئيسية) على جوال.
 *  سفاري بيمسح بيانات المواقع (والبصمة معها) لحالو، وذاكرة الأيقونة غير ذاكرة سفاري، فوزن عالجوال بيشتغل من الأيقونة بس. */
export function needsInstall(): boolean {
  if (!PHONE) return false;
  if (nav.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches) return false;
  try {
    if (sessionStorage.getItem('wazn.web.browserOnce') === '1') return false;
  } catch {
    /* ما في sessionStorage */
  }
  return true;
}

/** شاشة «ضيف وزن عالشاشة الرئيسية». `existing` = في شغل محفوظ بهالمتصفح من قبل: منخلّيه يكمّل هالمرة حتى ياخد نسخة احتياطية. */
export function InstallGate({ existing, onContinue }: { existing: boolean; onContinue: () => void }) {
  const [more, setMore] = useState(false);
  return (
    <div className="install-gate" data-install-gate>
      <img src={logo} alt="" className="ig-logo" />
      <h2>ضيف وزن عالشاشة الرئيسية</h2>
      <p className="ig-lead">على الجوال، وزن بيشتغل كتطبيق بس. ثبّتو على شاشتك الرئيسية، وبعدين افتحو من أيقونته.</p>
      <ol className="ig-steps">
        {WEB_IOS ? (
          <>
            <li>
              <i>1</i>
              <span>
                اكبس زر المشاركة <b className="ig-key">{SHARE}</b> بشريط سفاري (بالنسخ الجديدة من iOS اكبس <b>···</b> أول)
              </span>
            </li>
            <li>
              <i>2</i>
              <span>
                نزّل لتحت واختار <b>«إضافة إلى الشاشة الرئيسية»</b> <b className="ig-key">{ADD}</b>
              </span>
            </li>
            <li>
              <i>3</i>
              <span>
                تأكد إنو <b>«فتح كتطبيق ويب»</b> مفعّل، واكبس <b>«إضافة»</b>
              </span>
            </li>
          </>
        ) : (
          <>
            <li>
              <i>1</i>
              <span>
                اكبس قائمة المتصفح <b className="ig-key">⋮</b>
              </span>
            </li>
            <li>
              <i>2</i>
              <span>
                اختار <b>«إضافة إلى الشاشة الرئيسية»</b> أو <b>«تثبيت التطبيق»</b>
              </span>
            </li>
            <li>
              <i>3</i>
              <span>افتح وزن من أيقونته</span>
            </li>
          </>
        )}
      </ol>
      <p className="ig-why">
        ليش؟ المتصفح بيمسح بيانات المواقع لحالو، فبتضيع فواتيرك وبيتغيّر تفعيلك. من الأيقونة بياناتك بتضل محفوظة عالجوال.
      </p>
      {existing && (
        <div className="ig-existing">
          <b>عندك شغل محفوظ هون بالمتصفح؟</b>
          <p>
            قبل ما تنقل: كمّل هالمرة، وخود نسخة احتياطية من الإعدادات ← النسخ الاحتياطي واحفظها بـ«الملفات». بعدين افتح وزن من الأيقونة، واستعيد النسخة، وفوت بحساب الدخول أو كود التفعيل.
          </p>
          <button
            type="button"
            data-install-continue
            onClick={() => {
              try {
                sessionStorage.setItem('wazn.web.browserOnce', '1');
              } catch {
                /* للجلسة بس */
              }
              onContinue();
            }}
          >
            كمّل بالمتصفح هالمرة
          </button>
        </div>
      )}
      {!existing && !more && (
        <button type="button" className="ig-more" onClick={() => setMore(true)}>
          ما لقيت الخيار؟
        </button>
      )}
      {more && <p className="ig-why">{WEB_IOS ? 'لازم تفتح الرابط بسفاري نفسه (مش من داخل واتساب أو فيسبوك): اكبس ··· أو أيقونة البوصلة واختار «فتح في سفاري».' : 'افتح الرابط بكروم (مش من داخل واتساب أو فيسبوك). ولأندرويد في كمان تطبيق وزن الكامل من waznsy.com.'}</p>}
    </div>
  );
}
