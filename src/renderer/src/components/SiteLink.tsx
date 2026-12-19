import { useEffect, useRef, useState } from 'react';
import type { CompanyState } from '../../../core';
import { customPriceLists } from '../../../core';
import type { SiteLinkStatus } from '../../../app/site-link';
import { api, useCompany, type CompanyCtx } from '../api';
import { askConfirm } from './ui';
import { buildSiteCatalog, siteItems, siteOrderDraft } from './siteLink';

const SITE_CHANGED = 'wazn:site-changed';

/**
 * «ربط الموقع (API)» بالخلفية على الجهاز الرئيسي: كل دقيقة بيرفع المواد إذا تغيّرت،
 * وبيسحب طلبات الموقع الجديدة وبيحطها مسودات فواتير مبيع.
 */
export function useSiteLink(ctx: CompanyCtx | null, enabled: boolean): void {
  const ref = useRef(ctx);
  ref.current = ctx;
  const busy = useRef(false);
  const lastState = useRef<CompanyState | null>(null);
  const lastKey = useRef('');
  useEffect(() => {
    if (!enabled) return;
    const tick = async (force = false) => {
      const c = ref.current;
      if (!c || busy.current) return;
      busy.current = true;
      try {
        const auto = await api.site.auto().catch(() => null);
        if (!auto) return;
        const key = `${auto.list}|${auto.showQty}|${auto.inStockOnly}|${auto.syncedAt ? '' : 'new'}`;
        const old = auto.syncedAt ? Date.now() - new Date(auto.syncedAt).getTime() > 6 * 3600_000 : true;
        if (force || old || c.state !== lastState.current || key !== lastKey.current) {
          await api.site.push(buildSiteCatalog(c.state, auto), force);
          lastState.current = c.state;
          lastKey.current = key;
        }
        const orders = await api.site.pull();
        if (!orders.length) return;
        const ids: string[] = [];
        const drafts: Record<string, number> = {};
        for (const o of orders) {
          try {
            const r = await api.call<{ number: number }>('saveDraft', siteOrderDraft(c.state, o, auto.list));
            ids.push(o.id);
            drafts[o.id] = r.value.number;
          } catch (e) {
            c.notify(`طلب الموقع ${o.id} ما انحفظ: ${(e as Error).message}`, 'error');
            break;
          }
        }
        if (ids.length) {
          await api.site.ack(ids, drafts);
          c.notify(ids.length === 1 ? `وصل طلب جديد من الموقع (مسودة رقم ${drafts[ids[0]!]})` : `وصل ${ids.length} طلبات جديدة من الموقع (بالمسودات)`);
        }
      } catch {
        // بلا نت أو اللوحة ما ردّت: منرجع نجرّب الدقيقة الجاية (الخطأ بيبيّن بالإعدادات)
      } finally {
        busy.current = false;
      }
    };
    const t = window.setInterval(() => void tick(), 60_000);
    const first = window.setTimeout(() => void tick(), 5_000);
    const now = () => void tick(true);
    window.addEventListener(SITE_CHANGED, now);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(first);
      window.removeEventListener(SITE_CHANGED, now);
    };
  }, [enabled]);
}

