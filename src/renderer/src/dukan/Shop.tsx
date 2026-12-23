// هيكل «دكان»: اسم المحل والبحث فوق، وتحتهن الشاشات والأقسام بسطر واحد (بدل القائمة الجانبية بوزن).
// هالملف ما بيدخل بناء وزن: كل استعمالو ورا IS_DUKAN. الشكل بـ dukan.css.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IS_DUKAN } from '../../../brand';
import { IS_MOBILE, type AppInfo } from '../api';
import logo from '../assets/logo-64.png';
import { Icon } from '../components/icons';
import { LangSwitch } from '../components/LangSwitch';
import type { NavItem } from '../nav';

/** الشاشة عريضة كفاية للرفوف (كل الكمبيوترات والتابلت العرضي)؛ أقل من هيك شكل الجوال. */
export function useWide(): boolean {
  const [wide, setWide] = useState(() => !IS_MOBILE || innerWidth >= 1024);
  useEffect(() => {
    if (!IS_DUKAN || !IS_MOBILE) return;
    const on = () => setWide(innerWidth >= 1024);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return wide;
}

/** شغل المحل الأساسي حسب النشاط: أول وحدة موجودة منهن بتاخد مكانها جنب «الرئيسية». */
const MAIN = ['sitejobs', 'shipments', 'stoneblocks', 'poultry', 'printjobs', 'bookings', 'solar', 'fx', 'restaurant', 'pos', 'tailor', 'repairs'];
const DAILY = ['sale', 'invoices', 'items', 'debts', 'cashbox', 'parties', 'purchase'];
const ADMIN = 'الإدارة';

interface Dept {
  name: string;
  items: NavItem[];
}

/** نفس قائمة nav.ts مجمّعة أقسام. اللي فوق أول عنوان (لوحة الإدارة، التنبيهات...) بينزل مع «الإدارة». */
function departments(list: (NavItem | string)[]): Dept[] {
  const out: Dept[] = [];
  const top: NavItem[] = [];
  for (const n of list) {
    if (typeof n === 'string') out.push({ name: n, items: [] });
    else (out.at(-1)?.items ?? top).push(n);
  }
  const rest = top.filter((n) => n.key !== 'dashboard');
  const admin = out.find((d) => d.name === ADMIN);
  if (admin) admin.items = [...rest, ...admin.items];
  else if (rest.length) out.push({ name: ADMIN, items: rest });
  return out;
}

export function ShopBar(p: {
  company: string;
  userName: string;
  userInfo: string;
  items: (NavItem | string)[];
  current: string;
  shortcutOf: Record<string, string>;
  alertCount: number;
  moneyHidden: boolean;
  dark: boolean;
  license: { plan: string | undefined; daysLeft: number | null } | null;
  notice: ReactNode;
  onNavigate: (key: string) => void;
  onSearch: () => void;
  onAssistant: () => void;
  onMoney: () => void;
  onTheme: () => void;
  onClose: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  const all = p.items.filter((n): n is NavItem => typeof n !== 'string');
  const by = (key: string) => all.find((n) => n.key === key);
  const pins = [by('dashboard'), MAIN.map(by).find((n) => !!n), ...DAILY.map(by)].filter((n): n is NavItem => !!n);
  const depts = departments(p.items);
  const pinned = pins.some((n) => n.key === p.current);
  const alerts = by('alerts');

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => !root.current?.contains(e.target as Node) && setOpen(null);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      root.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
      setOpen(null);
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', esc, true);
    };
  }, [open]);

  const go = (key: string) => {
    setOpen(null);
    p.onNavigate(key);
  };
  const toggle = (id: string) => setOpen((o) => (o === id ? null : id));
  const item = (n: NavItem) => (
    <button key={n.key} data-nav={n.key} className={p.current === n.key ? 'active' : ''} aria-current={p.current === n.key ? 'page' : undefined} onClick={() => go(n.key)}>
      <Icon name={n.icon} className="nav-icon" size={18} />
      <span>{n.label}</span>
      {n.key === 'alerts' && p.alertCount > 0 && <span className="nav-count">{p.alertCount}</span>}
      {!IS_MOBILE && p.shortcutOf[n.key] && <kbd className="nav-kbd">{p.shortcutOf[n.key]}</kbd>}
    </button>
  );
  const ending = p.license?.daysLeft !== null && p.license?.daysLeft !== undefined && p.license.daysLeft <= 7;

  return (
    <header className="sidebar shopbar" ref={root}>
      <div className="shop-sign">
        <img src={logo} alt="" />
        <strong className="company-name">{p.company}</strong>
        <button className="shop-search" data-tour="search" onClick={p.onSearch}>
          <Icon name="search" size={17} /> <span>بحث سريع</span> {!IS_MOBILE && <kbd>Ctrl+K</kbd>}
        </button>
        <div className="shop-tools">
          {p.notice}
          <button className="shop-tool assistant-nav" onClick={p.onAssistant} title="اسأل المساعد (Ctrl+J)" aria-label="اسأل المساعد">
            <Icon name="sparkles" size={19} />
          </button>
          {alerts && (
            <button className="shop-tool" onClick={() => go('alerts')} title="التنبيهات" aria-label="التنبيهات">
              <Icon name="bell" size={19} />
              {p.alertCount > 0 && <span className="nav-count">{p.alertCount}</span>}
            </button>
          )}
          <button className={`shop-tool ${p.moneyHidden ? 'on' : ''}`} onClick={p.onMoney} title={p.moneyHidden ? 'إظهار الأرقام' : 'إخفاء الأرقام (المبالغ والمصاري)'} aria-label={p.moneyHidden ? 'إظهار الأرقام' : 'إخفاء الأرقام'}>
            <Icon name={p.moneyHidden ? 'eye-off' : 'eye'} size={19} />
          </button>
          <button className="user-chip" aria-expanded={open === 'me'} onClick={() => toggle('me')}>
            <b>{p.userName}</b>
            <small>{p.userInfo}</small>
          </button>
          {open === 'me' && (
            <div className="shop-panel shop-me">
              {p.license && (
                <p className={ending ? 'bad' : 'muted'}>
                  {p.license.plan}
                  {p.license.daysLeft !== null && <small> متبقٍ {p.license.daysLeft} يوم</small>}
                </p>
              )}
              <button onClick={() => (setOpen(null), p.onTheme())}>
                <Icon name={p.dark ? 'sun' : 'moon'} size={18} /> {p.dark ? 'الوضع الفاتح' : 'الوضع الداكن'}
              </button>
              <button className="close-company" onClick={p.onClose}>
                <Icon name="logout" size={18} /> تسجيل الخروج
              </button>
            </div>
          )}
        </div>
      </div>
      <nav className="shelf" aria-label="القائمة">
        <div className="shelf-pins">{pins.map(item)}</div>
        <div className="shelf-depts">
          {depts.map((d) => (
            <div key={d.name} className="dept">
              <button
                className={!pinned && d.items.some((n) => n.key === p.current) ? 'active' : ''}
                data-dept={d.name}
                data-has={d.items.map((n) => n.key).join(' ')}
                aria-expanded={open === d.name}
                onClick={() => toggle(d.name)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && open && open !== 'me' && setOpen(d.name)}
              >
                <span>{d.name}</span>
              </button>
              {open === d.name && <div className="shop-panel">{d.items.map(item)}</div>}
            </div>
          ))}
        </div>
      </nav>
    </header>
  );
}

/** راس القائمة اللي بتجمع أرقام المحل بالشاشة الرئيسية. */
export function TillHead({ name, date }: { name: string; date: string }) {
  return (
    <div className="till-head">
      <strong>{name}</strong>
      <span>{date}</span>
    </div>
  );
}

/** شاشات البداية: صفحة وحدة بالنص بدل لوحة وزن الجانبية. */
export function Shopfront({ info, children }: { info: AppInfo; children: ReactNode }) {
  const lic = info.license;
  return (
    <div className="auth shopfront">
      <header className="front-sign">
        <LangSwitch />
        <div className="front-name">
          <img src={logo} alt="" />
          <span>{'وزن'}</span>
        </div>
      </header>
      <main className="front-door">
        <div className="auth-inner">{children}</div>
        <footer>
          {lic.customer && (
            <span>
              مرخّص لـ {lic.customer}، {lic.planName}
              {lic.daysLeft ? `، باقي ${lic.daysLeft} يوم` : ''}
            </span>
          )}
          <span>الإصدار {info.version}</span>
        </footer>
      </main>
    </div>
  );
}
