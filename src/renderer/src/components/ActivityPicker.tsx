// اختيار نوع النشاط: بحث، أقسام، بطاقات موحّدة، ولوحة «شو بيجهّزلك وزن» للنشاط المختار.
// بتنستعمل بإنشاء الشركة (مع اللوحة) وبالإعدادات (مختصرة).
import { useMemo, useRef, useState } from 'react';
import { ACTIVITIES, ACTIVITY_LIST, FEATURE_INFO, MORE_ALIASES, MORE_GROUPS, type Activity } from '../../../core';
import { Icon } from './icons';
import { imeStart, imeText, normalize } from './ui';
import { getLang, tr } from '../i18n';

const BASE_GROUPS: { id: string; title: string; ids: Activity[] }[] = [
  { id: 'retail', title: 'بيع بالتجزئة', ids: ['general', 'supermarket', 'clothing', 'perfumes', 'cosmetics', 'printshop', 'books', 'toys', 'baby', 'hardware', 'cleaning', 'gold', 'watches', 'optics', 'pets', 'flowers'] },
  { id: 'food', title: 'أغذية ومطاعم', ids: ['restaurant', 'cafe', 'catering', 'bakery', 'sweets', 'butcher', 'fish', 'dairy', 'grains', 'roastery', 'foodstuff', 'poultry', 'water'] },
  { id: 'tech', title: 'تقنية وكهرباء', ids: ['mobile', 'mobile-accessories', 'appliances', 'electrical', 'solar'] },
  { id: 'auto', title: 'سيارات ومحروقات', ids: ['auto', 'bikes', 'carwash', 'rental', 'fuel'] },
  { id: 'health', title: 'صحة وجمال', ids: ['pharmacy', 'pharmawarehouse', 'pharmacydealers', 'clinic', 'gym'] },
  { id: 'build', title: 'بناء وصناعة', ids: ['building', 'paints', 'furniture', 'gypsum', 'stone', 'woodmill', 'contractor', 'agri'] },
  { id: 'services', title: 'خدمات ومكاتب', ids: ['tailor', 'weddinghall', 'hotel', 'exchange', 'travel', 'realestate', 'school'] },
  { id: 'trade', title: 'جملة ونقل', ids: ['wholesale', 'customs', 'hauling'] },
];
/** الأقسام مع الأنشطة الإضافية (activities-more.ts) بآخر كل قسم. */
export const GROUPS = BASE_GROUPS.map((g) => ({ ...g, ids: [...g.ids, ...(MORE_GROUPS[g.id] ?? [])] }));
/** الأكثر استعمالاً أول شي */
export const POPULAR: Activity[] = ['general', 'supermarket', 'restaurant', 'mobile', 'clothing', 'pharmacy', 'cafe', 'foodstuff', 'hardware', 'electrical'];
/** كلمات بحث إضافية (شو بيكتب الناس) */
const ALIASES: Partial<Record<Activity, string>> = {
  ...MORE_ALIASES,
  general: 'محل دكان بقالية شركة خدمات',
  supermarket: 'ماركت ميني ماركت بقاليه دكان مواد غذائيه',
  restaurant: 'مطعم كافيه قهوه شاورما فلافل بيتزا وجبات',
  mobile: 'جوالات تلفونات كمبيوتر لابتوب صيانه موبايل',
  clothing: 'البسه احذيه بوتيك ملابس',
  pharmacy: 'دوا ادويه صيدليه',
  pharmacydealers: 'دوا ادويه موردين',
  pharmawarehouse: 'دوا ادويه مستودع ادويه مستودع أدوية توزيع صيدليات جملة',
  butcher: 'لحام ملحمه خضرجي خضره فواكه',
  bakery: 'فرن معجنات خبز حلويات',
  sweets: 'بوظه ايس كريم حلويات شرقيه',
  auto: 'سيارات ميكانيك كراج قطع غيار',
  building: 'حديد اسمنت بلوك مواد بناء',
  electrical: 'كهربا كاميرات تمديدات انارة',
  poultry: 'فروج دجاج مدجنه دواجن',
  hauling: 'حمولات نقليات شاحنات سيارات قبان ميزان جسر رمل بحص حصى تراب حبوب قمح شعير وزن اوزان',
  wholesale: 'جمله مندوبين توزيع',
  tailor: 'خياط تفصيل ورشه خياطه',
  clinic: 'دكتور عياده صالون حلاقه تجميل',
  printshop: 'مكتبه قرطاسيه مطبعه فلكس تصوير',
  cafe: 'قهوه مقهى اركيله نرجيله كافتيريا عصير',
  roastery: 'محمصه قهوه مكسرات بزر',
  gold: 'ذهب صياغه مجوهرات فضه',
  optics: 'نظارات عدسات بصريات',
  books: 'كتب مكتبه روايات',
  toys: 'العاب هدايا',
  baby: 'اطفال حفاضات حليب اطفال',
  gym: 'نادي جيم رياضه حديد',
  furniture: 'موبيليا مفروشات غرف نوم صالونات',
  appliances: 'برادات غسالات شاشات ادوات كهربائيه',
  fuel: 'بنزين مازوت غاز كازيه محطه',
  fish: 'سمك اسماك سماك',
  flowers: 'ورد زهور تزيين',
  hardware: 'خردوات عده ادوات منزليه نوفوتيه',
  paints: 'دهان بويه الوان',
  exchange: 'صرافه صراف تصريف عملات عمله حواله حوالات دولار يورو مكتب تحويل اموال',
  travel: 'سفر سياحه طيران حجوزات',
  realestate: 'عقارات بيوت ايجار مكتب عقاري',
  rental: 'تاجير سيارات ايجار سيارات معدات',
  bikes: 'موتور موتورات دراجات بسكليت',
  pets: 'حيوانات قطط كلاب طيور',
  agri: 'زراعه اسمده بذار مبيدات',
  grains: 'بزوريه عطاره حبوب بهارات',
  dairy: 'البان اجبان حليب لبن',
  catering: 'ولائم طبخ مطبخ بوفيه',
  hotel: 'فندق شقق مفروشه',
  carwash: 'مغسل غسيل سيارات',
  cleaning: 'منظفات تنظيف مسحوق جلي صابون كلور معقم معطر محارم ديتول',
  watches: 'ساعات اكسسوارات',
  cosmetics: 'مكياج تجميل',
  water: 'مي مياه غالونات ثلج',
  school: 'معهد مدرسه دورات دروس',
  contractor: 'مقاولات مهندس مقاول',
  'mobile-accessories': 'كفرات شواحن سماعات اكسسوار جوال',
};

