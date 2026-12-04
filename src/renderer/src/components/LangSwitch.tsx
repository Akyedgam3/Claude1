import { useEffect, useState } from 'react';
import { getLang, LANGS, onLangChange, setLang, type Lang } from '../i18n';

/** اللغة الحالية، والمكوّن بيرجع يرسم لما تتغيّر. */
export function useLang(): Lang {
  const [lang, setL] = useState(getLang());
  useEffect(() => {
    const off = onLangChange(() => setL(getLang()));
    return () => void off();
  }, []);
  return lang;
}

/** زر اللغة: العربية / Türkçe (أسماء اللغات ما بتترجم). */
export function LangSwitch({ className = '' }: { className?: string }) {
  const lang = useLang();
  return (
    <div className={`lang-switch ${className}`} data-no-tr role="group" aria-label="Language / اللغة">
      {LANGS.map((l) => (
        <button key={l.id} type="button" className={l.id === lang ? 'on' : ''} lang={l.id} onClick={() => setLang(l.id)}>
          {l.label}
        </button>
      ))}
    </div>
  );
}
