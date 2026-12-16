// شكل سطور الفاتورة عالجوال: بطاقات (افتراضي) أو جدول مضغوط متل برامج المحاسبة التانية. إعداد لكل جهاز.
import { useEffect, useState } from 'react';

const KEY = 'wazn.mobileLines';
const EVT = 'wazn-mobile-lines';

export function linesAsTable(): boolean {
  try {
    return localStorage.getItem(KEY) === 'table';
  } catch {
    return false;
  }
}

export function applyLinesMode(): void {
  document.body.classList.toggle('m-lines-table', linesAsTable());
}

export function setLinesAsTable(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, 'table');
    else localStorage.removeItem(KEY);
  } catch {
    /* بدون تخزين: بيضل لهالجلسة بس */
  }
  document.body.classList.toggle('m-lines-table', on);
  window.dispatchEvent(new Event(EVT));
}

export function useLinesAsTable(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => document.body.classList.contains('m-lines-table') || linesAsTable());
  useEffect(() => {
    const f = () => setOn(document.body.classList.contains('m-lines-table'));
    window.addEventListener(EVT, f);
    return () => window.removeEventListener(EVT, f);
  }, []);
  return [on, setLinesAsTable];
}
