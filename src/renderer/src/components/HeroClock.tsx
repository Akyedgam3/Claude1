// الساعة والتاريخ (ميلادي وهجري) بترحيب الرئيسية، وشريط أذكار قصيرة بيتبدّل لحالو.
// الاتنين بينخفوا من «تخصيص الشاشة» (clock و adhkar بـ DASH_CARDS).
import { useEffect, useState } from 'react';

const fmt = (opts: Intl.DateTimeFormatOptions, cal = '') => {
  try {
    return new Intl.DateTimeFormat(`ar-SY-u-nu-latn${cal}`, opts);
  } catch {
    return new Intl.DateTimeFormat('ar', opts);
  }
};
const TIME = fmt({ hour: 'numeric', minute: '2-digit', hour12: true });
const DAY = fmt({ weekday: 'long' });
const GREG = fmt({ day: 'numeric', month: 'long', year: 'numeric' });
const HIJRI = fmt({ day: 'numeric', month: 'long', year: 'numeric' }, '-ca-islamic-umalqura');

/** الوقت بيتحدّث كل ما تتغير الدقيقة (مش كل ثانية، أخف عالجهاز). */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      const d = new Date();
      setNow(d);
      t = setTimeout(tick, 60_000 - (d.getSeconds() * 1000 + d.getMilliseconds()) + 50);
    };
    t = setTimeout(tick, 60_000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50);
    return () => clearTimeout(t);
  }, []);
  return now;
}

export function HeroClock() {
  const now = useNow();
  const time = TIME.format(now).replace('ص', 'صباحاً').replace('م', 'مساءً');
  const [hm, ...rest] = time.split(' ');
  let hijri = '';
  try {
    hijri = HIJRI.format(now).replace(/\s*هـ$/, '') + ' هـ';
  } catch {
    hijri = '';
  }
  return (
    <div className="hero-clock" aria-label="الساعة والتاريخ">
      <div className="hc-time">
        <b>{hm}</b> <span>{rest.join(' ')}</span>
      </div>
      <div className="hc-date">
        {DAY.format(now)} · {GREG.format(now)}
      </div>
      {hijri && <div className="hc-hijri">{hijri}</div>}
    </div>
  );
}

export const ADHKAR = [
  'سبحان الله وبحمده، سبحان الله العظيم',
  'لا إله إلا الله وحده لا شريك له',
  'الحمد لله على كل حال',
  'أستغفر الله العظيم وأتوب إليه',
  'اللهم صلِّ وسلم على نبينا محمد',
  'لا حول ولا قوة إلا بالله',
  'اللهم بارك لنا في رزقنا',
  'حسبي الله لا إله إلا هو عليه توكلت',
  'سبحان الله، والحمد لله، ولا إله إلا الله، والله أكبر',
  'اللهم إني أسألك رزقاً طيباً وعملاً متقبلاً',
  'رب اغفر لي ولوالديّ',
  'اللهم اكفني بحلالك عن حرامك',
  'يا حي يا قيوم برحمتك أستغيث',
  'توكلت على الله',
  'اللهم اجعل عملنا خالصاً لوجهك',
  'ما شاء الله، لا قوة إلا بالله',
];

/** شريط ذكر قصير بيتبدّل كل 20 ثانية (بيبلّش من ذكر مختلف كل يوم). */
export function AdhkarStrip() {
  const [i, setI] = useState(() => new Date().getDate() % ADHKAR.length);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % ADHKAR.length), 20_000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="adhkar-strip" role="note" onClick={() => setI((x) => (x + 1) % ADHKAR.length)} title="الذكر التالي">
      <span className="ad-mark" aria-hidden="true">۞</span>
      <span key={i} className="ad-text">
        {ADHKAR[i]}
      </span>
    </div>
  );
}
