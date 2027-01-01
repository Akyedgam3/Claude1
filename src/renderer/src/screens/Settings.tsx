import { LangSwitch } from '../components/LangSwitch';
import { useEffect, useState } from 'react';
import { ACTIVITIES, ACTIVITY_LIST, ALL_FEATURES, cashBoxes, DEFAULT_SCALE, FEATURE_INFO, findRate, healthCheck, type CompanyState, type HealthReport, type Activity, type ActivityCustomization, type Feature, type Paper, type PrintSettings, type ReceiptSettings } from '../../../core';
import { Icon } from '../components/icons';
import { ActivityPicker } from '../components/ActivityPicker';
import { startTour } from '../components/Tour';
import { CommercialDoc, QrImage, sampleModel } from '../components/CommercialDoc';
import { useLinesAsTable } from '../mobileLines';
import { api, currencyName, dateText, money, inputToRate, IS_MOBILE, rateInverted, rateToInput, today, useCompany, type BackupLocation, type LanStatus } from '../api';
import { PAPER_NAMES } from '../components/print';
import { sampleReceipt, ThermalReceipt } from '../components/ThermalReceipt';
import { askConfirm, Field, Modal, PageHeader, Tabs } from '../components/ui';
import { CloudTab } from '../cloud/CloudTab';
import { SiteLinkTab } from '../components/SiteLink';
import { DEFAULT_REMINDER, reminderText } from '../components/whatsapp';
import { CollectAutoCard } from '../components/CollectAuto';
import { KeyboardCheck } from '../components/KeyboardCheck';
import { ReferralCard } from '../components/Referral';
import { PoleDisplayCard } from '../components/PoleDisplay';
import { ScaleCard } from '../components/Scale';

type Tab = 'company' | 'customize' | 'print' | 'receipt' | 'taxes' | 'lan' | 'cloud' | 'site' | 'backup' | 'period' | 'account' | 'license' | 'reset' | 'health';

export function Settings({ tab: initial }: { tab?: string }) {
  const { can, session, user } = useCompany();
  const [tab, setTab] = useState<Tab>((initial as Tab) ?? (can('settings.manage') ? 'company' : 'account'));
  const local = session.kind === 'local';
  return (
    <div className="page">
      <PageHeader title="الإعدادات">
        <LangSwitch />
        <button onClick={startTour}>
          <Icon name="sparkles" size={16} /> الجولة التعريفية
        </button>
      </PageHeader>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'company', label: 'الشركة', hidden: !can('settings.manage') },
          { key: 'customize', label: 'تخصيص النشاط', hidden: !can('settings.manage') },
          { key: 'print', label: 'الطباعة والفواتير', hidden: !can('settings.manage') },
          { key: 'receipt', label: 'الإيصال وشاشة الزبون', hidden: !can('settings.manage') },
          { key: 'taxes', label: 'الضرائب والمخزون', hidden: !can('settings.manage') },
          { key: 'lan', label: 'الشبكة المحلية', hidden: IS_MOBILE || !local || !can('settings.manage') },
          { key: 'cloud', label: 'الاتصال عن بعد', hidden: !local || !can('settings.manage') },
          { key: 'site', label: 'ربط الموقع (API)', hidden: !local || !can('settings.manage') },
          { key: 'backup', label: 'النسخ الاحتياطي', hidden: (!local && !IS_MOBILE && !session.cloud) || !can('backup.manage') },
          { key: 'period', label: 'إقفال الفترات', hidden: !can('period.close') },
          { key: 'account', label: 'حسابي' },
          { key: 'license', label: 'الترخيص', hidden: !local || user.role !== 'owner' },
          { key: 'health', label: 'فحص البيانات', hidden: !can('settings.manage') && !can('reports.financial') },
          { key: 'reset', label: 'تصفير الشركة', hidden: !local || user.role !== 'owner' },
        ]}
      />
      {tab === 'company' && <CompanyTab />}
      {tab === 'customize' && <CustomizeTab />}
      {tab === 'print' && <PrintTab />}
      {tab === 'receipt' && <ReceiptTab />}
      {tab === 'taxes' && <TaxesTab />}
      {tab === 'lan' && <LanTab />}
      {tab === 'cloud' && <CloudTab />}
      {tab === 'site' && <SiteLinkTab />}
      {tab === 'backup' && <BackupTab />}
      {tab === 'period' && <PeriodTab />}
      {tab === 'account' && <AccountTab />}
      {tab === 'license' && <LicenseTab />}
      {tab === 'reset' && <ResetTab />}
      {tab === 'health' && <HealthTab />}
      {tab === 'health' && <KeyboardCheck />}
    </div>
  );
}

function CompanyTab() {
  const { state, call, notify, profile, user } = useCompany();
  const [baseOpen, setBaseOpen] = useState(false);
  const c = state.info!;
  const [f, setF] = useState({ name: c.name, phone: c.phone ?? '', address: c.address ?? '', taxNumber: c.taxNumber ?? '', vatNumber: c.vatNumber ?? '' });
  return (
    <section className="card">
      <p className="muted">
        نوع النشاط: {profile.name} · العملة الأساسية: {currencyName(state, c.baseCurrency)}
        {user?.role === 'owner' && (
          <>
            {' '}
            <button type="button" className="link" data-change-base onClick={() => setBaseOpen(true)}>
              تغيير العملة الأساسية
            </button>
          </>
        )}
      </p>
      {baseOpen && <ChangeBaseCurrency onClose={() => setBaseOpen(false)} />}
      {state.currencies.SYP?.decimals === 2 && <LiraChoice />}
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await call('updateCompany', f)) notify('تم الحفظ');
        }}
      >
        <Field label="الاسم">
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="الهاتف">
          <input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} dir="ltr" />
        </Field>
        <Field label="العنوان">
          <input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
        </Field>
        <Field label="الرقم الضريبي (بينطبع عالفواتير والإيصال)">
          <input value={f.vatNumber} onChange={(e) => setF({ ...f, vatNumber: e.target.value })} dir="ltr" placeholder="اكتبه هون واكبس حفظ" />
        </Field>
        <Field label="السجل التجاري (اختياري، بينطبع كمان)">
          <input value={f.taxNumber} onChange={(e) => setF({ ...f, taxNumber: e.target.value })} dir="ltr" />
        </Field>
        <div className="form-actions wide">
          <button className="primary">حفظ</button>
        </div>
      </form>
      <label className="check" style={{ marginTop: 14 }}>
        <input
          type="checkbox"
          checked={!!c.noNegativeCash}
          onChange={async (e) => {
            const v = e.target.checked;
            if ((await call('updateCompany', { noNegativeCash: v })) !== null) notify(v ? 'انفعّل منع الرصيد السالب: ما بيصير تطلّع من الصندوق كاش أكتر من الموجود' : 'انطفى منع الرصيد السالب للصناديق');
          }}
        />
        <span>امنع الرصيد السالب للصناديق (ما يسمح تطلّع من الصندوق كاش أكتر من الموجود — البنك مستثنى)</span>
      </label>
    </section>
  );
}

/** تغيير العملة الأساسية (طلب زبون «بدي حوّل من سوري لدولار»): كل التاريخ بيتحوّل بسعر يوم كل مستند (core/rebase.ts). */
function ChangeBaseCurrency({ onClose }: { onClose: () => void }) {
  const { state, call, notify } = useCompany();
  const from = state.info!.baseCurrency;
  const options = Object.values(state.currencies).filter((x) => x.code !== from);
  const [to, setTo] = useState(options.find((x) => x.code === 'USD')?.code ?? options[0]?.code ?? '');
  const current = (code: string) => {
    const r = code ? findRate(state, code, today()) : undefined;
    return r ? String(rateToInput(state, code, r)) : '';
  };
  const [typed, setTyped] = useState(() => current(to));
  const [busy, setBusy] = useState(false);
  const inverted = to ? rateInverted(state, to) : false;
  const name = (code: string) => currencyName(state, code);
  const value = Number(typed.replace(/,/g, ''));
  const run = async () => {
    if (!to || !(value > 0)) return notify('اكتب سعر الصرف لليوم', 'error');
    const ok = await askConfirm(`رح تصير العملة الأساسية ${name(to)} بدل ${name(from)}، وكل الحسابات والتقارير القديمة بتتحوّل بسعر يوم كل فاتورة وسند. الأرصدة بعملاتها (الصناديق والزباين) ما بتتغيّر. رح نعمل نسخة احتياطية قبل. متأكد؟`);
    if (!ok) return;
    setBusy(true);
    try {
      if (!(await api.backup(false).catch(() => null))) {
        if (!(await askConfirm('ما قدرنا نعمل نسخة احتياطية. بتكمّل بدونها؟'))) return;
      }
      const rate = inputToRate(state, to, value);
      if ((await call('changeBaseCurrency', to, rate, today())) !== null) {
        notify(`صارت العملة الأساسية ${name(to)}`);
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="تغيير العملة الأساسية" onClose={onClose} width={520}>
      <div className="change-base">
        <p className="muted">
          العملة الأساسية هي اللي بتنحسب فيها الأرباح والتقارير وقيمة المخزون. لما تغيّرها، كل الحركات القديمة بتتحوّل بسعر صرف يومها (من جدول أسعار الصرف)، فالربح بيطلع بالعملة الجديدة متل ما كان وقتها. الفواتير
          والصناديق وحسابات الزباين بتضل بعملاتها متل ما هي، والصندوق الرئيسي بيصير صندوق {name(from)}.
        </p>
        <Field label="العملة الأساسية الجديدة">
          <select
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setTyped(current(e.target.value));
            }}
          >
            {options.map((x) => (
              <option key={x.code} value={x.code}>
                {name(x.code)}
              </option>
            ))}
          </select>
        </Field>
        {to && (
          <Field label={inverted ? `سعر اليوم: 1 ${name(from)} = كم ${name(to)}؟` : `سعر اليوم: 1 ${name(to)} = كم ${name(from)}؟`}>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="decimal" dir="ltr" data-base-rate />
          </Field>
        )}
        <p className="muted">إذا في أيام ما إلها سعر صرف بالجدول، بينستعمل هالسعر.</p>
        <div className="form-actions">
          <button className="primary" disabled={busy || !to} onClick={() => void run()} data-base-apply>
            {busy ? 'لحظة…' : 'غيّر العملة الأساسية'}
          </button>
          <button onClick={onClose}>إلغاء</button>
        </div>
      </div>
    </Modal>
  );
}