export function ActivityPicker({ value, onChange, preview = true }: { value: string; onChange: (id: Activity) => void; preview?: boolean }) {
  const [query, setQueryRaw] = useState('');
  // الكلمة قيد التركيب (كيبوردات ما بتحدّث الخانة لحد ما تخلص الكلمة): للفلترة بس
  const [typing, setTyping] = useState<string | null>(null);
  const composing = useRef(false);
  const setQuery = (v: string) => {
    setQueryRaw(v);
    setTyping(null);
  };
  const [group, setGroup] = useState<string>('all');
  const q = normalize((typing ?? query).trim());
  const list = useMemo(() => {
    const ordered = [...POPULAR, ...ACTIVITY_LIST.map((a) => a.id).filter((id) => !POPULAR.includes(id))].map((id) => ACTIVITIES[id]).filter(Boolean);
    const inGroup = group === 'all' ? ordered : ordered.filter((a) => GROUPS.find((g) => g.id === group)?.ids.includes(a.id));
    if (!q) return inGroup;
    // بالتركي: كمان الاسم والوصف المترجمين (الزبون بيكتب «market» مش «سوبرماركت»)
    const tq = getLang() === 'tr' ? normalize((typing ?? query).trim().toLocaleLowerCase('tr')) : '';
    return ordered.filter(
      (a) => normalize(`${a.name} ${a.description} ${ALIASES[a.id] ?? ''}`).includes(q) || (!!tq && normalize(`${tr(a.name)} ${tr(a.description)}`.toLocaleLowerCase('tr')).includes(tq)),
    );
  }, [q, group]);
  const sel = ACTIVITIES[value as Activity] ?? ACTIVITIES.general;
  const feats = sel.features.map((f) => FEATURE_INFO[f]?.name).filter(Boolean) as string[];

  return (
    <div className={`act-picker ${preview ? 'with-preview' : ''}`}>
      <div className="act-main">
        <div className="act-tools">
          <span className="act-search">
            <Icon name="search" size={16} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} onCompositionStart={(e) => {
                composing.current = true;
                imeStart(e.currentTarget);
              }} onCompositionUpdate={(e) => {
                const el = e.currentTarget;
                const data = e.data;
                setTimeout(() => composing.current && setTyping(imeText(el, data)), 0);
              }}
              onCompositionEnd={(e) => {
                composing.current = false;
                setQuery(e.currentTarget.value);
              }} placeholder="دوّر على نشاطك… (صيدلية، فروج، موبايلات)" aria-label="بحث عن النشاط" />
          </span>
          {!q && (
            <div className="act-groups" role="tablist" aria-label="الأقسام">
              <button type="button" role="tab" aria-selected={group === 'all'} className={group === 'all' ? 'on' : ''} onClick={() => setGroup('all')}>
                الكل
              </button>
              {GROUPS.map((g) => (
                <button key={g.id} type="button" role="tab" aria-selected={group === g.id} className={group === g.id ? 'on' : ''} onClick={() => setGroup(g.id)}>
                  {g.title}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="act-grid" role="radiogroup" aria-label="نوع النشاط">
          {list.length === 0 && <p className="muted act-empty">ما لقينا نشاط بهالاسم. اختار «تجارة عامة / خدمات» وفيك تشغّل الميزات اللي بدك ياها بعدين.</p>}
          {list.map((a) => (
            <button key={a.id} type="button" role="radio" aria-checked={value === a.id} className={`act-card ${value === a.id ? 'on' : ''}`} onClick={() => onChange(a.id)}>
              <span className="act-icon" style={{ background: a.color }}>
                <Icon name={a.icon} size={20} />
              </span>
              <span className="act-text">
                <b>{a.name}</b>
                {!preview && <small>{a.description}</small>}
              </span>
              {value === a.id && (
                <span className="act-check" aria-hidden="true">
                  <Icon name="check" size={14} />
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
      {preview && (
        <aside className="act-preview" aria-live="polite">
          <span className="act-icon lg" style={{ background: sel.color }}>
            <Icon name={sel.icon} size={30} />
          </span>
          <h4>{sel.name}</h4>
          <p>{sel.description}</p>
          <h5>شو بيجهّزلك وزن</h5>
          <ul>
            <li>
              <Icon name="check" size={14} /> فواتير بيع وشراء، مخزون، ديون، صندوق وتقارير
            </li>
            {feats.map((f) => (
              <li key={f}>
                <Icon name="check" size={14} /> {f}
              </li>
            ))}
          </ul>
          <small className="muted">فيك تغيّر النشاط أو تشغّل أي ميزة تانية بأي وقت من الإعدادات، بدون ما يتأثر شي من حساباتك.</small>
        </aside>
      )}
    </div>
  );
}
