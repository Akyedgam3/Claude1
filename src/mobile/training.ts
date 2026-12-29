// نسخة التدريب (دورات وزن): نسخة الويب بـ ?train ورابط موقّع من اللوحة (#t=…).
// كل متدرب إلو قاعدة بيانات لحالو بالمتصفح، وبتنمسح لما تخلص مدة التدريب.
import { verifyText } from '../license/format';
import { LICENSE_PUBLIC_KEY } from '../license/public-key';

export interface TrainToken {
  t: 'train';
  /** معرّف قصير من رقم المتدرب */
  id: string;
  name: string;
  /** المستويات الشغّالة */
  c: string[];
  /** آخر يوم تدريب (ISO) */
  exp: string;
}

const KEY = 'wazn.trainToken';
const DBS = 'wazn.trainDbs';
export const trainDbName = (id: string) => `wazn-vfs-train-${id}`;
export const TRAIN_LIMITS = { items: 100, invoices: 300, companies: 3 };

/** الصفحة مفتوحة كنسخة تدريب (?train) */
export const wantsTraining = () => typeof location !== 'undefined' && new URLSearchParams(location.search).has('train');

export function parseTrainToken(text: string): TrainToken | null {
  const p = verifyText<TrainToken>(text, LICENSE_PUBLIC_KEY);
  return p && p.t === 'train' && /^[0-9a-f]{6,32}$/.test(p.id) && typeof p.exp === 'string' && Array.isArray(p.c) ? p : null;
}

function deleteDb(name: string): Promise<void> {
  return new Promise((res) => {
    try {
      const r = indexedDB.deleteDatabase(name);
      r.onsuccess = r.onerror = r.onblocked = () => res();
    } catch {
      res();
    }
  });
}

function knownDbs(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(DBS) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

/** بيمسح بيانات كل تدريب خلصت مدتو (بهالمتصفح) */
export async function wipeExpiredTraining(now = Date.now()): Promise<void> {
  const dbs = knownDbs();
  for (const [id, exp] of Object.entries(dbs)) {
    if (Date.parse(exp) > now) continue;
    await deleteDb(trainDbName(id));
    delete dbs[id];
  }
  localStorage.setItem(DBS, JSON.stringify(dbs));
}

/**
 * الرابط من صفحة الدورات: #t=<توكن>. بينحفظ حتى إعادة فتح /app/?train تكمّل بنفس التدريب.
 * بيرجّع التوكن الصالح، أو { expired } إذا خلصت المدة، أو null.
 */
export async function startTraining(now = Date.now()): Promise<TrainToken | { expired: true; name?: string } | null> {
  const fromHash = /[#&]t=([A-Za-z0-9_\-.]+)/.exec(location.hash)?.[1];
  if (fromHash) {
    // بس الرابط الصالح بينحفظ (المزوّر ما بيمسح تدريب شغّال)
    if (parseTrainToken(fromHash)) localStorage.setItem(KEY, fromHash);
    history.replaceState(null, '', location.pathname + location.search);
  }
  // رابط تدريب جديد بنفس الصفحة (تغيّر بس اللي بعد #): إعادة تحميل
  addEventListener('hashchange', () => {
    if (/[#&]t=/.test(location.hash)) location.reload();
  });
  const text = localStorage.getItem(KEY);
  const tok = text ? parseTrainToken(text) : null;
  if (tok) {
    const dbs = knownDbs();
    if (dbs[tok.id] !== tok.exp) localStorage.setItem(DBS, JSON.stringify({ ...dbs, [tok.id]: tok.exp }));
  }
  await wipeExpiredTraining(now);
  if (!tok) return null;
  if (Date.parse(tok.exp) <= now) {
    localStorage.removeItem(KEY);
    return { expired: true, name: tok.name };
  }
  return tok;
}

/** صفحة بسيطة (قبل ما يشتغل البرنامج) إذا ما في تدريب صالح */
export function trainingGate(expired: boolean): void {
  document.documentElement.dir = 'rtl';
  document.body.style.cssText = 'margin:0;background:#f4f7f6;color:#14302b;min-height:100vh';
  document.body.innerHTML = `<div style="font-family:Cairo,system-ui,sans-serif;max-width:440px;margin:15vh auto;padding:28px;text-align:center;line-height:1.8;background:#fff;border-radius:18px;box-shadow:0 8px 30px rgba(0,0,0,.08)">
    <h2 style="color:#0f766e">${expired ? 'خلصت فترة التدريب' : 'نسخة التدريب'}</h2>
    <p>${expired ? 'انتهت مدة التدريب وانمسحت بياناتها من هالجهاز. إذا بدك تكمّل أو تعيد الامتحان، سجّل من صفحة الدورات.' : 'نسخة التدريب بتنفتح من صفحة الدورات بعد تسجيل الدخول: كبسة «افتح نسخة التدريب».'}</p>
    <p><a href="https://waznsy.com/academy.html" style="display:inline-block;background:#0f766e;color:#fff;padding:10px 22px;border-radius:12px;text-decoration:none;font-weight:700">صفحة الدورات</a></p></div>`;
}