/** «بتشتغل بالليرة الجديدة ولا القديمة؟» — عرض بس: نفس المبالغ المخزّنة، بالقديمة بتطلع بالأصفار (×100) وبدون كسور. */
function LiraChoice() {
  const { state, call, notify } = useCompany();
  const old = !!state.info!.oldLira;
  const set = async (v: boolean) => {
    if (v === old) return;
    if ((await call('updateCompany', { oldLira: v })) !== null) notify(v ? 'صارت المبالغ بالليرة القديمة (بالأصفار)' : 'صارت المبالغ بالليرة الجديدة (بدون الصفرين)');
  };
  return (
    <div className="lira-choice">
      <b>بأي ليرة بتشتغل؟</b>
      <div className="lira-options" role="radiogroup" aria-label="الليرة">
        <label className={!old ? 'on' : ''}>
          <input type="radio" name="lira" checked={!old} onChange={() => void set(false)} />
          <span>
            <strong>الليرة الجديدة</strong>
            <small>بعد حذف الصفرين: 1,000 ل.س</small>
          </span>
        </label>
        <label className={old ? 'on' : ''}>
          <input type="radio" name="lira" checked={old} onChange={() => void set(true)} />
          <span>
            <strong>الليرة القديمة</strong>
            <small>بالأصفار: 100,000 ل.س</small>
          </span>
        </label>
      </div>
      <small className="muted">التبديل بيغيّر طريقة عرض وكتابة المبالغ بس (الفواتير والتقارير والطباعة وسعر الصرف)، وما بيغيّر ولا قرش بحساباتك. فيك ترجع بأي وقت.</small>
    </div>
  );
}

/** حرية كاملة: كل محل يشغّل الميزات التي يحتاجها ويكتب تصنيفاته ووحداته وحقوله. */
function CustomizeTab() {
  const { state, call, notify } = useCompany();
  const info = state.info!;
  const [activity, setActivity] = useState<Activity>(info.activity ?? 'general');
  const base = ACTIVITIES[activity];
  const c = info.customize ?? {};
  const initialFeatures = new Set<Feature>([...base.features.filter((f) => !(c.featuresOff ?? []).includes(f)), ...((c.featuresOn ?? []) as Feature[])]);
  const [features, setFeatures] = useState<Set<Feature>>(initialFeatures);
  const [categories, setCategories] = useState<string[]>(c.categories ?? base.categories);
  const [units, setUnits] = useState<string[]>(c.units ?? base.units);
  const [attributes, setAttributes] = useState<string[]>(c.attributes ?? base.attributes ?? []);
  const [itemLabel, setItemLabel] = useState(c.itemLabel ?? '');
  const [itemsLabel, setItemsLabel] = useState(c.itemsLabel ?? '');

  const changeActivity = (a: Activity) => {
    setActivity(a);
    // عند تغيير النشاط نقترح ميزاته وقوائمه، ويبقى للمستخدم تعديلها
    setFeatures(new Set(ACTIVITIES[a].features));
    setCategories(ACTIVITIES[a].categories);
    setUnits(ACTIVITIES[a].units);
    setAttributes(ACTIVITIES[a].attributes ?? []);
  };

  const usedBy = (cat: string) => Object.values(state.items).filter((i) => (i.category ?? '').trim() === cat).length;
  // تعديل الاسم والحذف بيمشوا عالمواد فوراً (مش بس عالقائمة)
  const renameCategory = async (from: string, to: string) => {
    const r = await call<number>('renameCategory', from, to);
    if (!r) return false;
    const n = r.value;
    setCategories((list) => [...new Set(list.map((x) => (x === from ? to : x)))]);
    notify(n ? `تعدّل التصنيف على ${n} مادة` : 'تعدّل اسم التصنيف');
    return true;
  };
  const removeCategory = async (cat: string) => {
    const n = usedBy(cat);
    if (!n) return setCategories((list) => list.filter((x) => x !== cat));
    if (!(await askConfirm(`في ${n} مادة على تصنيف «${cat}». إذا حذفته بيصيروا بدون تصنيف (المواد نفسها ما بتنحذف). متأكد؟`))) return;
    if (!(await call<number>('renameCategory', cat, ''))) return;
    setCategories((list) => list.filter((x) => x !== cat));
    notify(`انحذف التصنيف وصارت ${n} مادة بدون تصنيف`);
  };

  const save = async () => {
    const b = ACTIVITIES[activity];
    const customize: ActivityCustomization = {
      featuresOn: ALL_FEATURES.filter((f) => features.has(f) && !b.features.includes(f)),
      featuresOff: b.features.filter((f) => !features.has(f)),
      categories,
      units,
      attributes,
      ...(itemLabel.trim() ? { itemLabel: itemLabel.trim() } : {}),
      ...(itemsLabel.trim() ? { itemsLabel: itemsLabel.trim() } : {}),
    };
    if (await call('updateCompany', { activity, customize })) notify('تم حفظ التخصيص. القوائم والشاشات تحدّثت.');
  };

  return (
    <>
      <section className="card">
        <h3>نوع النشاط</h3>
        <p className="muted">تغيير النشاط لا يمس الحسابات أو الفواتير؛ يغيّر فقط الشاشات والاقتراحات.</p>
        <ActivityPicker value={activity} onChange={(id) => changeActivity(id)} preview={false} />
      </section>
      <section className="card">
        <h3>الميزات والشاشات</h3>
        <p className="muted">شغّل أي ميزة تحتاجها حتى لو لم تكن من نشاطك (مثلاً مواعيد لمحل خياطة، أو أصناف مركّبة لمحل عادي).</p>
        <div className="feature-grid">
          {ALL_FEATURES.map((f) => (
            <label key={f} className={`feature-toggle ${features.has(f) ? 'on' : ''}`}>
              <input
                type="checkbox"
                checked={features.has(f)}
                onChange={(e) => {
                  const next = new Set(features);
                  if (e.target.checked) next.add(f);
                  else next.delete(f);
                  setFeatures(next);
                }}
              />
              <span>
                <strong>{FEATURE_INFO[f].name}</strong>
                <small>{FEATURE_INFO[f].description}</small>
              </span>
            </label>
          ))}
        </div>
      </section>
      <div className="two-col">
        <section className="card">
          <h3>تصنيفات المواد</h3>
          <p className="muted">اكبس على اسم التصنيف لتعدّله: بيتعدّل عكل المواد اللي عليه.</p>
          <ListEditor values={categories} onChange={setCategories} placeholder="تصنيف جديد" onRename={renameCategory} onRemove={removeCategory} />
        </section>
        <section className="card">
          <h3>الوحدات</h3>
          <ListEditor values={units} onChange={setUnits} placeholder="وحدة جديدة (متر، طقم...)" />
        </section>
        <section className="card">
          <h3>حقول إضافية لكل مادة</h3>
          <p className="muted">تظهر في نموذج المادة (مثلاً: اللون، المقاس، بلد المنشأ، رقم الموديل).</p>
          <ListEditor values={attributes} onChange={setAttributes} placeholder="اسم الحقل" />
        </section>
        <section className="card form-grid">
          <h3 className="wide">التسميات</h3>
          <Field label={`اسم المادة الواحدة (الافتراضي: ${ACTIVITIES[activity].itemLabel})`}>
            <input value={itemLabel} onChange={(e) => setItemLabel(e.target.value)} />
          </Field>
          <Field label={`اسم قائمة المواد (الافتراضي: ${ACTIVITIES[activity].itemsLabel})`}>
            <input value={itemsLabel} onChange={(e) => setItemsLabel(e.target.value)} />
          </Field>
        </section>
      </div>
      <div className="form-actions">
        <button className="primary big" onClick={save}>
          حفظ التخصيص
        </button>
      </div>
    </>
  );
}

