import { useLayoutEffect, useRef, useState } from 'react';
import { api, cleanNumber, useCompany, type ExportSheet } from '../api';
import { applyExportColumns, ExportColumnsButton } from './columns';

// زر Excel لكل شاشة فيها جداول وما إلها تصدير خاص: بياخد الجداول متل ما هي ظاهرة (بعد البحث والفلترة)

const NUM = /^-?\d+(\.\d+)?$/;

function cellValue(td: Element): string | number {
  const t = (td.textContent ?? '').replace(/\s+/g, ' ').trim();
  // رقم لحالو (مع رمز العملة أو بدونه) بينكتب رقم بالإكسل، والباقي (تواريخ، أسماء) نص
  const n = cleanNumber(t.replace(/[$€₺£%]|ل\.س|TL|USD|SYP|\s/gi, '').replace('−', '-'));
  return n && NUM.test(n) ? Number(n) : t;
}

export function tablesToSheets(root: Element, title: string): ExportSheet[] {
  const sheets: ExportSheet[] = [];
  root.querySelectorAll('table').forEach((table, ti) => {
    if (table.closest('.modal, .print-only, [hidden]') || table.parentElement?.closest('table')) return;
    const head = [...table.querySelectorAll(':scope > thead > tr:last-child > th')];
    const bodyRows = [...table.querySelectorAll(':scope > tbody > tr')];
    if (!bodyRows.length) return;
    const width = Math.max(head.length, ...bodyRows.map((r) => r.children.length));
    const headers = Array.from({ length: width }, (_, i) => (head[i]?.textContent ?? '').replace(/\s+/g, ' ').trim() || `عمود ${i + 1}`);
    // أعمدة الأزرار (فاضية بكل الأسطر) بتنشال
    const rows = bodyRows.map((tr) => [...tr.children].map((c) => (c.querySelector('button, select') && !(c.textContent ?? '').trim() ? '' : cellValue(c))));
    const keep = headers.map((h, i) => !h.startsWith('عمود') || rows.some((r) => r[i] !== '' && r[i] !== undefined));
    const caption = table.closest('section')?.querySelector('h3')?.textContent?.trim();
    sheets.push({
      name: (caption || (ti ? `${title} ${ti + 1}` : title)).slice(0, 31),
      title,
      columns: headers.map((h, i) => ({ header: h, key: `c${i}` })).filter((_, i) => keep[i]),
      rows: rows.map((r) => Object.fromEntries(r.map((v, i) => [`c${i}`, v]))),
    });
  });
  return sheets;
}

/** بيطلع بس إذا الشاشة فيها جدول وما فيها زر Excel خاص. */
export function AutoExport({ title }: { title: string }) {
  const { notify, can } = useCompany();
  const ref = useRef<HTMLSpanElement>(null);
  const [show, setShow] = useState(false);
  useLayoutEffect(() => {
    const check = () => {
      const page = ref.current?.closest('.page') ?? ref.current?.closest('.page-header')?.parentElement;
      setShow(!!page && !page.querySelector('[data-export]') && !!page.querySelector('table tbody tr'));
    };
    check();
    const page = ref.current?.closest('.page') ?? ref.current?.closest('.page-header')?.parentElement;
    if (!page) return;
    const mo = new MutationObserver(check);
    mo.observe(page, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  if (!can('backup.manage') && !can('reports.financial') && !can('reports.stock')) return null;
  const run = async () => {
    const page = ref.current?.closest('.page') ?? ref.current?.closest('.page-header')?.parentElement;
    const sheets = page ? tablesToSheets(page, title) : [];
    if (!sheets.length) return notify('ما في جدول لتصديرو', 'error');
    try {
      const file = await api.exportExcel(title, applyExportColumns(title, sheets), 'xlsx');
      if (file) notify(`تم حفظ الملف: ${file}`);
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };
  return (
    <span ref={ref} className="auto-export">
      {show && (
        <>
          <button onClick={run} data-auto-export title="تصدير الجداول اللي على الشاشة لملف Excel">
            Excel
          </button>
          <ExportColumnsButton name={title} sheets={() => {
            const page = ref.current?.closest('.page') ?? ref.current?.closest('.page-header')?.parentElement;
            return page ? tablesToSheets(page, title) : [];
          }} />
        </>
      )}
    </span>
  );
}
