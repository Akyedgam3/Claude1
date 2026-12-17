// بعد فتح مجموعة واتساب: الواتساب ما بيقبل رسالة جاهزة للمجموعات، فالرسالة بتنتسخ والمستخدم لازم يلصقها.
// زبون اشتكى «بس عم يفتح المجموعة»: الإشعار كان يختفي، فهلق نافذة بتضل فيها الرسالة وزر نسخ وشرح اللصق.
import { useEffect, useState } from 'react';
import { IS_MOBILE } from '../api';
import { Modal } from './ui';

const OFF_KEY = 'wazn.groupHint.off';
const EVENT = 'wazn:group-opened';

export function groupHintOff(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) === '1';
  } catch {
    return false;
  }
}

/** بتنادى بعد ما تنفتح المجموعة والرسالة انتسخت */
export function showGroupHint(text: string): void {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: text }));
}

export function GroupSendHint() {
  const [text, setText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const on = (e: Event) => {
      setText(String((e as CustomEvent).detail ?? ''));
      setCopied(false);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  if (text === null) return null;
  const close = () => setText(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Modal title="الرسالة جاهزة: الصقها بالمجموعة" onClose={close} width={560}>
      <div className="banner good" style={{ marginBottom: 10 }}>
        الواتساب ما بيسمح يتعبّى نص جاهز بالمجموعات، فنسخنا الرسالة وفتحنا المجموعة. بالمجموعة {IS_MOBILE ? 'اكبس مطوّل على خانة الكتابة واختار «لصق»' : <>اكبس <b>Ctrl+V</b> (لصق)</>} وبعدين «إرسال».
      </div>
      <textarea readOnly value={text} rows={Math.min(10, Math.max(3, text.split('\n').length))} style={{ width: '100%' }} onFocus={(e) => e.currentTarget.select()} />
      <div className="form-actions">
        <button
          type="button"
          className="ghost"
          onClick={() => {
            try {
              localStorage.setItem(OFF_KEY, '1');
            } catch {
              /* التخزين مسكّر */
            }
            close();
          }}
        >
          فهمت، ما عاد تفرجيني
        </button>
        <button type="button" onClick={() => void copy()}>
          {copied ? 'انتسخت ✓' : 'انسخ الرسالة مرة تانية'}
        </button>
        <button type="button" className="primary" onClick={close}>
          تم
        </button>
      </div>
    </Modal>
  );
}