function ListEditor({
  values,
  onChange,
  placeholder,
  onRename,
  onRemove,
}: {
  values: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
  /** إذا موجودة: الكبسة على العنصر بتفتح تعديل الاسم */
  onRename?: (from: string, to: string) => Promise<boolean>;
  onRemove?: (v: string) => void;
}) {
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<{ from: string; to: string } | null>(null);
  const add = () => {
    const v = text.trim();
    if (v && !values.includes(v)) onChange([...values, v]);
    setText('');
  };
  const rename = async () => {
    if (!editing || !onRename) return;
    const to = editing.to.trim();
    if (!to || to === editing.from) return setEditing(null);
    if (await onRename(editing.from, to)) setEditing(null);
  };
  return (
    <>
      <ul className="chips editable">
        {values.map((v) => (
          <li key={v}>
            {onRename ? (
              <button type="button" className="link chip-name" title="تعديل الاسم" onClick={() => setEditing({ from: v, to: v })}>
                {v}
              </button>
            ) : (
              v
            )}
            <button type="button" className="chip-x" title="حذف" aria-label={`حذف ${v}`} onClick={() => (onRemove ? onRemove(v) : onChange(values.filter((x) => x !== v)))}>
              <Icon name="close" size={12} />
            </button>
          </li>
        ))}
        {values.length === 0 && <li className="muted">فارغة</li>}
      </ul>
      <form
        className="with-button"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} />
        <button className="icon" title="إضافة" disabled={!text.trim()}>
          <Icon name="plus" size={16} />
        </button>
      </form>
      {editing && (
        <Modal title={`تعديل «${editing.from}»`} onClose={() => setEditing(null)}>
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              void rename();
            }}
          >
            <Field label="الاسم الجديد" wide>
              <input autoFocus value={editing.to} onChange={(e) => setEditing({ ...editing, to: e.target.value })} aria-label="الاسم الجديد" />
            </Field>
            <p className="muted wide">بيتغيّر الاسم عكل المواد اللي عليها هالتصنيف.</p>
            <div className="form-actions wide">
              <button className="primary" disabled={!editing.to.trim()}>
                حفظ الاسم
              </button>
              <button type="button" className="ghost" onClick={() => setEditing(null)}>
                إلغاء
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

/** تصميم الإيصال الحراري مع معاينة حية، ورسالة شاشة الزبون. */
function ReceiptTab() {
  const { state, call, notify, feature } = useCompany();
  const print = state.info!.print ?? {};
  const [r, setR] = useState<ReceiptSettings>(print.receipt ?? {});
  const [logo, setLogo] = useState<string | undefined>(print.logo);
  const restaurant = feature('tables');
  const flag = (k: keyof ReceiptSettings, label: string, def = true) => (
    <label className="check">
      <input type="checkbox" checked={(r[k] as boolean | undefined) ?? def} onChange={(e) => setR({ ...r, [k]: e.target.checked })} />
      {label}
    </label>
  );
  const save = async () => {
    if (await call('updateCompany', { print: { ...print, ...(logo ? { logo } : {}), receipt: r } })) notify('تم حفظ تصميم الإيصال');
  };
  const sample = sampleReceipt(state.currencies[state.info!.baseCurrency]?.symbol ?? '', !!restaurant, !!state.info!.print?.showConsumerPrice);
  return (
    <>
    <section className="card receipt-designer">
      <div>
        <h3>تصميم الإيصال الحراري</h3>
        <p className="muted">هاد الشكل اللي بيطلع على الطابعة الحرارية (80mm أو 58mm) بنقطة البيع{restaurant ? ' والمطعم' : ''}. المعاينة جنبك بتتغير مباشرة.</p>
        <div className="form-grid">
          <Field label="الشعار" wide>
            <div className="with-button">
              {logo && <img src={logo} alt="" className="logo-preview" />}
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 300_000) return notify('اختر صورة أصغر من 300 كيلوبايت', 'error');
                  const reader = new FileReader();
                  reader.onload = () => setLogo(String(reader.result));
                  reader.readAsDataURL(file);
                }}
              />
            </div>
          </Field>
          <Field label="حجم الشعار">
            <select value={r.logo ?? 'small'} onChange={(e) => setR({ ...r, logo: e.target.value as ReceiptSettings['logo'] })}>
              <option value="banner">كبير بعرض الورقة</option>
              <option value="small">صغير بالنص</option>
              <option value="none">بدون شعار</option>
            </select>
          </Field>
          <Field label="حجم الخط">
            <select value={r.fontSize ?? 'md'} onChange={(e) => setR({ ...r, fontSize: e.target.value as ReceiptSettings['fontSize'] })}>
              <option value="sm">صغير</option>
              <option value="md">وسط</option>
              <option value="lg">كبير</option>
            </select>
          </Field>
          <Field label="عرض الطباعة (إذا الأرقام عم تنقص من الطرف صغّره)">
            <select value={r.width80 ?? 70} onChange={(e) => setR({ ...r, width80: Number(e.target.value) })}>
              <option value={76}>ورق 80: 76mm (عريض)</option>
              <option value={72}>ورق 80: 72mm</option>
              <option value={70}>ورق 80: 70mm (افتراضي)</option>
              <option value={66}>ورق 80: 66mm</option>
              <option value={62}>ورق 80: 62mm (طابعة ضيقة)</option>
            </select>
          </Field>
          <Field label="رأس الإيصال (الاسم والعنوان)">
            <select value={r.align ?? 'center'} onChange={(e) => setR({ ...r, align: e.target.value as ReceiptSettings['align'] })}>
              <option value="center">بالنص</option>
              <option value="right">عاليمين</option>
            </select>
          </Field>
          <Field label="ترتيب الأصناف">
            <select value={r.layout ?? 'auto'} onChange={(e) => setR({ ...r, layout: e.target.value as ReceiptSettings['layout'] })}>
              <option value="auto">تلقائي (جدول، وبسطر لحالو إذا في عمود مستهلك بدون خطوط)</option>
              <option value="columns">أعمدة (الصنف، الكمية، السعر، الإجمالي)</option>
              <option value="stacked">الصنف بسطر لحالو وتحته الأرقام (أوضح)</option>
            </select>
          </Field>
          <Field label="شكل العنوان والصافي">
            <select value={r.titleStyle ?? 'plain'} onChange={(e) => setR({ ...r, titleStyle: e.target.value as ReceiptSettings['titleStyle'] })}>
              <option value="plain">خطوط منقطة</option>
              <option value="box">بإطار</option>
              <option value="dark">خلفية سودا (أوضح)</option>
            </select>
          </Field>
          <Field label="عنوان الإيصال">
            <input value={r.title ?? ''} onChange={(e) => setR({ ...r, title: e.target.value })} placeholder="فاتورة مبيع" />
          </Field>
          <Field label="أسطر تحت الاسم (عنوان، فرع...)">
            <textarea rows={2} value={r.header ?? ''} onChange={(e) => setR({ ...r, header: e.target.value })} placeholder="دمشق - المزة - جانب الجامع" />
          </Field>
        </div>
        <h4>شو يطلع على الإيصال</h4>
        <div className="toggles">
          {flag('showName', 'اسم المحل')}
          {flag('showContact', 'العنوان والهاتف')}
          {flag('showNumber', 'رقم الفاتورة')}
          {flag('showDate', 'التاريخ')}
          {flag('showTime', 'الوقت بالآخر')}
          {restaurant && flag('showTable', 'رقم الطاولة')}
          {restaurant && flag('showOrderType', 'سفري / توصيل')}
          {restaurant && flag('showCaptain', 'اسم الكابتن')}
          {restaurant && flag('showGuests', 'عدد الضيوف')}
          {flag('showCashier', 'اسم الكاشير')}
          {flag('showCustomer', 'اسم الزبون')}
          {flag('showPrice', 'عمود سعر الوحدة')}
          {state.info!.print?.showConsumerPrice && flag('showConsumer', 'عمود سعر المستهلك')}
          {flag('showLineDiscount', 'خصم السطر تحت الصنف')}
          {flag('showCode', 'رمز المادة تحت الاسم', false)}
          {flag('showPaid', 'المقبوض والباقي والحساب السابق')}
          {flag('showWords', 'المبلغ كتابة', false)}
          {flag('showHeaderRow', 'عناوين الأعمدة')}
          {flag('showQtyTotal', 'مجموع الكمية')}
          {flag('hideDecimals', 'بدون كسور (1,130 بدل 1,130.00)', false)}
          {flag('boldNumbers', 'أرقام عريضة (أوضح عالطابعة)', false)}
          {flag('grid', 'جدول بخطوط', false)}
          {flag('showQr', 'رمز QR', false)}
          {flag('showExtraQrs', 'رموز QR الإضافية (واتساب، شام كاش...)')}
        </div>
        <div className="form-grid">
          <Field label="نص قبل رقم التواصل">
            <input value={r.contactLabel ?? ''} onChange={(e) => setR({ ...r, contactLabel: e.target.value })} placeholder="للتوصيات والاستفسار" />
          </Field>
          <Field label="رقم التواصل">
            <input className="ltr" value={r.contactPhone ?? ''} onChange={(e) => setR({ ...r, contactPhone: e.target.value })} placeholder="0933 000 000" />
          </Field>
          <Field label="رسالة الشكر">
            <input value={r.thanks ?? ''} onChange={(e) => setR({ ...r, thanks: e.target.value })} placeholder="شكراً لزيارتكم" />
          </Field>
          <Field label="نص إضافي بالآخر">
            <textarea rows={2} value={r.footer ?? ''} onChange={(e) => setR({ ...r, footer: e.target.value })} placeholder="واي فاي: Wazn2026" />
          </Field>
        </div>
        <h4>شاشة الزبون</h4>
        <p className="muted">شاشة تانية موصولة بالكمبيوتر، بيشوف عليها الزبون طلبه والمبلغ وهو عم ينحسب. بتفتحها من زر «شاشة الزبون» بنقطة البيع{restaurant ? ' أو بشاشة الطلب' : ''}.</p>
        <Field label="رسالة الترحيب (لما ما في طلب)">
          <input value={r.displayWelcome ?? ''} onChange={(e) => setR({ ...r, displayWelcome: e.target.value })} placeholder={`أهلاً وسهلاً بكم في ${state.info!.name}`} />
        </Field>
        <div className="form-actions">
          <button className="primary" onClick={() => void save()}>
            حفظ التصميم
          </button>
        </div>
      </div>
      <div className="preview-col">
        <div className="thermal-preview">
          <ThermalReceipt data={sample} preview={r} {...(logo ? { logo } : {})} />
        </div>
      </div>
    </section>
    <PoleDisplayCard />
    <ScaleCard />
    </>
  );
}