/** الإعدادات ← ربط الموقع (API). */
export function SiteLinkTab() {
  const { state, notify } = useCompany();
  const [s, setS] = useState<SiteLinkStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.site.status().then(setS).catch((e: Error) => notify(e.message, 'error'));
  useEffect(() => {
    void load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, []);
  if (!s) return null;

  if (!s.available) {
    return (
      <section className="card">
        <h3>ربط الموقع (API)</h3>
        <p>خدمة إضافية اختيارية: إذا عندك موقع أو متجر إلكتروني، بيقرا المواد والأسعار والمتوفر من وزن لحالو، وطلبات الزباين من الموقع بتوصل لهون كمسودات فواتير.</p>
        <p className="muted">هذه الخدمة غير مفعّلة في ترخيصك. تواصل معنا لتفعيلها، وبعدها تظهر هنا مباشرة.</p>
      </section>
    );
  }

  const run = async (f: () => Promise<SiteLinkStatus>, done?: string) => {
    setBusy(true);
    try {
      setS(await f());
      window.dispatchEvent(new Event(SITE_CHANGED));
      if (done) notify(done);
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const cfg = s.config;
  const lists = customPriceLists(state.info);
  const count = siteItems(state).length;
  const copy = (text: string, what: string) => navigator.clipboard.writeText(text).then(() => notify(`تم نسخ ${what}`));
  const setOpt = (o: { list?: string; showQty?: boolean; inStockOnly?: boolean }) => cfg && void run(() => api.site.options({ list: cfg.list ?? '', showQty: !!cfg.showQty, inStockOnly: !!cfg.inStockOnly, ...o }), 'انحفظ، والموقع بيتحدّث خلال دقيقة');

  return (
    <section className="card site-link">
      <h3>ربط الموقع (API)</h3>
      <p className="muted">موقع المحل بيقرا المواد والأسعار من وزن، وبيبعت طلبات الزباين بتوصل هون كمسودات فواتير مبيع (بتراجعها وبتعتمدها). لازم يضل البرنامج مفتوح على هالجهاز ومتصل بالإنترنت حتى تتحدّث المواد وتوصل الطلبات.</p>
      <label className="check">
        <input type="checkbox" checked={s.enabled} disabled={busy} onChange={(e) => void run(() => api.site.setup(e.target.checked), e.target.checked ? 'ربط الموقع اشتغل' : 'انطفى ربط الموقع')} />
        تشغيل ربط الموقع
      </label>
      {s.enabled && cfg && (
        <>
          <div className="kv">
            <span>عنوان الـAPI</span>
            <strong className="mono selectable" dir="ltr">{cfg.base}</strong>
          </div>
          <div className="kv">
            <span>مفتاح الموقع (لمبرمج الموقع)</span>
            <strong className="mono selectable" dir="ltr" style={{ wordBreak: 'break-all' }}>{cfg.site}</strong>
          </div>
          <div className="button-row">
            <button onClick={() => copy(cfg.site, 'المفتاح')}>نسخ المفتاح</button>
            <button onClick={() => copy(cfg.base, 'العنوان')}>نسخ العنوان</button>
          </div>
          <p className="muted">
            الشرح الكامل لمبرمج الموقع: <span className="mono selectable" dir="ltr">waznsy.com/api.html</span>
          </p>
          <p className="bad">هالمفتاح بيخلّي الموقع يقرا المواد والأسعار ويبعت طلبات. عطيه لمبرمج موقعك بس، وإذا انكشف اكبس «مفتاح جديد».</p>
          <h4>شو بيطلع بالموقع</h4>
          <label>
            الأسعار من
            <select value={cfg.list ?? ''} disabled={busy} onChange={(e) => setOpt({ list: e.target.value })}>
              <option value="">سعر المفرق</option>
              <option value="wholesale">سعر الجملة</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={!!cfg.showQty} disabled={busy} onChange={(e) => setOpt({ showQty: e.target.checked })} />
            إظهار الكمية المتوفرة (وإلا «متوفر / غير متوفر» بس)
          </label>
          <label className="check">
            <input type="checkbox" checked={!!cfg.inStockOnly} disabled={busy} onChange={(e) => setOpt({ inStockOnly: e.target.checked })} />
            بس المواد اللي إلها رصيد
          </label>
          <p className="muted">المواد المخفية و«مش للبيع» واللي بلا سعر ما بتطلع. عدد المواد اللي ممكن تطلع: {count}.</p>
          <div className="kv">
            <span>آخر تحديث للموقع</span>
            <strong>{cfg.syncedAt ? new Date(cfg.syncedAt).toLocaleString('ar-SY-u-nu-latn') : 'لسا'}</strong>
          </div>
          {cfg.error && <p className="bad">آخر محاولة ما زبطت: {cfg.error}</p>}
          <div className="button-row">
            <button disabled={busy} onClick={() => window.dispatchEvent(new Event(SITE_CHANGED))}>
              تحديث الموقع هلق
            </button>
            <button
              disabled={busy}
              onClick={async () => {
                if (await askConfirm('المفتاح القديم بيوقف فوراً، ولازم تعطي الجديد لمبرمج الموقع. متابعة؟')) void run(() => api.site.setup(true, true), 'انعمل مفتاح جديد');
              }}
            >
              مفتاح جديد
            </button>
          </div>
        </>
      )}
    </section>
  );
}
