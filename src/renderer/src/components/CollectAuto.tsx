// المطالبة التلقائية بالديون (طلب زبون، 2.0.73):
// 1) جدولة: أيام الأسبوع + الساعة (CompanyInfo.collectPlan). بالموعد، على الجهاز اللي عليه البيانات:
// 2) إذا هالجهاز مربوط بـ WhatsApp Cloud API (ميتا، الرسمي، بلا خطر حظر): بتنبعت المطالبات لحالها بقالب موافق عليه،
//    وإلا (أو للمجموعات، لأن ميتا ما بتبعت لمجموعات) بتنفتح «المطالبة الجماعية» والمستخدم بيكبس «التالي».
import { useEffect, useRef, useState } from 'react';
import { collectDue, lastCollectSlot, scheduledCollectRows, whatsappNumber, type CollectPlan } from '../../../core';
import { WA_TEMPLATE_TEXT, type WaCloudPublic } from '../../../app/wa-cloud';
import { api, money, today, type CompanyCtx, useCompany } from '../api';
import { askConfirm } from './ui';

const DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const DEFAULT_PLAN: CollectPlan = { days: [1, 4], time: '10:00', filter: 'late', gapDays: 3 };
/** حد أعلى لكل مرة (ميتا بتسمح 250 محادثة باليوم للحساب الجديد) */
const MAX_PER_RUN = 250;
const PAUSE_MS = 1500;

const amountsOf = (ctx: Pick<CompanyCtx, 'state'>, list: [string, number][]) => list.map(([c, v]) => money(ctx.state, v, c)).join(' + ');

/** بيشتغل بالخلفية طول ما الشركة مفتوحة على الجهاز الرئيسي: كل دقيقة بيشوف إذا إجا موعد المطالبة. */
export function useCollectScheduler(ctx: CompanyCtx | null, enabled: boolean): void {
  const ref = useRef(ctx);
  ref.current = ctx;
  const busy = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    const tick = async () => {
      const c = ref.current;
      if (!c || busy.current || !c.can('balances.view')) return;
      const plan = c.state.info?.collectPlan;
      const now = new Date();
      if (!collectDue(plan, c.state.collectRanAt, now)) return;
      busy.current = true;
      try {
        await runScheduled(c, plan!, now);
      } finally {
        busy.current = false;
      }
    };
    const t = window.setInterval(() => void tick(), 60_000);
    const first = window.setTimeout(() => void tick(), 8_000);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(first);
    };
  }, [enabled]);
}

async function runScheduled(c: CompanyCtx, plan: CollectPlan, now: Date): Promise<void> {
  // أول شي منسجّل إنها اشتغلت، حتى ما تنعاد (ولا من جهاز تاني)
  if (!(await c.call('markCollectRan', now.toISOString()))) return;
  const rows = scheduledCollectRows(c.state, plan, today());
  if (!rows.length) return;
  const wa = await api.wa.get().catch(() => null);
  const shop = c.state.info?.name ?? '';
  let sent = 0;
  let manual = 0;
  let lastError = '';
  for (const r of rows) {
    const to = r.party.waGroup ? null : r.party.phone ? whatsappNumber(r.party.phone) : null;
    if (!wa || !to || sent >= MAX_PER_RUN) {
      manual++;
      continue;
    }
    const res = await api.wa.send(to, [r.party.name, amountsOf(c, r.amounts), shop]).catch((e: Error) => ({ ok: false as const, error: e.message }));
    if (res.ok) {
      sent++;
      await c.call('markReminded', r.party.id, new Date().toISOString());
    } else {
      manual++;
      lastError = res.error;
      // الرمز أو القالب غلط: ما في داعي نكمّل
      if (/رمز الوصول|القالب|المتغيرات|الحد المسموح/.test(res.error)) {
        manual += rows.length - sent - manual;
        break;
      }
    }
    await new Promise((ok) => setTimeout(ok, PAUSE_MS));
  }
  if (sent) c.notify(`انبعتت ${sent} مطالبة عالواتساب لحالها`);
  if (lastError) c.notify(`ما انبعتت كلها: ${lastError}`, 'error');
  if (manual) {
    c.notify(`صار وقت المطالبة: ${manual} زبون بدهن إرسال من عندك`);
    c.navigate('debts', 'collect');
  }
}

