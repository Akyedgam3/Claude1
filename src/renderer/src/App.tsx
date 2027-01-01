import { noteInvoiceNav, setBackNav, setStickyScope } from './components/sticky';
import { useReferralCelebration } from './components/Referral';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { applyEvent, ROLE_NAMES, type CompanyState, type Feature, type Permission } from '../../core';
import type { EventItem } from '../../app/lan';
import type { LicenseStatus } from '../../license/manager';
import { api, Company, IS_MOBILE, moneyMask, noteIdleDispatcher, setMaskHere, IS_WEB, makeCtxHelpers, visibleState, type AppInfo, type CompanyCtx, type SessionInfo, IS_TRAINING } from './api';
import logoSmall from './assets/logo-64.png';
import { ConfirmHost, justClosedModal, Modal, setStockQtyVisible } from './components/ui';
import logo from './assets/logo.png';
import { Icon } from './components/icons';
import { liteBlocked, NAV, navAllowed, SCREEN_PARENT, setLiteNav, type NavItem } from './nav';
import { QuickSearch } from './components/QuickSearch';
import { Assistant, openAssistant } from './assistant/Assistant';
import { ErrorBoundary } from './components/ErrorBoundary';
import { UpdateNotice } from './components/UpdateNotice';
import { TrialBar } from './components/SalesContacts';
import { Accounts } from './screens/Accounts';
import { Appointments } from './screens/Appointments';
import { Dashboard } from './screens/Dashboard';
import { InvoiceEditor, OpenInvoices } from './screens/InvoiceEditor';
import { Partners } from './screens/Partners';
import { InvoiceView } from './screens/InvoiceView';
import { Invoices } from './screens/Invoices';
import { Items } from './screens/Items';
import { ItemWatch } from './screens/ItemWatch';
import { Statements } from './screens/Statements';
import { CashBox } from './screens/CashBox';
import { Journal } from './screens/Journal';
import { LockScreen } from './screens/LockScreen';
import { InstallGate, needsInstall } from './cloud/InstallGate';
import { GroupSendHint } from './components/GroupSendHint';
import { Parties } from './screens/Parties';
import { Pos } from './screens/Pos';
import { Reservations } from './screens/Reservations';
import { Production } from './screens/Production';
import { Formulas } from './screens/Formulas';
import { WoodLots } from './screens/WoodLots';
import { Hauls } from './screens/Hauls';
import { Rates } from './screens/Rates';
import { RepairEditor } from './screens/RepairEditor';
import { Repairs } from './screens/Repairs';
import { Reports } from './screens/Reports';
import { KitchenDisplay, Restaurant, RestaurantLive } from './screens/Restaurant';
import { Settings } from './screens/Settings';
import { TailorEditor, TailorOrders } from './screens/Tailor';
import { SiteJobEditor, SiteJobs } from './screens/SiteJobs';
import { Shipments } from './screens/Shipments';
import { StoneBlocks } from './screens/StoneBlocks';
import { Poultry } from './screens/Poultry';
import { PrintJobs } from './screens/PrintJobs';
import { Solar } from './screens/Solar';
import { PriceList } from './screens/PriceList';
import { ListPrices } from './screens/ListPrices';
import { Dealers } from './screens/Dealers';
import { HallBookings } from './screens/HallBookings';
import { NetSubs } from './screens/NetSubs';
import { Topups } from './screens/Topups';
import { FxDesk } from './screens/FxDesk';
import { Remittances } from './screens/Remittances';
import { QuoteEditor, Quotes } from './screens/Quotes';
import { StockOps } from './screens/StockOps';
import { Users } from './screens/Users';
import { Workshop, WorkOrderEditor } from './screens/Workshop';
import { DeviceLookup, Installments, PcBuild, TradeIn } from './screens/Electronics';
import { UsedDevices } from './screens/UsedDevices';
import { Vehicles } from './screens/Vehicles';
import { Debts } from './screens/Debts';
import { useCollectScheduler } from './components/CollectAuto';
import { useSiteLink } from './components/SiteLink';
import { Marketers } from './screens/Marketers';
import { Tour } from './components/Tour';
import { Vouchers } from './screens/Vouchers';
import { CashJournal } from './screens/CashJournal';
import { PriceLists } from './screens/PriceLists';
import { Management } from './screens/Management';
import { Learn } from './screens/Learn';
import { Alerts, visibleAlerts } from './screens/Alerts';
import { Recurring } from './screens/Recurring';
import { Pricing } from './screens/Pricing';
import { Welcome } from './screens/Welcome';
import { useCloudHost } from './cloud/useCloudHost';
import { WebConnect } from './cloud/WebConnect';
import { cloudCodeFromHash } from '../../cloud/code';


