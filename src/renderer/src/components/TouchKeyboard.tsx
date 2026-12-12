import { useEffect, useState } from 'react';
import { api } from '../api';
import { Icon } from './icons';

/** كيبورد لمس جوّا وزن (نظام وزن): عربي وإنكليزي وأرقام. الكبسات ما بتاخد المؤشر من الخانة. */
const AR = [
  ['ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج', 'د'],
  ['ش', 'س', 'ي', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ك', 'ط'],
  ['ئ', 'ء', 'ؤ', 'ر', 'لا', 'ى', 'ة', 'و', 'ز', 'ظ', 'ذ', 'أ'],
];
const EN = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', '@', '.'],
];
const NUM = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['-', '/', ':', '(', ')', '%', '+', '*', '=', '#'],
  ['.', ',', '?', '!', '_', '"', "'", '&', '$'],
];

type Layout = 'ar' | 'en' | 'num';

export function TouchKeyboard({ onClose }: { onClose: () => void }) {
  const [layout, setLayout] = useState<Layout>('ar');
  const [shift, setShift] = useState(false);
  const [last, setLast] = useState<Layout>('ar');

  useEffect(() => {
    document.body.classList.add('tkb-open');
    return () => document.body.classList.remove('tkb-open');
  }, []);

  const send = (k: string) => void api.os.key(k).catch(() => undefined);
  const rows = layout === 'ar' ? AR : layout === 'en' ? EN : NUM;
  // الكبسة على الزر ما لازم تاخد التركيز من الخانة
  const hold = (e: React.PointerEvent | React.MouseEvent) => e.preventDefault();
  const key = (label: string, onPress: () => void, cls = '') => (
    <button type="button" key={label + cls} className={`tkb-key ${cls}`} onPointerDown={hold} onMouseDown={hold} onClick={onPress} data-no-tr>
      {label}
    </button>
  );

  return (
    <div className="tkb" data-no-print dir="ltr">
      {rows.map((row, i) => (
        <div className="tkb-row" key={i} dir={layout === 'ar' ? 'rtl' : 'ltr'}>
          {row.map((c) => {
            const ch = layout === 'en' && shift ? c.toUpperCase() : c;
            return key(ch, () => {
              send(ch);
              if (shift) setShift(false);
            });
          })}
          {i === 2 && (
            <button type="button" className="tkb-key wide" onPointerDown={hold} onMouseDown={hold} onClick={() => send('Backspace')} title="مسح">
              ⌫
            </button>
          )}
        </div>
      ))}
      <div className="tkb-row">
        <button type="button" className="tkb-key wide" onPointerDown={hold} onMouseDown={hold} onClick={onClose} title="إخفاء الكيبورد">
          <Icon name="keyboard" size={20} />
        </button>
        {layout === 'num'
          ? key(last === 'en' ? 'abc' : 'أبج', () => setLayout(last), 'wide')
          : key('123', () => (setLast(layout), setLayout('num')), 'wide')}
        {layout !== 'num' && key(layout === 'ar' ? 'EN' : 'ع', () => setLayout(layout === 'ar' ? 'en' : 'ar'), 'wide')}
        {layout === 'en' && key('⇧', () => setShift(!shift), `wide${shift ? ' on' : ''}`)}
        {key('مسافة', () => send(' '), 'space')}
        {key('،', () => send(layout === 'ar' ? '،' : ','))}
        {key('إدخال', () => send('Enter'), 'wide enter')}
      </div>
    </div>
  );
}