/** الإعدادات ← الطباعة والفواتير: موعد المطالبة + الربط الرسمي مع ميتا (على هالجهاز). */
export function CollectAutoCard() {
  const { state, call, notify, can, session } = useCompany();
  const saved = state.info!.collectPlan;
  const [on, setOn] = useState(!!saved);
  const [plan, setPlan] = useState<CollectPlan>(saved ?? DEFAULT_PLAN);
  const [wa, setWa] = useState<WaCloudPublic | null>(null);
  const [form, setForm] = useState({ phoneId: '', token: '', template: 'debt_reminder', lang: 'ar' });
  const [testTo, setTestTo] = useState('');
  const mainDevice = session.kind === 'local';
  useEffect(() => {
    void api.wa
      .get()
      .then((w) => {
        setWa(w);
        if (w) setForm({ phoneId: w.phoneId, token: '', template: w.template, lang: w.lang });
      })
      .catch(() => {});
  }, []);
  if (!can('settings.manage')) return null;
  const toggleDay = (d: number) => setPlan({ ...plan, days: plan.days.includes(d) ? plan.days.filter((x) => x !== d) : [...plan.days, d].sort() });
  const next = on && plan.days.length ? nextSlotText(plan) : '';

  return (
    <section className="card collect-auto">
      <h3>المطالبة التلقائية بالديون</h3>
      <p className="muted">بالأيام والساعة اللي بتختارها، البرنامج بيطالب الزباين لحالو. إذا ربطت حساب واتساب الأعمال الرسمي (تحت) بتنبعت الرسائل بدون ما تكبس شي وبدون خطر حظر، وإلا بتنفتحلك «المطالبة الجماعية» جاهزة وبتكبس «التالي».</p>
      <label className="check">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> شغّل المطالبة المجدولة
      </label>
      {on && (
        <div className="collect-plan">
          <div className="day-pick">
            {DAYS.map((name, d) => (
              <button key={d} type="button" className={plan.days.includes(d) ? 'active' : ''} onClick={() => toggleDay(d)}>
                {name}
              </button>
            ))}
          </div>
          <div className="form-grid">
            <label className="field">
              <span>الساعة</span>
              <input type="time" value={plan.time} onChange={(e) => setPlan({ ...plan, time: e.target.value || '10:00' })} />
            </label>
            <label className="field">
              <span>مين بنطالب</span>
              <select value={plan.filter} onChange={(e) => setPlan({ ...plan, filter: e.target.value as CollectPlan['filter'] })}>
                <option value="late">المتأخرين عن موعد السداد بس</option>
                <option value="all">كل اللي إلنا عليهن</option>
              </select>
            </label>
            <label className="field">
              <span>ما نرجع نطالب نفس الزبون قبل (يوم)</span>
              <input type="number" min={1} max={30} value={plan.gapDays} onChange={(e) => setPlan({ ...plan, gapDays: Math.max(1, Math.min(30, Math.round(Number(e.target.value) || 1))) })} />
            </label>
          </div>
          {next && <p className="muted">{`المطالبة الجاية: ${next}`}</p>}
          {!mainDevice && <p className="bad-note">المطالبة بتشتغل على الجهاز الرئيسي (اللي عليه البيانات) وهو مفتوح.</p>}
        </div>
      )}
      <div className="form-actions">
        <button
          className="primary"
          onClick={async () => {
            if (on && !plan.days.length) return notify('اختار يوم واحد عالأقل', 'error');
            if (await call('updateCompany', { collectPlan: on ? plan : undefined })) notify(on ? 'تم حفظ موعد المطالبة' : 'انطفت المطالبة المجدولة');
          }}
        >
          حفظ الموعد
        </button>
      </div>

      <h4>الإرسال التلقائي الرسمي (WhatsApp Business من ميتا)</h4>
      {wa ? <p className="good">{`مربوط على هالجهاز: الرقم ${wa.phoneId}، القالب ${wa.template}`}</p> : <p className="muted">مش مربوط على هالجهاز. بدونه المطالبة بتنفتحلك لتكبس «التالي».</p>}
      <details className="wa-steps">
        <summary>كيف بربطه؟</summary>
        <ol>
          <li>ادخل business.facebook.com ← WhatsApp Manager وضيف رقم مخصّص للمحل (ما يكون عليه واتساب عادي).</li>
          <li>اعمل قالب (Message template) فئة Utility، لغة Arabic، والنص هيك بالضبط (المتغيرات: الاسم، المبلغ، اسم المحل):</li>
        </ol>
        <pre className="reminder-sample" dir="rtl">{WA_TEMPLATE_TEXT}</pre>
        <button type="button" className="ghost small" onClick={() => void navigator.clipboard.writeText(WA_TEMPLATE_TEXT).then(() => notify('انتسخ نص القالب'))}>
          نسخ نص القالب
        </button>
        <ol start={3}>
          <li>لما يوافقوا على القالب: من System users اعمل رمز وصول دائم (Access token) بصلاحية whatsapp_business_messaging.</li>
          <li>حط تحت: Phone number ID (من API Setup)، الرمز، واسم القالب.</li>
        </ol>
        <p className="muted">ميتا بتاخد رسوم صغيرة على كل رسالة من بطاقتك هناك، والإرسال بيصير والبرنامج مفتوح وفي إنترنت.</p>
      </details>
      <div className="form-grid">
        <label className="field">
          <span>Phone number ID</span>
          <input value={form.phoneId} onChange={(e) => setForm({ ...form, phoneId: e.target.value })} dir="ltr" inputMode="numeric" />
        </label>
        <label className="field">
          <span>{wa?.hasToken ? 'رمز الوصول (فاضي = بيضل القديم)' : 'رمز الوصول (Access token)'}</span>
          <input value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} dir="ltr" type="password" autoComplete="off" />
        </label>
        <label className="field">
          <span>اسم القالب</span>
          <input value={form.template} onChange={(e) => setForm({ ...form, template: e.target.value })} dir="ltr" />
        </label>
        <label className="field">
          <span>لغة القالب</span>
          <input value={form.lang} onChange={(e) => setForm({ ...form, lang: e.target.value })} dir="ltr" />
        </label>
      </div>
      <div className="form-actions">
        <button
          className="primary"
          onClick={async () => {
            try {
              setWa(await api.wa.set(form));
              setForm({ ...form, token: '' });
              notify('انحفظ الربط على هالجهاز');
            } catch (e) {
              notify((e as Error).message, 'error');
            }
          }}
        >
          حفظ الربط
        </button>
        {wa && (
          <button
            type="button"
            onClick={async () => {
              if (!(await askConfirm('تشيل الربط مع واتساب الأعمال من هالجهاز؟'))) return;
              setWa(await api.wa.set(null));
              notify('انشال الربط');
            }}
          >
            شيل الربط
          </button>
        )}
      </div>
      {wa && (
        <div className="form-actions">
          <input value={testTo} onChange={(e) => setTestTo(e.target.value)} dir="ltr" placeholder="رقم للتجربة 09..." style={{ maxWidth: 200 }} />
          <button
            type="button"
            onClick={async () => {
              const to = whatsappNumber(testTo);
              if (!to) return notify('اكتب رقم صحيح', 'error');
              const r = await api.wa.send(to, ['زبون تجربة', money(state, 4300), state.info?.name ?? '']).catch((e: Error) => ({ ok: false as const, error: e.message }));
              notify(r.ok ? 'انبعتت رسالة التجربة' : r.error, r.ok ? 'ok' : 'error');
            }}
          >
            ابعت رسالة تجربة
          </button>
        </div>
      )}
    </section>
  );
}

function nextSlotText(plan: CollectPlan): string {
  // أقرب موعد جاي: منطلع آخر موعد فات بعد أسبوع لقدّام ومنرجع يوم يوم
  const now = new Date();
  for (let ahead = 0; ahead <= 7; ahead++) {
    const probe = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, 23, 59);
    const slot = lastCollectSlot(plan, probe);
    if (slot && slot > now) return `${DAYS[slot.getDay()]} ${slot.toLocaleDateString('en-GB')} الساعة ${plan.time}`;
  }
  return '';
}