/** مفاتيح سريعة للشاشات الأكثر استخداماً. */
const SHORTCUTS: Record<string, string> = { F2: 'sale', F3: 'pos', F4: 'purchase', F6: 'items', F7: 'parties', F8: 'reports', F9: 'debts', F10: 'cashbox' };
const SHORTCUT_OF = Object.fromEntries(Object.entries(SHORTCUTS).map(([k, v]) => [v, k]));

/** نسخة سطحية جديدة لكل مجموعة حتى تلاحظ React التغيير بعد تطبيق الأحداث. */
function refreshRefs(s: CompanyState): CompanyState {
  const next = { ...s } as Record<string, unknown>;
  for (const [k, v] of Object.entries(s)) {
    if (Array.isArray(v)) next[k] = [...v];
    else if (v && typeof v === 'object') next[k] = { ...v };
  }
  return next as unknown as CompanyState;
}

/** الشاشات التفصيلية وقائمة كل وحدة منها (لزر الرجوع إذا ما في سجل). */
const DETAIL_PARENT: Record<string, string> = { invoice: 'invoices', repair: 'repairs', quote: 'quotes', 'tailor-order': 'tailor', 'work-order': 'workshop', sitejob: 'sitejobs' };

export function App() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [state, setState] = useState<CompanyState | null>(null);
  // جهاز مثبّت على مورّد (صيدلية مع موردين) بيفتح على بيع المورّد
  const [screen, setScreen] = useState<{ key: string; param?: string }>(() => {
    try {
      return localStorage.getItem('wazn.dealerDevice') ? { key: 'dealers' } : { key: 'dashboard' };
    } catch {
      return { key: 'dashboard' };
    }
  });
  const [toast, setToast] = useState<{ message: string; kind: 'ok' | 'error' } | null>(null);
  // نسخة الويب (آيفون): «local» = وزن لحالو على هالجهاز (بترخيص)، غير هيك شاشة الاتصال عن بعد أول شي
  const [webMode, setWebMode] = useState(() => {
    try {
      return localStorage.getItem('wazn.web.mode') ?? '';
    } catch {
      return '';
    }
  });
  const [gate, setGate] = useState(() => IS_WEB && !IS_TRAINING && needsInstall());
  const moneyHidden = useSyncExternalStore(moneyMask.subscribe, moneyMask.get);
  // الإخفاء كبسة وحدة، والإظهار بكلمة سر الحساب (حتى اللي واقف جنبك ما يرجّعها)
  const [unlocking, setUnlocking] = useState(false);
  const toggleMoney = () => (moneyHidden ? setUnlocking(true) : moneyMask.set(true));
  useEffect(() => {
    noteIdleDispatcher();
    const t = setTimeout(noteIdleDispatcher, 0);
    return () => clearTimeout(t);
  });
  const seqRef = useRef(0);
  const stateRef = useRef<CompanyState | null>(null);

  const notify = useCallback((message: string, kind: 'ok' | 'error' = 'ok') => setToast({ message, kind }), []);
  useReferralCelebration(info?.license, notify);

  const loadState = useCallback(async () => {
    const snap = await api.state();
    seqRef.current = snap.seq;
    stateRef.current = snap.state;
    setState(refreshRefs(snap.state));
  }, []);

  const loadInfo = useCallback(async () => {
    const i = await api.info();
    setInfo(i);
    if (i.session) await loadState();
    else {
      stateRef.current = null;
      setState(null);
    }
  }, [loadState]);

  useEffect(() => {
    void loadInfo();
    const offs = [
      api.on('company:events', (payload) => {
        const items = payload as EventItem[];
        const s = stateRef.current;
        if (!s) return;
        for (const it of items) {
          if (it.seq <= seqRef.current) continue;
          if (it.seq !== seqRef.current + 1) {
            void loadState(); // فجوة في الأحداث: نعيد تحميل الحالة كاملة
            return;
          }
          applyEvent(s, it.event);
          seqRef.current = it.seq;
        }
        setState(refreshRefs(s));
      }),
      api.on('company:reset', () => void loadState()),
      api.on('company:closed', (message) => {
        notify(String(message ?? 'تم إغلاق الشركة'), 'error');
        void loadInfo();
      }),
      api.on('license:changed', (lic) => setInfo((i) => (i ? { ...i, license: lic as LicenseStatus } : i))),
      api.on('lan:error', (message) => notify(String(message), 'error')),
      api.on('cloud:notice', (message) => notify(String(message))),
      api.on('cloud:mode', (m) => setInfo((i) => (i?.session ? { ...i, session: { ...i.session, cloud: m as SessionInfo['cloud'] } } : i))),
    ];
    return () => offs.forEach((off) => off());
  }, [loadInfo, loadState, notify]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.kind === 'error' ? 7000 : 2500);
    return () => clearTimeout(t);
  }, [toast]);

  const call = useCallback(
    async <T,>(method: string, ...args: unknown[]): Promise<{ value: T } | null> => {
      try {
        const res = await api.call<T>(method, ...args);
        // ننتظر قليلاً وصول أحداث العملية، وإلا نعيد التحميل
        for (let i = 0; i < 20 && seqRef.current < res.seq; i++) await new Promise((r) => setTimeout(r, 25));
        if (seqRef.current < res.seq) await loadState();
        return { value: res.value };
      } catch (e) {
        notify((e as Error).message, 'error');
        return null;
      }
    },
    [loadState, notify],
  );

  // سجل الشاشات: زر X بالشاشات التفصيلية (فاتورة، صيانة...) بيرجّع لحيث جيت منه
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const trail = useRef<{ key: string; param?: string; scroll?: number }[]>([]);
  const mainRef = useRef<HTMLElement | null>(null);
  const navigate = useCallback((key: string, param?: string) => {
    const cur = screenRef.current;
    if (cur.key !== key || cur.param !== param) {
      // منحفظ وين كان المستخدم بالصفحة حتى زر الرجوع يرجّعو لنفس المكان
      trail.current = [...trail.current.slice(-29), { ...cur, scroll: mainRef.current?.scrollTop ?? 0 }];
      if (mainRef.current) mainRef.current.scrollTop = 0;
    }
    noteInvoiceNav(cur.key, key);
    setBackNav(false);
    setScreen(param ? { key, param } : { key });
  }, []);
  const back = useCallback(() => {
    const prev = trail.current.pop();
    const cur = screenRef.current;
    const parent = DETAIL_PARENT[cur.key];
    setBackNav(true);
    setScreen(prev ? (prev.param ? { key: prev.key, param: prev.param } : { key: prev.key }) : parent ? { key: parent } : { key: 'dashboard' });
    // الرجوع لنفس مكان التمرير (بعد ما تنرسم الشاشة، والجداول الطويلة ممكن تاخد شوي)
    const y = prev?.scroll ?? 0;
    let tries = 0;
    const restore = () => {
      const m = mainRef.current;
      if (!m) return;
      m.scrollTop = y;
      if (Math.abs(m.scrollTop - y) > 2 && ++tries < 20) setTimeout(restore, 50);
    };
    requestAnimationFrame(restore);
  }, []);

  // حالة الشاشات المحفوظة (كشف الحساب، الديون...) لكل شركة ومستخدم لحاله
  setStickyScope(info?.session ? `${info.session.dir ?? info.session.address ?? ''}|${info.session.company}|${info.session.user.username}` : '');
  const ctx = useMemo<CompanyCtx | null>(() => {
    if (!info?.session || !state) return null;
    return { state: visibleState(state, info.session.user), info, session: info.session, call, notify, navigate, screenKey: screen.key, back, canBack: trail.current.length > 0, prevKey: trail.current[trail.current.length - 1]?.key, reloadInfo: loadInfo, ...makeCtxHelpers(state, info.session.user) };
  }, [info, state, call, notify, navigate, screen.key, back, loadInfo]);

  // الاتصال عن بعد (خدمة إضافية): بس إذا مفعّلة بالترخيص والشركة مفتوحة على هالجهاز
  useCloudHost(info?.session?.kind === 'local' && !!info.license.cloud && !!state, state?.info?.name ?? '', notify);
  // المطالبة المجدولة بالديون: على الجهاز اللي عليه البيانات بس
  useCollectScheduler(ctx, info?.session?.kind === 'local' && !!state);
  // «ربط الموقع (API)» (خدمة إضافية): رفع المواد وسحب طلبات الموقع على الجهاز اللي عليه البيانات
  useSiteLink(ctx, info?.session?.kind === 'local' && !!info.license.api && !!state);

  const [searching, setSearching] = useState(false);
  // الموبايل: القائمة الجانبية درج بينفتح من زر ☰
  const [navOpen, setNavOpen] = useState(false);
  // زر الرجوع بالجوال (زر أندرويد وسحبة الآيفون): بيرجع خطوة وحدة لورا، مش للرئيسية ولا بيطلع من التطبيق.
  // منحط خطوة «حارسة» بسجل المتصفح، وكل رجوع منمسكه: بيسكّر النافذة المفتوحة، أو القائمة، أو بيرجع للشاشة اللي قبل.
  // بالرئيسية وما في شي ورا: رجوع كمان مرة بيطلع من التطبيق.
  const navOpenRef = useRef(navOpen);
  navOpenRef.current = navOpen;
  const hasCompany = !!ctx;
  const guarded = useRef(false);
  useEffect(() => {
    if (!IS_MOBILE || !hasCompany) return;
    const guard = () => {
      history.pushState({ wazn: 1 }, '');
      guarded.current = true;
    };
    guard();
    const onPop = () => {
      if (document.querySelector('.modal-backdrop')) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        return guard();
      }
      if (navOpenRef.current) {
        setNavOpen(false);
        return guard();
      }
      if (trail.current.length || screenRef.current.key !== 'dashboard') {
        back();
        return guard();
      }
      guarded.current = false;
      notify('اكبس رجوع كمان مرة للخروج');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [hasCompany, back, notify]);
  // الكمبيوتر: زر الرجوع بالماوس (الجانبي) وAlt+← بيرجعوا للشاشة اللي قبل، إذا ما في نافذة مفتوحة
  useEffect(() => {
    if (IS_MOBILE || !hasCompany) return;
    const goBack = () => {
      if (document.querySelector('.modal-backdrop')) return;
      back();
    };
    const onMouse = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault();
        goBack();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        goBack();
      }
    };
    window.addEventListener('mouseup', onMouse);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mouseup', onMouse);
      window.removeEventListener('keydown', onKey);
    };
  }, [hasCompany, back]);
  // بعد «اكبس كمان مرة للخروج» إذا فتح شاشة تانية: منرجّع الخطوة الحارسة
  useEffect(() => {
    if (IS_MOBILE && hasCompany && !guarded.current) {
      history.pushState({ wazn: 1 }, '');
      guarded.current = true;
    }
  }, [screen, hasCompany]);
  // الوضع الداكن: تفضيل لكل جهاز
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('mizan.theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  useEffect(() => {
    document.documentElement.dataset['theme'] = theme;
    try {
      localStorage.setItem('mizan.theme', theme);
    } catch {
      // لا شيء
    }
  }, [theme]);
  const shortcuts = useRef<Record<string, string>>({});
  useEffect(() => {
    // اختصارات لوحة المفاتيح (تعمل مع العربية لأننا نقرأ مكان الزر لا الحرف)
    const onKey = (e: KeyboardEvent) => {
      if (!stateRef.current) return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') {
        e.preventDefault();
        setSearching(true);
        return;
      }
      const target = shortcuts.current[e.key];
      if (target && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setSearching(false);
        navigate(target);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  const splash = (
    <div className="splash">
      <img src={logo} alt="" />
      وزن
    </div>
  );
  if (!info) return splash;
  const toastEl = (
    <>
      <ConfirmHost />
      {unlocking && <MoneyUnlock onClose={() => setUnlocking(false)} />}
      <GroupSendHint />
      {toast && <div className={`toast ${toast.kind}`}>{toast.message}</div>}
    </>
  );
  const lic = info.license;

  // الجوال من المتصفح (مش من الأيقونة): منطلب يضيفو عالشاشة الرئيسية، إلا رابط الاتصال عن بعد (QR)
  if (gate && !info.session && !/^#c=/.test(location.hash)) {
    return (
      <>
        <InstallGate existing={webMode === 'local' || !lic.locked} onContinue={() => setGate(false)} />
        {toastEl}
      </>
    );
  }
  // البرنامج لا يفتح بدون ترخيص (إلا الاتصال بجهاز رئيسي مرخّص)
  if (!info.session) {
    return (
      <>
        {IS_WEB && (cloudCodeFromHash(location.hash) || (lic.locked && webMode !== 'local')) ? (
          <WebConnect
            notify={notify}
            onStandalone={() => {
              try {
                localStorage.setItem('wazn.web.mode', 'local');
              } catch {
                /* بيضل للجلسة */
              }
              if (location.hash) history.replaceState(null, '', location.pathname + location.search);
              setWebMode('local');
            }}
            onConnected={async () => {
              await loadInfo();
              setScreen({ key: 'dashboard' });
            }}
          />
        ) : lic.locked ? (
          <LockScreen info={info} onChanged={loadInfo} notify={notify} />
        ) : (
          <Welcome
            info={info}
            notify={notify}
            onOpened={async () => {
              await loadInfo();
              setScreen({ key: 'dashboard' });
            }}
            onLicense={loadInfo}
          />
        )}
        {!IS_WEB && <UpdateNotice update={lic.update} current={info.version} notify={notify} floating />}
        {toastEl}
      </>
    );
  }
  if (!ctx) return splash;
  // قوائم اختيار المواد (itemOptions) بتخفي الكمية إذا المستخدم ما إلو «رؤية كميات المخزون»
  setStockQtyVisible(ctx.can('stock.qty'));
  // «وزن المبسّط»: الرخصة بتفتح الشاشات السريعة بس
  setLiteNav(ctx.session.kind === 'local' && !!lic.lite);

  const visible = NAV.filter((n) => {
    if (typeof n === 'string') return true;
    return navAllowed(n, ctx);
  }).filter((n, i, arr) => typeof n !== 'string' || (arr[i + 1] !== undefined && typeof arr[i + 1] !== 'string'));
  // زر إخفاء الأرقام ما بيطبّق على شاشات الفاتورة نفسها
  setMaskHere(!UNMASKED_SCREENS.has(screen.key));
  const screens = visible.filter((n): n is NavItem => typeof n !== 'string');
  const alertCount = visibleAlerts(ctx.state, ctx.can).filter((a) => a.level !== 'info').length;
  const allowed = new Set(screens.map((n) => n.key));
  const navKeys = new Set(NAV.filter((n): n is NavItem => typeof n !== 'string').map((n) => n.key));
  // الشاشات المخفية عن هالمستخدم (أو شاشة مربوطة فيها) ما بتنفتح حتى لو حدا وصلها من زر تاني
  const hiddenFor = (key: string) => {
    const hidden = ctx.user.role !== 'owner' ? (ctx.user.hiddenScreens ?? []) : [];
    if (!hidden.length) return false;
    const k = navKeys.has(key) ? key : SCREEN_PARENT[key];
    return !!k && k !== 'dashboard' && hidden.includes(k);
  };
  shortcuts.current = Object.fromEntries(Object.entries(SHORTCUTS).filter(([, key]) => allowed.has(key)));

  return (
    <Company.Provider value={ctx}>
      <div className={`shell ${navOpen ? 'nav-open' : ''}`} style={{ ['--activity' as string]: ctx.profile.color }}>
        {IS_MOBILE && (
          <header className="mobile-bar">
            <button className="icon menu" aria-label="القائمة" onClick={() => setNavOpen(true)}>
              <Icon name="menu" size={22} />
            </button>
            <strong>{screens.find((n) => n.key === screen.key)?.label ?? 'وزن'}</strong>
            <button className="icon" aria-label={moneyHidden ? 'إظهار الأرقام' : 'إخفاء الأرقام'} onClick={toggleMoney}>
              <Icon name={moneyHidden ? 'eye-off' : 'eye'} size={20} />
            </button>
            <button className="icon" aria-label="بحث" onClick={() => setSearching(true)}>
              <Icon name="search" size={20} />
            </button>
            <button className="icon" aria-label="المساعد" onClick={openAssistant}>
              <Icon name="sparkles" size={20} />
            </button>
          </header>
        )}
        {IS_MOBILE && navOpen && <div className="nav-backdrop" onClick={() => setNavOpen(false)} />}
        <aside className="sidebar" onClick={(e) => IS_MOBILE && (e.target as HTMLElement).closest('nav button, .close-company') && setNavOpen(false)}>
          <div className="brand">
            <div className="logo">
              <img src={logoSmall} alt="" className="logo-img" />
              وزن
            </div>
            <div className="company-name">
              <Icon name={ctx.profile.icon} size={16} /> {ctx.state.info?.name}
            </div>
            <div className="user-chip">
              {ctx.user.displayName} · {ROLE_NAMES[ctx.user.role]}
              {ctx.session.kind === 'remote' && <span title={ctx.session.address}> · متصل بالجهاز الرئيسي</span>}
            </div>
          </div>
          <button className="quick-search-button" data-tour="search" onClick={() => setSearching(true)}>
            <Icon name="search" size={16} /> بحث سريع {!IS_MOBILE && <kbd>Ctrl+K</kbd>}
          </button>
          <button className="quick-search-button assistant-nav" onClick={openAssistant}>
            <Icon name="sparkles" size={16} /> اسأل المساعد {!IS_MOBILE && <kbd>Ctrl+J</kbd>}
          </button>
          <nav>
            {visible.map((n) =>
              typeof n === 'string' ? (
                <div key={n} className="nav-group">
                  {n}
                </div>
              ) : (
                <button key={n.key} data-nav={n.key} className={screen.key === n.key ? 'active' : ''} onClick={() => navigate(n.key)}>
                  <Icon name={n.icon} className="nav-icon" />
                  {n.label}
                  {n.key === 'alerts' && alertCount > 0 && <span className="nav-count" aria-label={`${alertCount} تنبيه`}>{alertCount}</span>}
                  {!IS_MOBILE && SHORTCUT_OF[n.key] && <kbd className="nav-kbd">{SHORTCUT_OF[n.key]}</kbd>}
                </button>
              ),
            )}
          </nav>
          {ctx.session.kind === 'local' && (
            <div className={`license-badge ${lic.daysLeft !== null && lic.daysLeft !== undefined && lic.daysLeft <= 7 ? 'warn' : ''}`}>
              {lic.planName}
              {lic.lite && <small data-lite> · مبسّط</small>}
              {lic.daysLeft !== null && lic.daysLeft !== undefined && <small> · متبقٍ {lic.daysLeft} يوم</small>}
            </div>
          )}
          {!IS_WEB && <UpdateNotice update={lic.update} current={info.version} notify={notify} />}
          {!IS_MOBILE && (
            <button className={`theme-toggle money-toggle ${moneyHidden ? 'on' : ''}`} title={moneyHidden ? 'إظهار الأرقام' : 'إخفاء الأرقام (المبالغ والمصاري)'} onClick={toggleMoney} data-money-toggle>
              <Icon name={moneyHidden ? 'eye-off' : 'eye'} size={16} /> {moneyHidden ? 'إظهار الأرقام' : 'إخفاء الأرقام'}
            </button>
          )}
          <button className="theme-toggle" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} /> {theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}
          </button>
          <button
            className="ghost close-company"
            onClick={async () => {
              await api.close();
              await loadInfo();
            }}
          >
            <Icon name="logout" size={16} /> تسجيل الخروج
          </button>
        </aside>
        {IS_MOBILE && (
          <nav className="bottom-nav" aria-label="القائمة السريعة">
            {[
              screens.find((n) => n.key === 'dashboard'),
              screens.find((n) => n.key === 'sitejobs') ?? screens.find((n) => n.key === 'shipments') ?? screens.find((n) => n.key === 'stoneblocks') ?? screens.find((n) => n.key === 'poultry') ?? screens.find((n) => n.key === 'printjobs') ?? screens.find((n) => n.key === 'bookings') ?? screens.find((n) => n.key === 'solar') ?? screens.find((n) => n.key === 'pos') ?? screens.find((n) => n.key === 'restaurant') ?? screens.find((n) => n.key === 'sale'),
              screens.find((n) => n.key === 'invoices'),
              screens.find((n) => n.key === 'debts') ?? screens.find((n) => n.key === 'items'),
            ]
              .filter((n): n is NavItem => !!n)
              .map((n) => (
                <button key={n.key} className={screen.key === n.key ? 'active' : ''} onClick={() => !justClosedModal() && navigate(n.key)}>
                  <Icon name={n.icon} size={22} />
                  <span>{n.key === 'dashboard' ? 'الرئيسية' : n.key === 'sitejobs' ? 'المشاريع' : n.key === 'shipments' ? 'الشحنات' : n.key === 'stoneblocks' ? 'الكتل' : n.key === 'poultry' ? 'الفروج' : n.key === 'printjobs' ? 'الطلبات' : n.key === 'bookings' ? 'الحجوزات' : n.key === 'solar' ? 'المنظومات' : n.key === 'pos' || n.key === 'restaurant' || n.key === 'sale' ? 'البيع' : n.key === 'invoices' ? 'الفواتير' : n.label}</span>
                </button>
              ))}
            <button className={navOpen ? 'active' : ''} onClick={() => !justClosedModal() && setNavOpen(true)}>
              <Icon name="menu" size={22} />
              <span>المزيد</span>
            </button>
          </nav>
        )}
        <Tour />
        <main className="content" ref={mainRef}>
          {lic.message && !lic.locked && <div className="banner">{lic.message}</div>}
          {lic.trial && !lic.locked && ctx.session.kind === 'local' && <TrialBar daysLeft={lic.daysLeft} />}
          {ctx.session.cloud?.offline && (
            <div className="banner">
              الجهاز الرئيسي مطفي حالياً. عم تشتغل على آخر نسخة وصلت{ctx.session.cloud.syncedAt ? ` (${new Date(ctx.session.cloud.syncedAt).toLocaleString('ar-SY', { dateStyle: 'short', timeStyle: 'short' })})` : ''}. العمليات الجديدة بتنحفظ وبتتنفّذ عليه لما يرجع
              {ctx.session.cloud.pending > 0 ? ` (${ctx.session.cloud.pending} بالانتظار)` : ''}.
            </div>
          )}
          {!ctx.session.cloud?.offline && (ctx.session.cloud?.pending ?? 0) > 0 && <div className="banner">رجع الجهاز الرئيسي، وعم تتنفّذ عليه العمليات اللي انعملت وهو مطفي ({ctx.session.cloud!.pending})…</div>}
          {ctx.session.viaRecovery && <div className="banner bad">دخلت برمز الاسترداد. غيّر كلمة السر الآن من الإعدادات ← حسابي.</div>}
          <OpenInvoices />
          <ErrorBoundary resetKey={`${screen.key}:${screen.param ?? ''}`}>
            {liteBlocked(screen.key) ? (
              <div className="empty-state card" data-lite-locked>
                <h3>هالقسم مش بوزن المبسّط</h3>
                <p className="muted">نسختك «وزن المبسّط» فيها الأشياء السريعة: البيع، الديون، العملاء، الصندوق والمواد. لتفتح كل الأقسام رقّي لوزن الكامل من عند البائع، وبياناتك كلها بتضل متل ما هي.</p>
              </div>
            ) : hiddenFor(screen.key) ? (
              <div className="empty-state card">
                <h3>هالقسم مقفول على حسابك</h3>
                <p className="muted">صاحب المحل مخبّيه عنك من المستخدمين والصلاحيات.</p>
              </div>
            ) : (
              <Screen key={moneyHidden && !UNMASKED_SCREENS.has(screen.key) ? 'hidden' : 'shown'} screen={screen} />
            )}
          </ErrorBoundary>
        </main>
      </div>
      {searching && <QuickSearch screens={screens} onClose={() => setSearching(false)} />}
      <Assistant screens={screens} />
      {toastEl}
    </Company.Provider>
  );
}

/** شاشات بتضل بالأرقام حتى لو الأرقام مخفية: الفواتير وعروض الأسعار ونقاط البيع. */
const UNMASKED_SCREENS = new Set(['pos', 'restaurant', 'restaurant-live', 'kitchen', 'sale', 'purchase', 'sale_return', 'purchase_return', 'invoice', 'quote']);

/** «إظهار الأرقام»: بيطلب كلمة سر المستخدم اللي فاتح. */
function MoneyUnlock({ onClose }: { onClose: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const res = await api.call<boolean>('checkMyPassword', pw);
      if (res.value) {
        moneyMask.set(false);
        onClose();
      } else setErr('كلمة السر غلط');
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="إظهار الأرقام" onClose={onClose} width={380}>
      <form onSubmit={submit} data-money-unlock>
        <label>
          اكتب كلمة سر حسابك
          <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />
        </label>
        {err && <p className="error">{err}</p>}
        <div className="form-actions">
          <button className="primary" disabled={busy || !pw}>
            إظهار
          </button>
          <button type="button" onClick={onClose}>
            إلغاء
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Screen({ screen }: { screen: { key: string; param?: string } }) {
  const p = screen.param;
  switch (screen.key) {
    case 'pos':
      return <Pos {...(p ? { param: p } : {})} />;
    case 'reservations':
      return <Reservations />;
    case 'restaurant':
      return <Restaurant />;
    case 'kitchen':
      return <KitchenDisplay />;
    case 'restaurant-live':
      return <RestaurantLive />;
    case 'sale':
    case 'purchase':
    case 'sale_return':
    case 'purchase_return':
      return <InvoiceEditor key={`${screen.key}-${p ?? ''}`} kind={screen.key} {...(p?.startsWith('draft:') ? { draftId: p.slice(6) } : p?.startsWith('sd:') ? { savedDraftId: p.slice(3) } : p?.startsWith('prefill:') ? { prefill: true } : p ? { editId: p } : {})} />;
    case 'invoices':
      return <Invoices key={p ?? ''} {...(p ? { initial: p } : {})} />;
    case 'invoice':
      return <InvoiceView id={p!} />;
    case 'repairs':
      return <Repairs />;
    case 'repair':
      return <RepairEditor key={p ?? 'new'} {...(p ? { id: p } : {})} />;
    case 'appointments':
      return <Appointments />;
    case 'quotes':
      return <Quotes />;
    case 'quote':
      return <QuoteEditor key={p ?? 'new'} {...(p ? { id: p } : {})} />;
    case 'tailor':
      return <TailorOrders />;
    case 'tailor-order':
      return <TailorEditor key={p ?? 'new'} {...(p ? { id: p } : {})} />;
    case 'sitejobs':
      return <SiteJobs />;
    case 'shipments':
      return <Shipments />;
    case 'stoneblocks':
      return <StoneBlocks />;
    case 'poultry':
      return <Poultry />;
    case 'printjobs':
      return <PrintJobs />;
    case 'dealers':
      return <Dealers />;
    case 'bookings':
      return <HallBookings />;
    case 'netsubs':
      return <NetSubs />;
    case 'topups':
      return <Topups />;
    case 'fx':
      return <FxDesk />;
    case 'remittances':
      return <Remittances />;
    case 'solar':
      return <Solar />;
    case 'sitejob':
      return <SiteJobEditor key={p ?? 'new'} {...(p ? { id: p } : {})} />;
    case 'devices':
      return <DeviceLookup key={p ?? ''} {...(p ? { serial: p } : {})} />;
    case 'installments':
      return <Installments />;
    case 'trade-in':
      return <TradeIn />;
    case 'used-devices':
      return <UsedDevices />;
    case 'pc-build':
      return <PcBuild />;
    case 'workshop':
      return <Workshop key={p ?? ''} {...(p ? { tab: p } : {})} />;
    case 'work-order':
      return <WorkOrderEditor key={p ?? 'new'} {...(p ? { id: p } : {})} />;
    case 'vehicles':
      return <Vehicles />;
    case 'lists':
      return <ListPrices />;
    case 'pricelist':
      return <PriceList />;
    case 'items':
      return <Items key={p ?? ''} {...(p ? { initialQuery: p } : {})} />;
    case 'stock':
      return <StockOps {...(p ? { tab: p } : {})} />;
    case 'cashbox':
      return <CashBox />;
    case 'statement':
      return <Statements key={p ?? ''} {...(p ? { initial: p } : {})} />;
    case 'itemwatch':
      return <ItemWatch key={p ?? ''} {...(p ? { initialItem: p } : {})} />;
    case 'production':
      return <Production />;
    case 'formulas':
      return <Formulas />;
    case 'woodlots':
      return <WoodLots />;
    case 'hauls':
      return <Hauls />;
    case 'parties':
      return <Parties {...(p ? { focus: p } : {})} />;
    case 'debts':
      return <Debts {...(p ? { param: p } : {})} />;
    case 'marketers':
      return <Marketers />;
    case 'partners':
      return <Partners key={p ?? ''} {...(p ? { tab: p } : {})} />;
    case 'cashjournal':
      return <CashJournal />;
    case 'pricelists':
      return <PriceLists />;
    case 'management':
      return <Management />;
    case 'learn':
      return <Learn />;
    case 'alerts':
      return <Alerts />;
    case 'recurring':
      return <Recurring />;
    case 'pricing':
      return <Pricing />;
    case 'vouchers':
      return <Vouchers key={p ?? ''} {...(p === 'payment' || p === 'receipt' ? { initialKind: p } : p?.startsWith('edit:') ? { editId: p.slice(5) } : {})} />;
    case 'rates':
      return <Rates />;
    case 'reports':
      return <Reports {...(p ? { tab: p } : {})} />;
    case 'journal':
      return <Journal key={p ?? ''} {...(p?.startsWith('edit:') ? { editId: p.slice(5) } : {})} />;
    case 'accounts':
      return <Accounts />;
    case 'users':
      return <Users />;
    case 'settings':
      return <Settings {...(p ? { tab: p } : {})} />;
    default:
      return <Dashboard />;
  }
}