function PrintTab() {
  const { state, call, notify } = useCompany();
  const [p, setP] = useState<PrintSettings>(state.info!.print ?? { showAmountInWords: true });
  const [printers, setPrinters] = useState<{ name: string; label: string }[]>([]);
  useEffect(() => {
    api.printers().then(setPrinters).catch(() => setPrinters([]));
  }, []);
  const papers = Object.keys(PAPER_NAMES) as Paper[];
  const printerSelect = (kind: 'invoice' | 'receipt' | 'kitchen' | 'label', label: string) => (
    <Field label={label}>
      <select
        aria-label={label}
        value={p.printers?.[kind] ?? ''}
        onChange={async (e) => {
          // الطابعة بتنحفظ فوراً (كان لازم «حفظ» آخر الصفحة، فالزبون يختارها ويطلع وما تنحفظ)
          const printers = { ...p.printers, [kind]: e.target.value || undefined };
          setP({ ...p, printers });
          if (await call('updateCompany', { print: { ...(state.info!.print ?? {}), printers } })) notify(e.target.value ? 'انحفظت الطابعة' : 'رح يسألك عن الطابعة وقت الطباعة');
        }}
      >
        <option value="">اسأل عند الطباعة</option>
        {printers.map((x) => (
          <option key={x.name} value={x.name}>
            {x.label}
          </option>
        ))}
      </select>
    </Field>
  );
  const templates: { id: NonNullable<PrintSettings['template']>; name: string; hint: string }[] = [
    { id: 'modern', name: 'عصري', hint: 'شريط بلون شركتك وجدول ملوّن' },
    { id: 'classic', name: 'كلاسيكي', hint: 'إطارات واضحة، رسمي' },
    { id: 'minimal', name: 'بسيط', hint: 'أبيض وأسود، يوفّر الحبر' },
  ];
  const colors = ['#0f6e5c', '#1f5fa8', '#8a3fa0', '#b5531c', '#a52a2a', '#12302b', '#c07a12', '#2f8f3a'];
  return (
    <>
    <section className="card">
      <div className="print-designer">
        <div className="designer-controls">
          <h3>تصميم الفاتورة</h3>
          <div className="template-cards">
            {templates.map((t) => (
              <button type="button" key={t.id} className={`template-card ${(p.template ?? 'modern') === t.id ? 'active' : ''}`} onClick={() => setP({ ...p, template: t.id })}>
                <span className={`mini mini-${t.id}`} style={{ ['--doc-color' as string]: p.color ?? '#0f6e5c' }}>
                  <i />
                  <b />
                  <b />
                  <b />
                </span>
                <strong>{t.name}</strong>
                <small>{t.hint}</small>
              </button>
            ))}
          </div>
          <h4>لون الشركة</h4>
          <div className="swatches">
            {colors.map((c) => (
              <button type="button" key={c} title={c} className={`swatch ${(p.color ?? '#0f6e5c') === c ? 'active' : ''}`} style={{ background: c }} onClick={() => setP({ ...p, color: c })} />
            ))}
            <input type="color" value={p.color ?? '#0f6e5c'} onChange={(e) => setP({ ...p, color: e.target.value })} title="لون مخصص" />
          </div>
          <div className="toggles">
            <label className="check">
              <input type="checkbox" checked={p.showQr !== false} onChange={(e) => setP({ ...p, showQr: e.target.checked })} />
              رمز QR بالفاتورة
            </label>
            <label className="check">
              <input type="checkbox" checked={!p.hideAttributes} onChange={(e) => setP({ ...p, hideAttributes: !e.target.checked })} />
              خيارات الصنف (اللون، الحجم، الوزن…) تحت اسمه
            </label>
            <label className="check">
              <input type="checkbox" checked={p.showStamp !== false} onChange={(e) => setP({ ...p, showStamp: e.target.checked })} />
              ختم (مدفوعة / آجل / ملغاة)
            </label>
            <label className="check">
              <input type="checkbox" checked={!!p.showSignatures} onChange={(e) => setP({ ...p, showSignatures: e.target.checked })} />
              خانات التوقيع
            </label>
            <label className="check">
              <input type="checkbox" checked={!p.hideQtyTotal} onChange={(e) => setP({ ...p, hideQtyTotal: !e.target.checked })} />
              سطر «مجموع الكمية»
            </label>
            <label className="check">
              <input type="checkbox" checked={!p.hideLineDetails} onChange={(e) => setP({ ...p, hideLineDetails: !e.target.checked })} />
              التفاصيل تحت الصنف (الماركة، الدفعة، الملاحظة)
            </label>
          </div>
          <Field label="حجم أسطر الفاتورة (لحتى تساع بنود أكتر بالصفحة)" wide>
            <select value={p.compactLines === true ? 'on' : p.compactLines === false ? 'off' : 'auto'} onChange={(e) => setP({ ...p, compactLines: e.target.value === 'on' ? true : e.target.value === 'off' ? false : undefined })}>
              <option value="auto">تلقائي: مضغوطة إذا فيها أكتر من 14 بند</option>
              <option value="on">دايماً مضغوطة (بتساع 26 بند وأكتر)</option>
              <option value="off">عادية دايماً</option>
            </select>
          </Field>
          {p.showQr !== false && (
            <div className="form-grid">
              <Field label="شو بيفتح الـQR؟ (فاضي = ملخص الفاتورة)">
                <input className="ltr" value={p.qrLink ?? ''} onChange={(e) => setP({ ...p, qrLink: e.target.value })} placeholder="0999123456 أو facebook.com/..." />
              </Field>
              <Field label="كلمة تحت الـQR (اختياري)">
                <input value={p.qrCaption ?? ''} onChange={(e) => setP({ ...p, qrCaption: e.target.value })} placeholder="امسح وتواصل معنا عالواتساب" />
              </Field>
              <p className="muted wide">اكتب رقم واتساب (بيصير رابط محادثة معك)، أو رابط موقعك أو صفحتك أو موقعك عالخريطة.</p>
            </div>
          )}
          <ExtraQrsEditor value={p.extraQrs ?? []} onChange={(extraQrs) => setP({ ...p, extraQrs })} />
          <Field label="الشروط والأحكام (اختياري)">
            <textarea rows={3} value={p.terms ?? ''} onChange={(e) => setP({ ...p, terms: e.target.value })} placeholder={'البضاعة المباعة لا ترد بعد 7 أيام\nالكفالة لا تشمل سوء الاستخدام'} />
          </Field>
          <button className="primary" onClick={async () => (await call('updateCompany', { print: p })) && notify('تم حفظ تصميم الفاتورة')}>
            حفظ التصميم
          </button>
        </div>
        <div className="designer-preview">
          <div className="preview-scale">
            <div className="paper-preview">
              <CommercialDoc model={sampleModel(state.currencies[state.info!.baseCurrency]?.symbol ?? '', Object.values(state.items).filter((i) => !i.archived).slice(0, 3).map((i) => i.name))} preview={p} className="sample" />
            </div>
          </div>
        </div>
      </div>
      <hr />
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await call('updateCompany', { print: p })) notify('تم الحفظ');
        }}
      >
        <Field label="شعار الشركة (يظهر على الفواتير)" wide>
          <div className="with-button">
            {p.logo && <img src={p.logo} alt="" className="logo-preview" />}
            <input
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 300_000) return notify('اختر صورة أصغر من 300 كيلوبايت', 'error');
                const reader = new FileReader();
                reader.onload = () => setP({ ...p, logo: String(reader.result) });
                reader.readAsDataURL(file);
              }}
            />
            {p.logo && (
              <button type="button" onClick={() => setP({ ...p, logo: undefined })}>
                إزالة
              </button>
            )}
          </div>
        </Field>
        <Field label="سطر تحت اسم الشركة">
          <input value={p.header ?? ''} onChange={(e) => setP({ ...p, header: e.target.value })} placeholder="وكيل معتمد لقطع ..." />
        </Field>
        <Field label="نص أسفل الفاتورة">
          <input value={p.footer ?? ''} onChange={(e) => setP({ ...p, footer: e.target.value })} placeholder="البضاعة المباعة لا ترد بعد 7 أيام" />
        </Field>
        {IS_MOBILE && <MobileLinesField />}
        <Field label="ورق الفاتورة الافتراضي">
          <select value={p.invoicePaper ?? 'a4'} onChange={(e) => setP({ ...p, invoicePaper: e.target.value as Paper })}>
            {papers.map((x) => (
              <option key={x} value={x}>
                {PAPER_NAMES[x]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="ورق الإيصال (الكاشير)">
          <select value={p.receiptPaper ?? '80mm'} onChange={(e) => setP({ ...p, receiptPaper: e.target.value as Paper })}>
            {papers.map((x) => (
              <option key={x} value={x}>
                {PAPER_NAMES[x]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="عدد نسخ الفاتورة">
          <select value={p.copies ?? 1} onChange={(e) => setP({ ...p, copies: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Field>
        {!IS_MOBILE && printerSelect('invoice', 'طابعة الفواتير')}
        {!IS_MOBILE && printerSelect('receipt', 'طابعة الإيصالات (حرارية)')}
        {!IS_MOBILE && (
          <Field label="طريقة طباعة الإيصال">
            <select data-thermal-direct value={p.thermalDirect ?? 'auto'} onChange={(e) => setP({ ...p, thermalDirect: e.target.value as 'auto' | 'on' | 'off' })}>
              <option value="auto">تلقائي: مباشر لطابعات الكاشير المعروفة</option>
              <option value="on">مباشر للطابعة دايماً (بلا إعدادات ورق، بتقص لحالها)</option>
              <option value="off">عبر تعريف الطابعة (ويندوز)</option>
            </select>
          </Field>
        )}
        {!IS_MOBILE && (
          <Field label="درج النقود (مشبوك بطابعة الإيصالات)">
            <select data-drawer value={p.drawer ?? 'button'} onChange={(e) => setP({ ...p, drawer: e.target.value as 'button' | 'cash' | 'off' })}>
              <option value="button">زر «فتح الدرج» بنقطة البيع</option>
              <option value="cash">بيفتح لحالو مع كل بيعة نقدي (ومعو الزر)</option>
              <option value="off">ما عندي درج</option>
            </select>
          </Field>
        )}
        {!IS_MOBILE && p.thermalDirect === 'off' && (
          <label className="check" title="إذا الطابعة الحرارية بتطلّع كذا قطعة ورق صغيرة فاضية: الإيصال بينطبع على مقاس ورق الطابعة من تعريفها">
            <input type="checkbox" checked={!!p.thermalRoll} onChange={(e) => setP({ ...p, thermalRoll: e.target.checked })} />
            الطابعة الحرارية بتقطّع الورق قطع فاضية؟ اطبع على مقاس ورق الطابعة
          </label>
        )}
        {!IS_MOBILE && printerSelect('kitchen', 'طابعة المطبخ')}
        {!IS_MOBILE && printerSelect('label', 'طابعة الملصقات')}
        <label className="check">
          <input type="checkbox" checked={p.showAmountInWords !== false} onChange={(e) => setP({ ...p, showAmountInWords: e.target.checked })} />
          كتابة المبلغ بالحروف (التفقيط)
        </label>
        <label className="check">
          <input type="checkbox" checked={!!p.showUsdEquivalent} onChange={(e) => setP({ ...p, showUsdEquivalent: e.target.checked })} />
          إظهار المقابل بالدولار
        </label>
        <label className="check">
          <input type="checkbox" data-hide-rate checked={!!p.hideRate} onChange={(e) => setP({ ...p, hideRate: e.target.checked })} />
          إخفاء «سعر الصرف» من الفاتورة (لما تكون الفاتورة بعملة غير العملة الأساسية)
        </label>
        <label className="check">
          <input type="checkbox" checked={p.showPreviousBalance !== false} onChange={(e) => setP({ ...p, showPreviousBalance: e.target.checked })} />
          إظهار الحساب السابق للزبون على الفاتورة (والباقي بذمته بعدها)
        </label>
        <label className="check">
          <input type="checkbox" checked={!!p.showConsumerPrice} onChange={(e) => setP({ ...p, showConsumerPrice: e.target.checked })} />
          إظهار «سعر المستهلك» بفاتورة المبيع (للجملة: المحل بيعرف بقديش يبيع القطعة؛ من بطاقة المادة وإلا سعر المفرق)
        </label>
        <label className="check">
          <input type="checkbox" checked={!!p.lastPriceSale} onChange={(e) => setP({ ...p, lastPriceSale: e.target.checked })} />
          بفاتورة المبيع: السعر = آخر سعر بعت فيه هالمادة لنفس الزبون (إذا ما في، سعر بطاقة المادة)
        </label>
        <label className="check">
          <input type="checkbox" checked={!!p.lastPricePurchase} onChange={(e) => setP({ ...p, lastPricePurchase: e.target.checked })} />
          بفاتورة الشراء: السعر = آخر سعر اشتريت فيه هالمادة من نفس المورد (إذا ما في، آخر سعر شراء)
        </label>
        <label className="check" title="مثلاً فاتورة 137.50 وخصم آخرها 27.50: المواد بتدخل بكلفة 137.50 والـ27.50 بتنحسب ربح عـ«الخصم المكتسب». خصم كل سطر بيضل ينزل من كلفة مادتو.">
          <input type="checkbox" checked={!!p.purchaseDiscountIncome} onChange={(e) => setP({ ...p, purchaseDiscountIncome: e.target.checked })} />
          بفاتورة الشراء: خصم آخر الفاتورة بيروح عالربح («الخصم المكتسب»)، وخصم السطر بس بينزل من كلفة المادة
        </label>
        <label className="check">
          <input type="checkbox" checked={!!p.autoWhatsApp} onChange={(e) => setP({ ...p, autoWhatsApp: e.target.checked })} />
          بعد حفظ فاتورة المبيع، افتح الواتساب للزبون برسالة الفاتورة (المبلغ والمدفوع والباقي عليه) — إذا إلو رقم
        </label>
        {p.showConsumerPrice && (
          <Field label="ربح المحل على سعر المستهلك % (فاضي = سعر المفرق)">
            <input inputMode="decimal" placeholder="مثلاً 15" value={p.consumerMarkup ?? ''} onChange={(e) => { const n = Number(e.target.value); setP({ ...p, consumerMarkup: e.target.value.trim() && Number.isFinite(n) && n > 0 ? n : undefined }); }} />
          </Field>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={!!state.info!.itemImages}
            onChange={async (e) => {
              const v = e.target.checked;
              if ((await call('updateCompany', { itemImages: v })) !== null) notify(v ? 'انفعّلت صور المواد: بتقدر تحط صورة لكل مادة من بطاقتها، وبتطلع بقائمة الاختيار ونقطة البيع' : 'انطفت صور المواد (الصور المحفوظة ما بتنشال)');
            }}
          />
          صور المواد: حط صورة لكل مادة (من بطاقة المادة) تطلعلك بقائمة اختيار المواد ونقطة البيع والمطعم بدل ما تدوّر بالاسم
        </label>
        {state.info!.itemImages && (
          <label className="check">
            <input type="checkbox" checked={!!p.showItemImages} onChange={(e) => setP({ ...p, showItemImages: e.target.checked })} />
            اطبع صورة المادة بعمود جنب البيان بالفاتورة المطبوعة
          </label>
        )}
        <label className="check">
          <input type="checkbox" checked={p.fitOnePage !== false} onChange={(e) => setP({ ...p, fitOnePage: e.target.checked })} />
          الفاتورة بصفحة وحدة (إذا فاضت شوي بتتصغّر لتجي بورقة وحدة، والإيصال الحراري بينطبع على قد طوله بدون ورقة زيادة)
        </label>
        <Field label="عنوان فاتورة المبيع المطبوعة">
          <input placeholder="فاتورة مبيع" value={p.saleTitle ?? ''} disabled={!!p.hideSaleTitle} onChange={(e) => setP({ ...p, saleTitle: e.target.value })} />
        </Field>
        <label className="check">
          <input type="checkbox" checked={!!p.hideSaleTitle} onChange={(e) => setP({ ...p, hideSaleTitle: e.target.checked })} />
          بدون عنوان «فاتورة مبيع» (بيطلع الرقم بس، مفيد للشحنات والتخليص)
        </label>
        <label className="check">
          <input type="checkbox" checked={p.showInvoiceProfit !== false} onChange={(e) => setP({ ...p, showInvoiceProfit: e.target.checked })} />
          إظهار ربح كل فاتورة بسجل الفواتير (بيشوفه بس اللي إله صلاحية التكلفة)
        </label>
        <label className="check">
          <input type="checkbox" checked={p.profitWhileSelling === true} onChange={(e) => setP({ ...p, profitWhileSelling: e.target.checked })} />
          إظهار الربح كمان وقت كتابة الفاتورة (الزبون ممكن يشوفه عالشاشة)
        </label>
        <div className="form-actions wide">
          <button className="primary">حفظ</button>
        </div>
      </form>
    </section>
    <InvoiceNumbersCard />
    <ReminderCard />
    <CollectAutoCard />
    </>
  );
}

/** ترقيم الفواتير: الرقم الجاي لكل نوع (المبيع يبلّش من 1000 مثلاً). ما بينزل تحت آخر رقم انعمل. */
function InvoiceNumbersCard() {
  const { state, call, notify, can } = useCompany();
  const kinds = [
    ['sale', 'فواتير المبيع'],
    ['purchase', 'فواتير الشراء'],
    ['sale_return', 'مرتجع المبيع'],
    ['purchase_return', 'مرتجع الشراء'],
  ] as const;
  const next = (k: string) => String((state.counters[k] ?? 0) + 1);
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(kinds.map(([k]) => [k, next(k)])));
  if (!can('settings.manage')) return null;
  const save = async (k: string) => {
    const n = Number(vals[k]);
    if (await call('setInvoiceStart', k, n)) notify(`الفاتورة الجاية رقمها ${n}`);
  };
  return (
    <section className="card" data-invoice-numbers>
      <h3>ترقيم الفواتير</h3>
      <p className="muted">الرقم اللي بتاخدو الفاتورة الجاية. فيك تبلّش من أي رقم أكبر من آخر فاتورة. ولتغيّر رقم فاتورة وحدة، اكتب الرقم اللي بدك ياه بخانة «رقم الفاتورة» جوّا الفاتورة.</p>
      <div className="form-grid">
        {kinds.map(([k, label]) => (
          <Field key={k} label={label}>
            <div className="with-button">
              <input value={vals[k] ?? ''} onChange={(e) => setVals({ ...vals, [k]: e.target.value.replace(/[^\d]/g, '') })} inputMode="numeric" data-next-number={k} />
              <button onClick={() => void save(k)} disabled={vals[k] === next(k)}>
                حفظ
              </button>
            </div>
          </Field>
        ))}
      </div>
    </section>
  );
}

/** نص رسالة تذكير الدين اللي بتنبعت عالواتساب (من الديون أو بطاقة الزبون) */
function ReminderCard() {
  const { state, call, notify } = useCompany();
  const [text, setText] = useState(state.info!.reminderText?.trim() || DEFAULT_REMINDER);
  const sample = reminderText({ ...state, info: { ...state.info!, reminderText: text } }, 'أبو خالد', '43.00 $', '30/11/2026');
  return (
    <section className="card reminder-card">
      <h3>رسالة تذكير الدين (واتساب)</h3>
      <p className="muted">
        الكلمات بين القوسين بتتبدّل لحالها: <b>{'{الاسم}'}</b> اسم الزبون، <b>{'{المبلغ}'}</b> اللي عليه، <b>{'{المحل}'}</b> اسم محلك، <b>{'{الموعد}'}</b> موعد السداد إذا في.
      </p>
      <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      <p className="muted">بتطلع هيك:</p>
      <pre className="reminder-sample">{sample}</pre>
      <div className="form-actions">
        <button
          className="primary"
          onClick={async () => {
            const v = text.trim() === DEFAULT_REMINDER ? '' : text.trim();
            if (await call('updateCompany', { reminderText: v })) notify('تم حفظ رسالة التذكير');
          }}
        >
          حفظ الرسالة
        </button>
        <button type="button" onClick={() => setText(DEFAULT_REMINDER)}>
          رجّع الرسالة الأصلية
        </button>
      </div>
    </section>
  );
}

const QR_KINDS = { whatsapp: 'واتساب', link: 'رابط', text: 'نص / رقم محفظة' } as const;

/** رموز QR إضافية على الفاتورة: واتساب، شام كاش، صفحة فيسبوك... */
function ExtraQrsEditor({ value, onChange }: { value: NonNullable<PrintSettings['extraQrs']>; onChange: (v: NonNullable<PrintSettings['extraQrs']>) => void }) {
  const set = (i: number, patch: Partial<NonNullable<PrintSettings['extraQrs']>[number]>) => onChange(value.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  return (
    <div className="wide extra-qrs">
      <h4>رموز QR إضافية على الفاتورة</h4>
      <p className="muted">مثلاً: QR واتساب ليراسلك الزبون، وQR شام كاش (رقم المحفظة أو الكود) ليدفع منه، أو صفحتك عالفيسبوك. بيطلعوا جنب بعض أسفل الفاتورة (لحد 4).</p>
      {value.map((q, i) => (
        <div key={i} className="extra-qr-row">
          <select value={q.kind ?? 'link'} onChange={(e) => set(i, { kind: e.target.value as 'whatsapp' | 'link' | 'text' })}>
            {Object.entries(QR_KINDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <input value={q.label ?? ''} onChange={(e) => set(i, { label: e.target.value })} placeholder="الكلمة تحته (ادفع بشام كاش)" />
          <input className="ltr" value={q.value} onChange={(e) => set(i, { value: e.target.value })} placeholder={q.kind === 'whatsapp' ? '0999123456' : q.kind === 'text' ? 'رقم أو كود المحفظة' : 'facebook.com/...'} />
          <button type="button" className="ghost" onClick={() => onChange(value.filter((_, k) => k !== i))}>
            حذف
          </button>
        </div>
      ))}
      {value.length < 4 && (
        <button type="button" onClick={() => onChange([...value, { kind: value.length ? 'text' : 'whatsapp', label: value.length ? 'ادفع بشام كاش' : 'راسلنا عالواتساب', value: '' }])}>
          + إضافة QR
        </button>
      )}
    </div>
  );
}

/** أرصدة حسابات الخصوم وحقوق الملكية (بالعملة الأساسية) لتقرير الدعم: بتبيّن شو اللي عم يزيد الخصوم. */
function groupLines(state: CompanyState): string[] {
  const sums: Record<string, number> = {};
  for (const e of state.entries) for (const l of e.lines) sums[l.accountId] = (sums[l.accountId] ?? 0) + l.baseCredit - l.baseDebit;
  const rows = Object.entries(sums)
    .filter(([id, v]) => v !== 0 && ['liability', 'equity'].includes(state.accounts[id]?.type ?? ''))
    .map(([id, v]) => `${state.accounts[id]!.type === 'liability' ? 'خصوم' : 'حقوق'} · ${id} ${state.accounts[id]!.name}: ${v}`);
  return rows.length ? ['الخصوم وحقوق الملكية:', ...rows] : [];
}

/** فحص البيانات: نفس قواعد الاختبارات على بيانات المحل، وتقرير قصير للدعم بدل «عنا خلل». */
function HealthTab() {
  const { state, info, notify } = useCompany();
  const [report, setReport] = useState<HealthReport | null>(null);
  const run = () => setReport(healthCheck(state));
  const text = () => {
    if (!report) return '';
    return [
      `تقرير فحص وزن — ${new Date().toLocaleString('ar-SY')}`,
      `النسخة: ${info.version}${IS_MOBILE ? ' (جوال)' : ''} — النشاط: ${state.info?.activity ?? ''}`,
      `فواتير ${report.stats.invoices} · قيود ${report.stats.entries} · مواد ${report.stats.items} · زباين/موردين ${report.stats.parties} · مستخدمين ${report.stats.users} · مسودات ${report.stats.drafts}`,
      report.ok && !report.issues.length ? 'النتيجة: كل شي سليم ✓' : 'النتيجة:',
      ...report.issues.map((i) => `${i.level === 'error' ? '✗' : i.level === 'warn' ? '!' : '·'} ${i.text}`),
      ...groupLines(state),
    ].join('\n');
  };
  return (
    <section className="card">
      <h3>فحص البيانات</h3>
      <p className="muted">بيتأكد إنو الحسابات متوازنة، وقيمة المخزون مطابقة، وديون كل زبون مطابقة لفواتيره، والتكاليف مصحّحة. ما بيغيّر شي ولا بيبعت شي لحالو.</p>
      <div className="button-row">
        <button className="primary" onClick={run}>
          <Icon name="check" size={16} /> افحص هلق
        </button>
        {report && (
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text());
                notify('انسخ التقرير: الصقه بالواتساب وابعته للدعم');
              } catch {
                notify('ما قدرنا ننسخ، صوّر الشاشة وابعتها', 'error');
              }
            }}
          >
            نسخ التقرير للدعم
          </button>
        )}
      </div>
      {report && (
        <div className={`health-result ${report.ok ? 'good' : 'bad'}`}>
          <strong>{report.ok ? (report.issues.length ? 'البيانات سليمة (مع ملاحظات)' : 'كل شي سليم ✓') : 'في مشكلة بالبيانات'}</strong>
          {report.issues.length > 0 && (
            <ul>
              {report.issues.map((i, k) => (
                <li key={k} className={i.level === 'error' ? 'bad' : i.level === 'warn' ? 'warn' : 'muted'}>
                  {i.text}
                </li>
              ))}
            </ul>
          )}
          {!report.ok && <p>انسخ التقرير وابعته للدعم مع نسخة احتياطية، ولا تحذف شي.</p>}
          <small className="muted">
            فواتير {report.stats.invoices} · قيود {report.stats.entries} · مواد {report.stats.items} · زباين وموردين {report.stats.parties}
          </small>
        </div>
      )}
    </section>
  );
}

function TaxesTab() {
  const { state, call, notify, feature } = useCompany();
  const info = state.info!;
  const scale = info.scale ?? DEFAULT_SCALE;
  return (
    <>
      <section className="card">
        <h3>التسعير</h3>
        <label className="check">
          <input
            type="checkbox"
            checked={info.autoPriceFromSale !== false}
            onChange={async (e) => {
              if ((await call('updateCompany', { autoPriceFromSale: e.target.checked })) !== null) notify(e.target.checked ? 'مفعّل: سعر البيع بينحفظ على المادة تلقائياً' : 'مطفي: السعر اللي بتكتبو بالفاتورة ما بينحفظ على المادة');
            }}
          />{' '}
          لما أكتب سعر لمادة بلا سعر بالفاتورة، احفظو على المادة تلقائياً
        </label>
        <p className="muted">إذا مطفي، السعر بيضل للفاتورة هاي بس، والمادة بتضل بلا سعر لحد ما تحطّو ببطاقة المادة.</p>
      </section>
      <section className="card">
        <h3>الضرائب والرسوم</h3>
        <p className="muted">حدد النسب حسب نوع نشاطك. الضرائب الفعّالة تُضاف تلقائياً في الفواتير ويمكن إلغاؤها من الفاتورة.</p>
        <table className="table">
          <thead>
            <tr>
              <th>الضريبة</th>
              <th>النسبة %</th>
              <th>الحساب</th>
              <th>فعّالة</th>
            </tr>
          </thead>
          <tbody>
            {Object.values(state.taxes).map((t) => (
              <tr key={t.id}>
                <td>
                  <input defaultValue={t.name} onBlur={(e) => e.target.value !== t.name && call('saveTax', { ...t, name: e.target.value })} />
                </td>
                <td>
                  <input type="number" min={0} max={100} step="0.01" defaultValue={t.percent} onBlur={(e) => Number(e.target.value) !== t.percent && call('saveTax', { ...t, percent: Number(e.target.value) })} />
                </td>
                <td>{state.accounts[t.accountId]?.name}</td>
                <td>
                  <input type="checkbox" checked={t.active} onChange={(e) => call('saveTax', { ...t, active: e.target.checked })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card">
        <h3>المخزون</h3>
        <label className="check">
          <input type="checkbox" checked={!!info.allowNegativeStock} onChange={async (e) => (await call('updateCompany', { allowNegativeStock: e.target.checked })) && notify('تم الحفظ')} />
          السماح بالبيع بدون رصيد كافٍ (رصيد سالب)
        </label>
      </section>
      <section className="card">
        <h3>الخصم</h3>
        <Field label="أكبر خصم مسموح للموظفين على الفاتورة % (فاضي = بلا حد، المالك دايماً بلا حد)">
          <input
            inputMode="decimal"
            placeholder="مثلاً 20"
            defaultValue={info.maxDiscountPct ?? ''}
            onBlur={async (e) => {
              const n = Number(e.target.value.trim());
              const v = e.target.value.trim() && Number.isFinite(n) && n > 0 && n <= 100 ? n : undefined;
              if (v === info.maxDiscountPct) return;
              if (await call('updateCompany', { maxDiscountPct: v ?? 0 })) notify(v ? `صار أكبر خصم للموظفين ${v}%` : 'الخصم بلا حد');
            }}
          />
        </Field>
        {feature('scale') && (
          <form
            className="form-grid four"
            onSubmit={async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const s = {
                prefix: String(fd.get('prefix')),
                itemDigits: Number(fd.get('itemDigits')),
                valueDigits: Number(fd.get('valueDigits')),
                valueType: String(fd.get('valueType')) as 'weight' | 'price',
                valueDecimals: Number(fd.get('valueDecimals')),
              };
              if (await call('updateCompany', { scale: s })) notify('تم الحفظ');
            }}
          >
            <h4 className="wide">باركود الميزان (EAN-13)</h4>
            <Field label="البادئة">
              <input name="prefix" defaultValue={scale.prefix} className="mono" />
            </Field>
            <Field label="خانات رمز المادة">
              <input name="itemDigits" type="number" defaultValue={scale.itemDigits} />
            </Field>
            <Field label="خانات القيمة">
              <input name="valueDigits" type="number" defaultValue={scale.valueDigits} />
            </Field>
            <Field label="القيمة">
              <select name="valueType" defaultValue={scale.valueType}>
                <option value="weight">وزن</option>
                <option value="price">سعر</option>
              </select>
            </Field>
            <Field label="المنازل العشرية للقيمة">
              <input name="valueDecimals" type="number" defaultValue={scale.valueDecimals} />
            </Field>
            <div className="form-actions">
              <button className="primary">حفظ</button>
            </div>
          </form>
        )}
      </section>
    </>
  );
}

/** QR الربط بالشبكة المحلية: عناوين الجهاز والمنفذ ورمز الربط (الجوال بيمسحه بدل ما يكتبهن). */
export const lanQrText = (s: { addresses: string[]; port: number; pairingCode: string }) => `wazn-lan:${JSON.stringify({ h: s.addresses, p: s.port, c: s.pairingCode })}`;

function LanTab() {
  const { notify, state } = useCompany();
  const [s, setS] = useState<LanStatus | null>(null);
  const load = () => api.lanStatus().then(setS).catch((e: Error) => notify(e.message, 'error'));
  useEffect(() => {
    void load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);
  if (!s) return null;
  const toggle = async (enable: boolean, newCode = false) => {
    try {
      await api.lanHost(enable, newCode);
      await load();
      notify(enable ? 'وضع الخادم يعمل' : 'تم إيقاف وضع الخادم');
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };
  return (
    <section className="card">
      <h3>العمل على أكثر من جهاز (بدون إنترنت)</h3>
      <p className="muted">
        هذا الجهاز يحفظ البيانات، والأجهزة الأخرى على نفس الشبكة (راوتر/وايفاي) تتصل به. عدد الأجهزة المسموح به حسب الترخيص. كل جهاز يدخل بمستخدم وكلمة سر.
      </p>
      <label className="check">
        <input type="checkbox" checked={s.enabled} onChange={(e) => toggle(e.target.checked)} />
        تفعيل وضع الخادم {s.running ? <span className="tag">يعمل</span> : s.enabled ? <span className="tag bad">متوقف</span> : null}
      </label>
      {s.enabled && (
        <div className="kv lan-info">
          <span>عنوان هذا الجهاز</span>
          <strong className="mono selectable">{s.addresses.join('  أو  ') || 'غير متصل بشبكة'}</strong>
          <span>المنفذ</span>
          <strong className="mono">{s.port}</strong>
          <span>رمز الربط</span>
          <strong className="mono selectable big-code">{s.pairingCode}</strong>
          <span>الأجهزة المتصلة</span>
          <strong>{s.devices.length ? s.devices.map((d) => `${d.deviceName} (${d.user})`).join('، ') : 'لا يوجد'}</strong>
        </div>
      )}
      {s.enabled && s.addresses.length > 0 && (
        <div className="lan-qr">
          <QrImage text={lanQrText(s)} size={170} />
          <div>
            <b>ربط جوال بثانية</b>
            <p className="muted">على الجوال (نفس الـ Wi-Fi): شاشة البداية ← «على نفس الشبكة» ← «مسح QR من الكمبيوتر»، وبعدين اسم المستخدم وكلمة السر.</p>
          </div>
        </div>
      )}
      {s.enabled && <button onClick={() => toggle(true, true)}>تغيير رمز الربط (يفصل كل الأجهزة)</button>}
      <p className="muted">قد يطلب جدار حماية ويندوز السماح للبرنامج بالاتصال على الشبكة الخاصة — اختر "سماح". الشركة: {state.info?.name}</p>
    </section>
  );
}

function BackupTab() {
  const { notify, session } = useCompany();
  const run = async (fn: () => Promise<string | null | void>) => {
    try {
      const p = await fn();
      if (p) notify(`تم حفظ النسخة: ${p}`);
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };
  if (session.kind === 'remote') {
    return (
      <section className="card">
        <h3>النسخ الاحتياطي</h3>
        <p className="muted">
          بتاخد نسخة كاملة من بيانات الجهاز الرئيسي على {IS_MOBILE ? 'هالجوال' : 'هالكمبيوتر'}، وبتحفظها أو بتبعتها (واتساب، درايف…). الملف مشفّر وبينفتح بنفس كلمات السر على أي جهاز: شاشة البداية ← فتح شركة ← استعادة نسخة احتياطية. لازم يكون الجهاز الرئيسي شغّال.
        </p>
        <div className="button-row">
          <button className="primary" onClick={() => run(() => api.backup(true))}>
            نسخة احتياطية من الجهاز الرئيسي...
          </button>
        </div>
      </section>
    );
  }
  return (
    <section className="card">
      <h3>النسخ الاحتياطي</h3>
      <p className="muted">
        {IS_MOBILE
          ? 'يأخذ البرنامج نسخة تلقائية داخل الجوال كل فترة وعند كل خروج، وكمان بمجلد Documents/Wazn بالجوال. ويُنصح بإرسال نسخة أسبوعياً لمكان آمن (واتساب، درايف، أو كمبيوتر). النسخ مشفّرة وتُفتح بنفس كلمات السر. لاستعادة نسخة: شاشة البداية ← فتح شركة ← استعادة نسخة احتياطية.'
          : 'يأخذ البرنامج نسخة تلقائية عند كل خروج (آخر 30 نسخة داخل مجلد الشركة). يُنصح بنسخة أسبوعية على فلاشة. النسخ مشفّرة وتُفتح بنفس كلمات السر. لاستعادة نسخة: شاشة البداية ← فتح شركة ← استعادة نسخة احتياطية.'}
      </p>
      <div className="button-row">
        <button onClick={() => run(() => api.backup(false))}>نسخة احتياطية الآن</button>
        <button className="primary" onClick={() => run(() => api.backup(true))}>
          {IS_MOBILE ? 'حفظ أو إرسال ملف النسخة...' : 'نسخ إلى فلاشة / مجلد آخر...'}
        </button>
        {!IS_MOBILE && <button onClick={() => run(() => api.reveal())}>فتح مجلد الشركة</button>}
      </div>
      {session.kind === 'local' && <BackupLocationBox />}
    </section>
  );
}

/** مكان النسخ التلقائي: أي مجلد بيختاره (قرص تاني، فلاشة، مجلد درايف أو ون درايف بيتزامن لحالو). */
function BackupLocationBox() {
  const { notify } = useCompany();
  const [cfg, setCfg] = useState<BackupLocation | null>(null);
  useEffect(() => {
    api.backupConfig().then(setCfg).catch(() => setCfg(null));
  }, []);
  if (!cfg) return null;
  const save = async (patch: Partial<BackupLocation>) => {
    try {
      setCfg(await api.setBackupConfig(patch));
      notify('تم حفظ إعداد النسخ');
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };
  const everySelect = (
    <Field label="نسخة تلقائية وقت البرنامج مفتوح">
      <select value={cfg.every} onChange={(e) => save({ every: Number(e.target.value) })}>
        <option value={60}>كل ساعة</option>
        <option value={180}>كل 3 ساعات</option>
        <option value={360}>كل 6 ساعات</option>
        <option value={1440}>كل يوم</option>
        <option value={0}>بس لما سكّر البرنامج</option>
      </select>
      <small className="muted">بتنعمل بس إذا في شغل جديد من آخر نسخة، وكمان عند كل إغلاق.</small>
    </Field>
  );
  const last = cfg.lastAuto ? (
    <p className={cfg.lastAuto.error ? 'bad' : 'muted'}>
      آخر نسخة تلقائية: {new Date(cfg.lastAuto.at).toLocaleString('en-GB')}
      {cfg.lastAuto.error ? ` — ${cfg.lastAuto.error}` : ''}
    </p>
  ) : null;
  if (IS_MOBILE) {
    return (
      <div className="backup-location">
        <h4>النسخ التلقائي بالجوال</h4>
        <div className="form-grid">
          {everySelect}
          <label className="check wide">
            <input type="checkbox" checked={cfg.external !== false} onChange={(e) => save({ external: e.target.checked })} /> كمان احفظ نسخة بمجلد <b dir="ltr">Documents/Wazn</b> بالجوال (بتضل إذا انحذف التطبيق)
          </label>
        </div>
        {last}
        {cfg.gdrive?.available && <DriveBox cfg={cfg} setCfg={setCfg} save={save} />}
      </div>
    );
  }
  return (
    <div className="backup-location">
      <h4>مكان النسخ التلقائي</h4>
      <div className="form-grid">{everySelect}</div>
      {last}
      <p className="muted">
        اختار أي مجلد بدك ياه: قرص تاني (D:)، فلاشة، أو مجلد Google Drive / OneDrive على الكمبيوتر فبتطلع النسخ عالنت لحالها. كل ما تسكّر البرنامج أو تكبس «نسخة احتياطية الآن» بتنحفظ نسخة هونيك.
      </p>
      <div className="backup-path">
        <span className="muted">المكان الحالي:</span>
        <b className="ltr">{cfg.dir ?? cfg.internalDir}</b>
        {!cfg.dir && <small className="muted">(جوّا مجلد الشركة)</small>}
      </div>
      <div className="button-row">
        <button
          className="primary"
          onClick={async () => {
            try {
              const next = await api.chooseBackupDir();
              if (next) {
                setCfg(next);
                notify('صارت النسخ تنحفظ بالمكان الجديد');
              }
            } catch (e) {
              notify((e as Error).message, 'error');
            }
          }}
        >
          {cfg.dir ? 'تغيير المكان...' : 'اختيار مكان...'}
        </button>
        {cfg.dir && <button onClick={() => save({ dir: '', internal: true })}>رجّع للمكان الافتراضي</button>}
        <button onClick={() => api.revealBackups().catch((e: Error) => notify(e.message, 'error'))}>فتح مجلد النسخ</button>
      </div>
      {cfg.dir && (
        <div className="form-grid">
          <Field label="كم نسخة نخلي هونيك؟">
            <select value={cfg.keep} onChange={(e) => save({ keep: Number(e.target.value) })}>
              {[10, 30, 60, 100, 365, 0].map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? 'كلها (ما نمسح شي)' : `آخر ${n} نسخة`}
                </option>
              ))}
            </select>
          </Field>
          <label className="check">
            <input type="checkbox" checked={cfg.internal} onChange={(e) => save({ internal: e.target.checked })} /> كمان خلّي نسخة جوّا مجلد الشركة (أأمن)
          </label>
        </div>
      )}
      {cfg.gdrive?.available && <DriveBox cfg={cfg} setCfg={setCfg} save={save} />}
    </div>
  );
}

/** النسخ على Google Drive: ربط الحساب مرة وحدة، وبعدها بترفع لحالها. */
function DriveBox({ cfg, setCfg, save }: { cfg: BackupLocation; setCfg: (c: BackupLocation) => void; save: (p: Partial<BackupLocation>) => Promise<void> }) {
  const { notify } = useCompany();
  const [busy, setBusy] = useState('');
  const g = cfg.gdrive!;
  const reload = () => api.backupConfig().then(setCfg).catch(() => undefined);
  const act = async (label: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(label);
    try {
      await fn();
      notify(done);
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setBusy('');
      void reload();
    }
  };
  return (
    <div className="backup-location drive-box">
      <h4>
        <Icon name="cloud" /> النسخ على Google Drive
      </h4>
      {!g.linked ? (
        <>
          <p className="muted">
            اربط حساب Google مرة وحدة، وبعدها البرنامج بيرفع نسخة مشفّرة على الدرايف لحاله. إذا خرب {IS_MOBILE ? 'الجوال أو ضاع' : 'الكمبيوتر أو انسرق'}، بترجّع شغلك من أي جهاز. البرنامج بيشوف بس ملفات النسخ اللي هو عملها، وما بيقرا باقي ملفاتك.
          </p>
          <div className="button-row">
            <button className="primary" disabled={!!busy} onClick={() => act('link', () => api.driveLink(), 'تم ربط Google Drive وعم ترتفع أول نسخة')}>
              {busy === 'link' ? (IS_MOBILE ? 'اختار حسابك من نافذة Google...' : 'كمّل تسجيل الدخول بالمتصفح...') : 'ربط حساب Google Drive'}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="backup-path">
            <span className="muted">الحساب:</span>
            <b className="ltr">{g.email}</b>
          </div>
          <div className="form-grid">
            <label className="check wide">
              <input type="checkbox" checked={!!cfg.drive} onChange={(e) => save({ drive: e.target.checked })} /> ارفع نسخة تلقائياً على الدرايف لهالشركة
            </label>
            {cfg.drive && (
              <>
                <Field label="كل قديش؟">
                  <select value={cfg.driveEvery ?? 1440} onChange={(e) => save({ driveEvery: Number(e.target.value) })}>
                    <option value={60}>كل ساعة</option>
                    <option value={360}>كل 6 ساعات</option>
                    <option value={1440}>كل يوم</option>
                  </select>
                  <small className="muted">بس إذا في شغل جديد، وبيحتاج إنترنت. إذا ما في نت بيرجع يجرّب لحاله.</small>
                </Field>
                <Field label="كم نسخة نخلي عالدرايف؟">
                  <select value={cfg.driveKeep ?? 30} onChange={(e) => save({ driveKeep: Number(e.target.value) })}>
                    {[10, 30, 60, 100, 0].map((n) => (
                      <option key={n} value={n}>
                        {n === 0 ? 'كلها' : `آخر ${n} نسخة`}
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            )}
          </div>
          {g.last && (g.last.at > 0 || g.last.error) && (
            <p className={g.last.error ? 'bad' : 'muted'}>
              {g.last.at > 0 && <>آخر رفع: {new Date(g.last.at).toLocaleString('en-GB')}</>}
              {g.last.error ? ` — ما زبط آخر مرة: ${g.last.error}` : ''}
            </p>
          )}
          <div className="button-row">
            <button className="primary" disabled={!!busy} onClick={() => act('up', () => api.driveUploadNow(), 'انرفعت النسخة على Google Drive')}>
              {busy === 'up' ? 'عم يرفع...' : 'ارفع نسخة الآن'}
            </button>
            <button disabled={!!busy} onClick={() => act('unlink', () => api.driveUnlink(), 'انفصل حساب Google Drive عن هالجهاز')}>
              فصل الحساب
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function PeriodTab() {
  const { state, call, notify } = useCompany();
  const locked = state.info?.lockedUntil;
  const [lockDate, setLockDate] = useState('');
  const [yearEnd, setYearEnd] = useState(`${new Date().getFullYear() - 1}-12-31`);
  return (
    <section className="card">
      <h3>إقفال الفترات</h3>
      <p>{locked ? `الحركات حتى ${dateText(locked)} مقفلة ولا يمكن تعديلها.` : 'لا توجد فترات مقفلة.'}</p>
      <div className="form-grid">
        <div>
          <h4>قفل فترة (بعد مراجعة الشهر مثلاً)</h4>
          <div className="inline-form">
            <input type="date" value={lockDate} max={today()} onChange={(e) => setLockDate(e.target.value)} />
            <button
              disabled={!lockDate}
              onClick={async () => {
                // قفل اليوم أو قبل يومين: ما بقى فيك تبيع ولا تقبض بتاريخ اليوم، منسأل قبل
                if (lockDate >= today() && !(await askConfirm('رح تنقفل حركات اليوم كمان: ما بتقدر تبيع ولا تقبض ولا تعدّل شي بتاريخ اليوم. متأكد؟ (فيك تفك القفل بعدين)'))) return;
                if ((await call('lockPeriod', lockDate)) !== null) notify('تم قفل الفترة');
              }}
            >
              قفل
            </button>
          </div>
          {locked && (
            <button
              type="button"
              className="link"
              onClick={async () => {
                if (!(await askConfirm(`فك قفل الحركات حتى ${dateText(locked)}؟ بعدها بيرجع فيك تعدّل عليها (إقفال السنة بيضل متل ما هو).`))) return;
                if ((await call('unlockPeriod')) !== null) notify('انفك القفل');
              }}
            >
              فك القفل
            </button>
          )}
        </div>
        <div>
          <h4>إقفال السنة المالية</h4>
          <p className="muted">ينقل أرباح/خسائر السنة إلى "الأرباح المدوّرة" ويقفل السنة. لا يمكن التراجع عنه.</p>
          <div className="inline-form">
            <input type="date" value={yearEnd} onChange={(e) => setYearEnd(e.target.value)} />
            <button
              className="danger"
              disabled={!yearEnd}
              onClick={async () => {
                if (!(await askConfirm(`إقفال السنة لحد ${dateText(yearEnd)}؟ ربح السنة بينتقل للأرباح المدوّرة، وكل الحركات لحد هالتاريخ بتنقفل وما بتتعدّل. ما بيرجع. (اعمل نسخة احتياطية قبل)`))) return;
                if (await call('closeYear', yearEnd)) notify('تم إقفال السنة المالية');
              }}
            >
              إقفال السنة
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function AccountTab() {
  const { call, notify, session, user } = useCompany();
  const [f, setF] = useState({ old: '', next: '', confirm: '' });
  const [recovery, setRecovery] = useState<string | null>(null);
  return (
    <section className="card">
      <h3>
        {user.displayName} <small className="muted mono">{user.username}</small>
      </h3>
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          if (f.next !== f.confirm) return notify('كلمتا السر غير متطابقتين', 'error');
          if (await call('changeMyPassword', f.old, f.next)) {
            notify('تم تغيير كلمة السر');
            setF({ old: '', next: '', confirm: '' });
          }
        }}
      >
        {!session.viaRecovery && (
          <Field label="كلمة السر الحالية" wide>
            <input type="password" value={f.old} onChange={(e) => setF({ ...f, old: e.target.value })} />
          </Field>
        )}
        <Field label="كلمة السر الجديدة">
          <input type="password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />
        </Field>
        <Field label="تأكيدها">
          <input type="password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
        </Field>
        <div className="form-actions wide">
          <button className="primary">تغيير كلمة السر</button>
        </div>
      </form>
      {user.role === 'owner' && session.kind === 'local' && (
        <>
          <h4>رمز الاسترداد</h4>
          <p className="muted">إن فقدت الرمز القديم أنشئ واحداً جديداً (يُبطل القديم).</p>
          <button
            onClick={async () => {
              const res = await call<string>('rotateRecoveryCode');
              if (res) setRecovery(res.value);
            }}
          >
            إنشاء رمز استرداد جديد
          </button>
        </>
      )}
      {recovery && (
        <Modal title="رمز الاسترداد الجديد" onClose={() => setRecovery(null)}>
          <p className="big-code mono selectable" dir="ltr">
            {recovery}
          </p>
          <p className="bad">اكتبه واحفظه في مكان آمن. لن يظهر مرة أخرى.</p>
        </Modal>
      )}
    </section>
  );
}

function LicenseTab() {
  const { info, notify, reloadInfo } = useCompany();
  const lic = info.license;
  const [key, setKey] = useState('');
  return (
    <>
    <section className="card">
      <h3>الترخيص</h3>
      <div className="kv">
        <span>الحالة</span>
        <strong>{lic.planName}</strong>
        <span>باسم</span>
        <strong>{lic.customer}</strong>
        <span>ينتهي</span>
        <strong>{lic.expiresAt ? dateText(lic.expiresAt) : 'دائم'}</strong>
        <span>عدد الأجهزة</span>
        <strong>{lic.devices}</strong>
        <span>بصمة الجهاز</span>
        <strong className="mono selectable">{lic.machineId}</strong>
        {lic.onlineEnabled && (
          <>
            <span>آخر تحقق</span>
            <strong>{lic.lastOnline ? new Date(lic.lastOnline).toLocaleString('ar-SY') : 'لم يتم'}</strong>
            <span>آخر قائمة وصلت</span>
            <strong>{lic.feedIssuedAt ? new Date(lic.feedIssuedAt).toLocaleString('ar-SY') : 'لم تصل بعد'}</strong>
          </>
        )}
      </div>
      <div className="inline-form">
        <input dir="ltr" className="mono" placeholder="كود التفعيل (16 حرف) أو مفتاح جديد" value={key} onChange={(e) => setKey(e.target.value)} />
        <button
          className="primary"
          disabled={!key.trim()}
          onClick={async () => {
            try {
              await api.activate(key);
              setKey('');
              notify('تم تحديث الترخيص');
              await reloadInfo();
            } catch (e) {
              notify((e as Error).message, 'error');
            }
          }}
        >
          تفعيل
        </button>
        {lic.onlineEnabled && (
          <button
            onClick={async () => {
              await api.refreshLicense();
              await reloadInfo();
              notify('تم التحقق');
            }}
          >
            تحقق الآن
          </button>
        )}
      </div>
    </section>
    <ReferralCard lic={lic} notify={notify} />
    </>
  );
}

const RESET_WORD = 'تصفير';

/** تصفير الشركة: بعد التجربة بيرجع الزبون يبلش نضيف، مع نسخة احتياطية تلقائية. */
function ResetTab() {
  const { notify, state, session } = useCompany();
  const [mode, setMode] = useState<'transactions' | 'all' | 'boxes'>('transactions');
  const [password, setPassword] = useState('');
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const counts = { invoices: state.invoices.length, items: Object.keys(state.items).length, parties: Object.keys(state.parties).length };
  return (
    <section className="card">
      <h3>تصفير الشركة</h3>
      <p className="muted">بعد ما تخلص تجربة البرنامج، فيك تمحي الفواتير والحركات التجريبية وتبلش شغلك الحقيقي من الصفر بنفس الشركة ونفس كلمات السر.</p>
      <div className="segmented" style={{ margin: '12px 0' }}>
        <button type="button" className={mode === 'transactions' ? 'active' : ''} onClick={() => setMode('transactions')}>
          تصفير الحركات
        </button>
        <button type="button" className={mode === 'all' ? 'active' : ''} onClick={() => setMode('all')}>
          تصفير كامل
        </button>
        <button type="button" data-reset-boxes className={mode === 'boxes' ? 'active' : ''} onClick={() => setMode('boxes')}>
          تصفير الصناديق
        </button>
      </div>
      {mode === 'boxes' ? (
        <ZeroBoxes />
      ) : (
      <>
      {mode === 'transactions' ? (
        <ul className="muted">
          <li>
            <b>بينمحى:</b> كل الفواتير ({counts.invoices})، السندات، القيود، الديون، حركات المخزون، الطلبات، الأقساط وأوامر الصيانة. كميات المخزون وأرصدة الزباين بترجع صفر.
          </li>
          <li>
            <b>بيضل:</b> المواد ({counts.items}) بأسعارها ووحداتها، الزباين والموردين ({counts.parties})، الطاولات، سعر الدولار، المستخدمين والإعدادات.
          </li>
        </ul>
      ) : (
        <ul className="muted">
          <li>
            <b>بينمحى:</b> كل شي — الحركات، والمواد ({counts.items})، والزباين والموردين ({counts.parties}).
          </li>
          <li>
            <b>بيضل:</b> اسم الشركة والإعدادات ودليل الحسابات والمستخدمين وكلمات السر بس.
          </li>
        </ul>
      )}
      <div className="banner bad">قبل التصفير البرنامج بياخد نسخة احتياطية تلقائياً. إذا غلطت، بترجع لها من: شاشة البداية ← استعادة نسخة احتياطية.</div>
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          if (word.trim() !== RESET_WORD) return notify(`اكتب كلمة «${RESET_WORD}» للتأكيد`, 'error');
          setBusy(true);
          try {
            const dir = await api.wipe(mode, password);
            notify(`تم التصفير. النسخة القديمة محفوظة: ${dir}`);
            setPassword('');
            setWord('');
          } catch (err) {
            notify((err as Error).message, 'error');
          } finally {
            setBusy(false);
          }
        }}
      >
        {session.viaRecovery ? (
          <p className="bad wide">فتحت الشركة برمز الاسترداد. عيّن كلمة سر من «حسابي» أولاً.</p>
        ) : (
          <Field label="كلمة السر (للتأكيد)">
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </Field>
        )}
        <Field label={`اكتب «${RESET_WORD}» للتأكيد`}>
          <input value={word} onChange={(e) => setWord(e.target.value)} />
        </Field>
        <div className="form-actions wide">
          <button className="danger" disabled={busy || !password || session.viaRecovery}>
            {mode === 'all' ? 'تصفير كامل للشركة' : 'تصفير الحركات'}
          </button>
        </div>
      </form>
      </>
      )}
    </section>
  );
}

/** تصفير الصناديق نهائياً: الرصيد (موجب أو سالب) بيطلع على «فروقات الصناديق»، وما بيروح لصندوق تاني. */
function ZeroBoxes() {
  const { state, call, notify } = useCompany();
  const bal = (id: string) => {
    const out: Record<string, number> = {};
    for (const e of state.entries) for (const l of e.lines) if (l.accountId === id) out[l.currency] = (out[l.currency] ?? 0) + l.debit - l.credit;
    return Object.entries(out).filter(([, v]) => v);
  };
  const boxes = cashBoxes(state).map((b) => ({ b, bal: bal(b.id) })).filter((x) => x.bal.length);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  if (!boxes.length) return <p className="muted" data-zero-boxes>كل الصناديق رصيدها صفر.</p>;
  const all = picked.size === boxes.length;
  return (
    <div data-zero-boxes>
      <p className="muted">الرصيد اللي بتختارو بيتصفّر نهائياً: ما بيروح لصندوق تاني، بينسجّل على حساب «فروقات الصناديق» حتى تضل الحسابات مظبوطة. مفيد للكسور الصغيرة والرصيد الغلط.</p>
      <label className="check">
        <input type="checkbox" checked={all} onChange={() => setPicked(all ? new Set() : new Set(boxes.map((x) => x.b.id)))} /> الكل
      </label>
      {boxes.map(({ b, bal }) => (
        <label key={b.id} className="check" style={{ display: 'flex' }}>
          <input
            type="checkbox"
            data-box={b.id}
            checked={picked.has(b.id)}
            onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(b.id)) n.delete(b.id); else n.add(b.id); return n; })}
          />{' '}
          {b.name}: {bal.map(([c, v]) => <b key={c} className={v < 0 ? 'bad' : ''} style={{ marginInlineStart: 8 }}>{money(state, v, c)}</b>)}
        </label>
      ))}
      <div className="form-actions">
        <button
          className="danger"
          data-zero-go
          disabled={busy || !picked.size}
          onClick={async () => {
            if (!(await askConfirm(`تصفير ${picked.size} صندوق نهائياً؟`))) return;
            setBusy(true);
            try {
              await call('zeroBoxes', { date: today(), ids: [...picked] });
              notify('تم تصفير الصناديق');
              setPicked(new Set());
            } catch (err) {
              notify((err as Error).message, 'error');
            } finally {
              setBusy(false);
            }
          }}
        >
          تصفير الصناديق المختارة
        </button>
      </div>
    </div>
  );
}

/** شكل سطور الفاتورة عالجوال (لهالجهاز بس، بينحفظ فوراً) */
function MobileLinesField() {
  const [table, setTable] = useLinesAsTable();
  return (
    <Field label="سطور الفاتورة عالجوال (لهالجهاز)">
      <select value={table ? 'table' : 'cards'} onChange={(e) => setTable(e.target.value === 'table')}>
        <option value="cards">بطاقات (كل مادة لحالها)</option>
        <option value="table">جدول (المادة، الوحدة، الكمية، السعر بسطر واحد)</option>
      </select>
    </Field>
  );
}
