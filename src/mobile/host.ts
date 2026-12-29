// «العملية الرئيسية» لنسخة الموبايل: نفس قنوات window.mizan تبع الكمبيوتر، بس كلها جوا التطبيق.
// تخزين الشركات والتشفير والترخيص والصلاحيات هو نفس كود الكمبيوتر حرفياً (src/storage، src/license، src/app/executor).
// الموبايل نسخة مستقلة: ما في شبكة محلية ولا شاشة زبون، والطباعة والتصدير عبر أندرويد.
import { loadChunk } from './chunk-reload';
import { Buffer } from 'buffer';
import path from 'path-browserify';
import { ACTIVITIES, can, chartFor, defaultTaxes, startCurrencies, validBaseCurrency, PERMISSIONS, whatsappGroupLink, whatsappUrl, type Activity, type CompanyEvent, type Permission, type User } from '../core';
import { cleanWaConfig, publicWaConfig, waCloudSend, type WaCloudConfig } from '../app/wa-cloud';
import { CloudSessions, CLOUD_MIN_DEVICES } from '../app/cloud-sessions';
import { execute } from '../app/executor';
import { OFFLINE, type CloudClient } from '../cloud/client';
import { newCloudCode, normalizeCloudCode } from '../cloud/code';
import { FEED_CHECK_HOURS, LICENSE_FEED_URLS, LICENSE_REDEEM_URLS, PANEL_URL } from '../license/config';
import { siteLinkHandlers, type SiteLinkConfig } from '../app/site-link';
import { normalizeShortCode } from '../license/format';
import { LicenseManager, type LicenseStatus } from '../license/manager';
import { IS_TEST_BUILD, LICENSE_PUBLIC_KEY } from '../license/public-key';
import { buildCsv, buildWorkbook, readWorkbook, type ExportSheet } from '../main/exporter';
import { CompanyStore, peekCompany, type Credentials } from '../storage/company-store';
import { flushVfs } from './shims/fs';
import fs from './shims/fs';
import { Capacitor } from '@capacitor/core';
import { native } from './native';
import { MobileDrive, type DriveLink } from './gdrive-mobile';
import { readCsv } from '../app/csv-read';
import { readBackupConfig, writeBackupConfig } from '../main/backup-location';
import { createHash } from './shims/crypto';
import { TRAIN_LIMITS, type TrainToken } from './training';

const IS_WEB_BUILD = typeof __WAZN_WEB__ !== 'undefined' && __WAZN_WEB__ === true;
import { DEFAULT_LAN_PORT, LanClient } from '../app/lan-proto';
import { LanRemote, nativeLanFetch } from './lan-remote';
import { ServerRemote } from './server-remote';


const ROOT = '/data';
const USER_DATA = `${ROOT}/userData`;
const COMPANIES = `${ROOT}/Documents/Wazn`;
const BACKUP_FILES = ['company.json', 'keyring.json', 'journal.mzl', 'head.json'];

interface Settings {
  deviceId: string;
  recent: { name: string; dir: string }[];
  /** الاتصال عن بعد كجهاز رئيسي: رمز لكل شركة. */
  cloud?: Record<string, string>;
  /** «ربط الموقع (API)»: مفاتيح وإعدادات لكل شركة. */
  site?: Record<string, SiteLinkConfig>;
  /** آخر رمز اتصلنا فيه بجهاز رئيسي عن بعد (حتى ما ينكتب كل مرة). */
  lastCloud?: { code: string; username: string; name?: string };
  /** للعمل والجهاز الرئيسي مطفي: بصمة كلمة السر لكل (رمز + حساب) دخل قبل، والعمليات المأجّلة. */
  cloudOffline?: Record<string, { verifier: string; pending?: { id: string; method: string; at: number }[] }>;
  /** النسخ التلقائي بالجوال: كل كم دقيقة (0 = بس عند الإغلاق)، وكمان بمجلد Documents/Wazn. */
  autoBackup?: { every: number; external: boolean };
  /** حساب Google Drive المربوط بهالجوال (الرمز نفسه بيجي من خدمات غوغل كل مرة). */
  gdrive?: DriveLink;
  /** آخر كمبيوتر رئيسي بالشبكة المحلية (بعد أول مرة بتكفي كلمة السر). */
  lastRemote?: { host: string; port: number; pairingCode?: string; username?: string; name?: string; id?: string };
  lastServer?: { company: string; username: string; name?: string };
}

type Listener = (payload: unknown) => void;
const listeners = new Map<string, Set<Listener>>();
/** صفحة التحميل بالموقع (زر للجوال وزر للكمبيوتر)، ورابط تطبيق أندرويد الثابت. */
const UPDATE_PAGE = 'https://waznsy.com/get.html';
const PLAY_URL = 'market://details?id=com.waznsy.wazn';
const PLAY_WEB = 'https://play.google.com/store/apps/details?id=com.waznsy.wazn';
const APK_URL = 'https://waznsy.com/dl/Wazn.apk';
const send = (channel: string, payload?: unknown) => listeners.get(channel)?.forEach((fn) => fn(payload));

let store: CompanyStore | null = null;
let unsubscribe: (() => void) | null = null;
let license: LicenseManager;
let lastLicense: LicenseStatus | null = null;
// جوال متصل عن بعد بجهاز رئيسي (بدل شركة محلية)
let remote: CloudClient | null = null;
/** حفظ نسخة بيانات المحل عالجوال البعيد (بتفتح أسرع المرة الجاية). */
let remoteCache: { stop(): Promise<void>; schedule(): void } | null = null;
/** متصل بكمبيوتر رئيسي على نفس الشبكة (Wi-Fi). */
let lan: LanRemote | ServerRemote | null = null;
const cloudSessions = new CloudSessions(() => activeStore(), () => Math.max(CLOUD_MIN_DEVICES, (lastLicense ?? licenseStatus()).devices - 1));

// ───────── الإعدادات ─────────

const settingsFile = `${USER_DATA}/settings.json`;

function readSettings(): Settings {
  let s: Partial<Settings> = {};
  try {
    s = JSON.parse(fs.readFileSync(settingsFile, 'utf8') as string);
  } catch {
    // أول تشغيل
  }
  const full: Settings = { ...s, deviceId: s.deviceId ?? crypto.randomUUID(), recent: s.recent ?? [] };
  if (!s.deviceId) writeSettings(full);
  return full;
}

function writeSettings(s: Settings): void {
  fs.mkdirSync(USER_DATA, { recursive: true });
  fs.writeFileSync(`${settingsFile}.tmp`, JSON.stringify(s, null, 2));
  fs.renameSync(`${settingsFile}.tmp`, settingsFile);
}

function remember(name: string, dir: string): void {
  const s = readSettings();
  s.recent = [{ name, dir }, ...s.recent.filter((r) => r.dir !== dir)].slice(0, 20);
  writeSettings(s);
}

function safeFolderName(name: string): string {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim() || 'شركة';
}

function uniqueDir(name: string): string {
  let dir = path.join(COMPANIES, safeFolderName(name));
  for (let i = 2; fs.existsSync(dir); i++) dir = path.join(COMPANIES, `${safeFolderName(name)} (${i})`);
  return dir;
}

// ───────── الترخيص ─────────

/** نسخة التدريب (دورات وزن): الرابط الموقّع من اللوحة بدل الترخيص */
const training = (globalThis as { __waznTraining?: TrainToken }).__waznTraining ?? null;
/** أوامر ممنوعة بنسخة التدريب: نسخ احتياطي، استعادة، ربط، اتصال عن بعد، تفعيل */
const TRAIN_BLOCKED = /^(company:backup|company:restore|backup:setConfig|backup:chooseDir|gdrive:(link|uploadNow|restore)|lan:(host|connect)|cloud:(setup|connect|recover)|wa:(set|send)|site:|license:activate)/;

function trainingStatus(machineId: string): LicenseStatus {
  const ms = Date.parse(training!.exp) - Date.now();
  return { machineId, locked: ms <= 0, ...(ms <= 0 ? { message: 'خلصت فترة التدريب' } : {}), licenseId: `train-${training!.id}`, customer: training!.name, planName: 'نسخة تدريب', expiresAt: training!.exp, daysLeft: Math.max(0, Math.ceil(ms / 86_400_000)), devices: 1, cloud: false, onlineEnabled: false };
}

/** حدود نسخة التدريب: بتكفي للتمرين وما بتنفع محل حقيقي */
function trainingLimit(st: CompanyStore, method: string, args: unknown[]): void {
  const state = st.ledger.state;
  const items = Object.keys(state.items).length;
  if (method === 'saveItem' && !state.items[(args[0] as { id?: string } | undefined)?.id ?? ''] && items >= TRAIN_LIMITS.items) throw new Error(`نسخة التدريب فيها ${TRAIN_LIMITS.items} مادة عالأكتر`);
  if (method === 'importItems' && items + (Array.isArray((args[0] as { items?: unknown[] } | undefined)?.items) ? (args[0] as { items: unknown[] }).items.length : 0) > TRAIN_LIMITS.items) throw new Error(`نسخة التدريب فيها ${TRAIN_LIMITS.items} مادة عالأكتر`);
  if ((method === 'postInvoice' || method === 'saveDraft') && state.invoices.length >= TRAIN_LIMITS.invoices) throw new Error(`نسخة التدريب فيها ${TRAIN_LIMITS.invoices} فاتورة عالأكتر`);
}

function licenseStatus(): LicenseStatus {
  if (training) return (lastLicense = trainingStatus(license.status().machineId));
  lastLicense = license.status();
  return lastLicense;
}

function licenseBlocked(): string | null {
  const s = lastLicense ?? licenseStatus();
  return s.locked ? (s.message ?? 'البرنامج غير مفعّل') : null;
}

async function refreshLicense(): Promise<void> {
  if (training) {
    const before = lastLicense;
    const now = licenseStatus();
    if (before?.locked !== now.locked || before?.daysLeft !== now.daysLeft) send('license:changed', now);
    if (now.locked && store) {
      closeStore();
      send('company:closed', now.message);
    }
    return;
  }
  try {
    await license.refresh();
  } catch (e) {
    console.error('license refresh failed', e);
  }
  const before = lastLicense;
  const now = licenseStatus();
  if (!before || before.locked !== now.locked || before.message !== now.message || before.daysLeft !== now.daysLeft || before.devices !== now.devices || before.cloud !== now.cloud || before.expiresAt !== now.expiresAt || before.update?.version !== now.update?.version) {
    send('license:changed', now);
  }
  if (!now.locked) syncFeedRates();
  if (now.locked && store && !remote) {
    closeStore();
    send('company:closed', now.message);
  }
}

// ───────── الشركة المفتوحة ─────────

function activeStore(): CompanyStore {
  if (!store) throw new Error('لا توجد شركة مفتوحة');
  if (licenseBlocked()) throw new Error(licenseBlocked()!);
  return store;
}

function currentUser(s: CompanyStore): User {
  return s.ledger.state.users[s.user.id] ?? s.user;
}

function requirePermission(p: Permission): void {
  const s = activeStore();
  if (!can(currentUser(s), p)) throw new Error(`لا تملك صلاحية: ${PERMISSIONS[p]}`);
}

function attach(s: CompanyStore): void {
  store = s;
  // دفعة وحدة لكل عملية (متل الكمبيوتر): استيراد آلاف المواد ما بيعمل آلاف إعادة رسم
  let pending: { event: CompanyEvent; seq: number; hash: string }[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const off = s.onEvent((event: CompanyEvent, seq: number, hash: string) => {
    pending.push({ event, seq, hash });
    timer ??= setTimeout(() => {
      timer = null;
      const items = pending;
      pending = [];
      send('company:events', structuredClone(items));
    }, 0);
  });
  unsubscribe = () => {
    off();
    if (timer) clearTimeout(timer);
  };
  syncFeedRates();
  autoState = null;
  void mobileAutoBackup(); // بيبلّش العدّاد من لحظة فتح الشركة
}

/** سعر الصرف من لوحة الإدارة بينسجّل لحالو بالشركة المفتوحة. */
function syncFeedRates(): void {
  if (!store || remote) return;
  try {
    store.ledger.applyFeedRates((lastLicense ?? licenseStatus()).rates);
  } catch (e) {
    console.error('feed rates', e);
  }
}

function closeStore(): void {
  cloudSessions.clear();
  if (lan) {
    void lan.close();
    lan = null;
  }
  if (remote) {
    void remoteCache?.stop();
    remoteCache = null;
    void remote.close();
    remote = null;
  }
  const s = store;
  store = null;
  unsubscribe?.();
  unsubscribe = null;
  if (!s || !s.isOpen) return;
  try {
    // نسخة احتياطية تلقائية عند كل إغلاق؛ على الموبايل منخلي آخر 5 بس حتى ما تكبر المساحة
    s.backup(path.join(s.dir, 'backups'), 5);
  } finally {
    s.close();
  }
}

function sessionInfo() {
  if (lan) return { kind: 'remote' as const, user: lan.user, company: lan.companyName, address: lan.address };
  if (remote) return { kind: 'remote' as const, user: remote.user!, company: remote.companyName, address: 'عن بعد', cloud: { offline: remote.offline, syncedAt: remote.syncedAt, pending: remote.pending.length } };
  if (!store) return null;
  return {
    kind: 'local' as const,
    user: currentUser(store),
    company: store.ledger.state.info?.name ?? store.meta.name,
    dir: store.dir,
    viaRecovery: store.viaRecovery,
    recoveredTail: store.recoveredTail,
  };
}

// ───────── النسخ الاحتياطي التلقائي بالجوال ─────────

const EVERY = [0, 60, 180, 360, 1440];
const autoCfg = () => {
  const a = readSettings().autoBackup;
  return { every: a && EVERY.includes(a.every) ? a.every : 60, external: a?.external !== false };
};
let autoState: { at: number; seq: number; path?: string; error?: string } | null = null;

// ───────── Google Drive (أندرويد) ─────────

const driveAvailable = () => !IS_WEB_BUILD && native.canDrive();
const drive = new MobileDrive({
  token: (interactive, account) => native.driveToken(interactive, account),
  fetch: (url, init) => fetch(url, init as RequestInit) as ReturnType<typeof fetch> as never,
  readLink: () => readSettings().gdrive ?? null,
  writeLink: (l) => {
    const s = readSettings();
    if (l) s.gdrive = l;
    else delete s.gdrive;
    writeSettings(s);
  },
  pack: (s) => packCompany(s.dir),
});

/** رفع على الدرايف إذا مفعّل لهالشركة وصار وقته (بدون ما يوقّف شي إذا فشل). */
function mobileDriveTick(): void {
  const s = store;
  if (!s || remote || lan || !driveAvailable() || !drive.due(s)) return;
  void drive
    .uploadNow(s)
    .catch((e) => console.error('drive upload', (e as Error).message))
    .finally(() => void flushVfs().catch(() => undefined));
}

function backupCfgOut() {
  const c = autoCfg();
  const s = store && !remote && !lan ? store : null;
  const d = s ? readBackupConfig(s) : null;
  return {
    keep: 5,
    internal: true,
    internalDir: 'داخل التطبيق',
    every: c.every,
    external: c.external,
    lastAuto: autoState?.path || autoState?.error ? { at: autoState.at, ...(autoState.path ? { path: autoState.path } : {}), ...(autoState.error ? { error: autoState.error } : {}) } : null,
    ...(d ? { drive: d.drive, driveEvery: d.driveEvery, driveKeep: d.driveKeep } : {}),
    ...(driveAvailable() && s ? { gdrive: { available: true, ...drive.status(), last: drive.state(s) } } : {}),
  };
}

/**
 * نسخة تلقائية: كل الفترة المختارة (force = التطبيق راح عالخلفية، فمنعملها إذا في جديد بدون ما نستنى).
 * بتنعمل بس إذا في حركات جديدة من آخر نسخة: داخل التطبيق (آخر 5)، وبمجلد Documents/Wazn (آخر 10).
 */
async function mobileAutoBackup(force = false): Promise<void> {
  if (training) return;
  const s = store;
  if (!s || !s.isOpen || remote || lan) return;
  const cfg = autoCfg();
  const now = Date.now();
  if (!autoState) {
    autoState = { at: now, seq: s.lastSeq };
    return;
  }
  if (s.lastSeq === autoState.seq) return;
  if (!force && (!cfg.every || now - autoState.at < cfg.every * 60_000)) return;
  const seq = s.lastSeq;
  try {
    s.backup(path.join(s.dir, 'backups'), 5);
    let where = 'داخل التطبيق';
    // الويب (آيفون): ما في مجلد ملفات، النسخة لبرّا بتنعمل يدوي من «نسخة احتياطية» (قائمة المشاركة)
    if (cfg.external && !IS_WEB_BUILD) {
      const prefix = `Wazn-${safeFolderName(s.ledger.state.info?.name ?? s.meta.name)}-`;
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      where = await native.saveToDocuments(`${prefix}${stamp}.wazn`, packCompany(s.dir), 10, prefix);
    }
    autoState = { at: now, seq, path: where };
  } catch (e) {
    autoState = { ...autoState, at: now, error: `ما انحفظت النسخة برّا التطبيق: ${(e as Error).message}` };
  }
  await flushVfs().catch(() => undefined);
}

// ───────── ملفات: مشاركة واختيار ─────────

/** نسخة احتياطية كاملة بملف واحد (المحتوى مشفّر متل ما هو). */
function packCompany(dir: string): Uint8Array {
  const files: Record<string, string> = {};
  for (const f of BACKUP_FILES) if (fs.existsSync(path.join(dir, f))) files[f] = Buffer.from(fs.readFileSync(path.join(dir, f)) as Buffer).toString('base64');
  return new TextEncoder().encode(JSON.stringify({ app: 'wazn-backup', version: 1, files }));
}

function unpackCompany(bytes: Uint8Array): Record<string, Buffer> {
  let data: { app?: string; files?: Record<string, string> };
  try {
    data = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error('الملف ليس نسخة احتياطية من وزن');
  }
  if (data.app !== 'wazn-backup' || !data.files?.['company.json'] || !data.files['journal.mzl']) throw new Error('الملف ليس نسخة احتياطية من وزن');
  return Object.fromEntries(Object.entries(data.files).filter(([k]) => BACKUP_FILES.includes(k)).map(([k, v]) => [k, Buffer.from(v, 'base64')]));
}

// ───────── القنوات ─────────

type Handler = (...args: never[]) => unknown;
const handlers = new Map<string, { fn: Handler; allowLocked: boolean }>();
const handle = (channel: string, fn: Handler, opts: { allowLocked?: boolean } = {}) => handlers.set(channel, { fn, allowLocked: !!opts.allowLocked });
const notOnMobile = (what: string) => () => {
  throw new Error(`${what} غير متاحة على نسخة الموبايل`);
};

function registerHandlers(): void {
  handle(
    'app:info',
    () => {
      const s = readSettings();
      return {
        version: __APP_VERSION__,
        license: licenseStatus(),
        recent: s.recent.filter((r) => fs.existsSync(path.join(r.dir, 'company.json'))),
        session: sessionInfo(),
        lastRemote: s.lastRemote ? { host: s.lastRemote.host, port: s.lastRemote.port, username: s.lastRemote.username ?? '', name: s.lastRemote.name ?? '', saved: !!(s.lastRemote.pairingCode && s.lastRemote.username) } : null,
        deviceName: 'Android',
        mobile: true,
      };
    },
    { allowLocked: true },
  );

  handle('license:activate', async (key: string, who?: { name?: string; phone?: string; username?: string; password?: string; ref?: string }) => {
    // كود قصير (16 حرف) أو المفتاح الطويل
    const s = key === '__account__' ? await license.activateAccount(String(who?.username ?? ''), String(who?.password ?? '')) : key === '__trial__' ? await license.startTrial({ name: String(who?.name ?? ''), phone: String(who?.phone ?? ''), ref: String(who?.ref ?? '') }) : normalizeShortCode(String(key ?? '')) ? await license.activateCode(String(key), String(who?.ref ?? '')) : license.activate(key);
    lastLicense = s;
    void refreshLicense();
    return s;
  }, { allowLocked: true });

  // أرقام البيع (فريقنا والوكلاء) من اللوحة، أو آخر نسخة محفوظة
  handle('license:contacts', async (refresh?: boolean) => license.contacts(refresh !== false), { allowLocked: true });

  handle('license:refresh', async () => {
    await refreshLicense();
    return lastLicense;
  }, { allowLocked: true });

  // تحديث أندرويد: التطبيق بينزّل الملف بحالو ويفحصه قبل التنصيب (ما في ملفات ناقصة أو مبعوتة على واتساب)
  let updateReady: string | null = null;
  const UPDATE_ERRORS: Record<string, (m: string) => string> = {
    space: (m) => `المساحة الفاضية على الجوال ما بتكفي للتحديث. فضّي حوالي ${m} ميغا (صور أو فيديوهات أو تطبيقات ما بتلزم) وجرّب مرة تانية.`,
    corrupt: () => 'ملف التحديث ما نزل كامل (النت ضعيف أو انقطع). جرّب مرة تانية على نت أقوى.',
    network: () => 'ما قدرنا نوصل لملف التحديث. تأكد من النت وجرّب مرة تانية، أو نزّله من الموقع.',
    old: (m) => `الملف اللي نزل نسخته ${m} ومش أحدث من نسختك. جرّب بعد شوي.`,
    package: () => 'الملف اللي نزل مش تطبيق وزن. نزّله من الموقع الرسمي.',
    signature: () => 'الملف اللي نزل مش من نسخة وزن الرسمية، فما رح ننصّبه. نزّله من الموقع الرسمي.',
  };
  /** نسخة الويب (آيفون): ما في شي ينزّل، النسخة الجديدة بتنحمّل من الموقع. منجيب الملفات من جديد بدون الكاش ومنعيد التحميل.
   *  (كانت تفتح صفحة التحميل، والآيفون بيطلّع «التطبيق ليس مثبتاً» لأنها لملف ويندوز/أندرويد.) */
  const reloadWeb = async (): Promise<'browser'> => {
    try {
      await Promise.all(['./', './index.html'].map((u) => fetch(u, { cache: 'reload' }).catch(() => undefined)));
      await caches?.keys?.().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))).catch(() => undefined);
    } catch {
      /* بدون نت: منعيد التحميل على كل حال */
    }
    location.reload();
    return 'browser';
  };
  handle('app:openUpdate', async () => {
    const u = (lastLicense ?? licenseStatus()).update;
    if (!u) throw new Error('لا يوجد تحديث');
    if (!Capacitor.isNativePlatform()) return reloadWeb();
    if (native.isPlayStore()) {
      // نسخة Google Play: التحديث من المتجر
      await native.openUrl(PLAY_URL).catch(() => native.openUrl(PLAY_WEB));
      return 'browser';
    }
    if (!native.canSelfUpdate()) {
      await native.openUrl(UPDATE_PAGE);
      return 'browser';
    }
    if (updateReady !== u.version) {
      // رابط القائمة عادةً لملف الكمبيوتر أو صفحة التحميل: الجوال دايماً بياخد تطبيق أندرويد
      const url = /\.apk(\?|$)/i.test(u.url) ? u.url : APK_URL;
      try {
        await native.downloadUpdate(url, (done, total) => send('update:progress', { done, total }));
      } catch (e) {
        const err = e as Error & { code?: string };
        throw new Error((UPDATE_ERRORS[err.code ?? ''] ?? UPDATE_ERRORS.network!)(err.message));
      } finally {
        send('update:progress', null);
      }
      updateReady = u.version;
    }
    const r = await native.installUpdate();
    return r.needPermission ? 'permission' : 'installing';
  }, { allowLocked: true });

  handle('app:openVideos', async () => {
    await native.openUrl('https://waznsy.com/#videos');
    return true;
  });

  handle('app:whatsapp', async (phone: unknown, text: unknown) => {
    await native.openUrl(whatsappUrl(String(phone ?? ''), String(text ?? '')));
    return true;
  });

  // مجموعة واتساب: منسخ الرسالة ومنفتح المجموعة (الرابط ما بياخد نص)
  handle('app:openGroup', async (link: unknown, text: unknown) => {
    const url = whatsappGroupLink(String(link ?? ''));
    if (!url) throw new Error('رابط مجموعة الواتساب غير صالح');
    if (text) await navigator.clipboard.writeText(String(text).slice(0, 6000)).catch(() => {});
    await native.openUrl(url);
    return true;
  });

  // المطالبة التلقائية (WhatsApp Cloud API): على هالجهاز بس، بملفات التطبيق المشفّرة
  const waFile = `${USER_DATA}/wa-cloud.json`;
  const readWa = (): WaCloudConfig | null => {
    try {
      return JSON.parse(String(fs.readFileSync(waFile, 'utf8'))) as WaCloudConfig;
    } catch {
      return null;
    }
  };
  handle('wa:get', () => publicWaConfig(readWa()));
  handle('wa:set', (cfg: unknown) => {
    if (cfg === null) {
      fs.rmSync(waFile, { force: true });
      return null;
    }
    const next = cleanWaConfig((cfg ?? {}) as Partial<WaCloudConfig>, readWa());
    fs.writeFileSync(waFile, JSON.stringify(next));
    return publicWaConfig(next);
  });
  handle('wa:send', async (to: unknown, params: unknown) => {
    const cfg = readWa();
    if (!cfg) return { ok: false, error: 'المطالبة التلقائية مش مربوطة على هالجهاز' };
    if (!Array.isArray(params) || params.length > 10) throw new Error('بيانات غير صالحة');
    return waCloudSend(fetch as never, cfg, String(to ?? ''), params.map(String));
  });

  // صورة للواتساب: قائمة المشاركة (بتختار واتساب وبعدين المحادثة)، وبالويب مشاركة المتصفح أو تنزيل
  handle('app:whatsappImage', async (_phone: unknown, png: unknown, name: unknown, caption: unknown) => {
    if (!(png instanceof Uint8Array) || png.length > 15_000_000) throw new Error('صورة غير صالحة');
    // اسم الملف بالإنجليزي وبلا مسافات: في تطبيقات (منها واتساب) بترفض الملفات اللي اسمها عربي بالمشاركة
    void name;
    const file = `wazn-${Date.now()}.png`;
    if (!Capacitor.isNativePlatform()) {
      const f = new File([png as BlobPart], file, { type: 'image/png' });
      if (navigator.canShare?.({ files: [f] })) {
        await navigator.share({ files: [f], text: String(caption ?? '') }).catch((e: Error) => { if (e.name !== 'AbortError') throw e; });
        return 'shared';
      }
    }
    return (await native.shareFile(file, png, 'image/png')) ? 'shared' : null;
  });

  handle('app:openUpdatePage', async () => {
    if (!Capacitor.isNativePlatform()) return reloadWeb().then(() => true);
    if (native.isPlayStore()) {
      await native.openUrl(PLAY_URL).catch(() => native.openUrl(PLAY_WEB));
      return true;
    }
    await native.openUrl(UPDATE_PAGE);
    return true;
  }, { allowLocked: true });

  handle('app:activities', () => Object.values(ACTIVITIES).map((a) => ({ id: a.id, name: a.name, description: a.description, icon: a.icon })), { allowLocked: true });

  handle('company:create', (o: { name: string; activity: Activity; baseCurrency: string; phone?: string; address?: string; ownerName: string; username: string; password: string }) => {
    if (!o.name?.trim()) throw new Error('اسم الشركة مطلوب');
    if (!(o.activity in ACTIVITIES)) throw new Error('نوع النشاط غير معروف');
    closeStore();
    const dir = uniqueDir(o.name);
    const { store: s, recoveryCode } = CompanyStore.create(dir, {
      info: {
        name: o.name.trim(),
        activity: o.activity,
        baseCurrency: validBaseCurrency(o.baseCurrency),
        fiscalYearStart: '01-01',
        ...(o.phone ? { phone: o.phone } : {}),
        ...(o.address ? { address: o.address } : {}),
      },
      currencies: startCurrencies(validBaseCurrency(o.baseCurrency)),
      accounts: chartFor(o.activity, validBaseCurrency(o.baseCurrency)),
      taxes: defaultTaxes(validBaseCurrency(o.baseCurrency)),
      owner: { username: o.username, displayName: o.ownerName || o.username, password: o.password },
    });
    attach(s);
    remember(o.name.trim(), dir);
    return { dir, recoveryCode };
  });

  handle('company:peek', (dir?: string) => {
    if (!dir) throw new Error('اختار الشركة من القائمة، أو استعيد نسخة احتياطية');
    const { meta, usernames } = peekCompany(dir);
    return { dir, name: meta.name, activity: meta.activity, usernames };
  });

  handle('company:login', (dir: string, creds: Credentials) => {
    closeStore();
    const s = CompanyStore.open(dir, creds);
    attach(s);
    remember(s.ledger.state.info?.name ?? s.meta.name, dir);
    return sessionInfo();
  });

  // استعادة: ملف النسخة الاحتياطية (من واتساب أو التنزيلات) بيصير شركة جديدة على الموبايل
  handle('company:restore', async () => {
    const picked = await native.pickFile('.wazn,application/json,application/octet-stream,*/*');
    if (!picked) return null;
    return restoreBytes(picked.bytes);
  });

  /** ملف نسخة احتياطية (من الجهاز أو من الدرايف) بيصير شركة جديدة على الموبايل. */
  function restoreBytes(bytes: Uint8Array) {
    const files = unpackCompany(bytes);
    const meta = JSON.parse(files['company.json']!.toString('utf8')) as { name?: string };
    const dir = uniqueDir(`${meta.name ?? 'شركة'} (مستعادة)`);
    fs.mkdirSync(dir, { recursive: true });
    for (const [f, data] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), data);
    const peek = peekCompany(dir);
    return { dir, name: peek.meta.name, activity: peek.meta.activity, usernames: peek.usernames };
  }

  handle('company:close', () => closeStore(), { allowLocked: true });
  handle('company:state', () => {
    if (lan) return lan.snapshot();
    if (remote) return remote.snapshot();
    const s = activeStore();
    return { state: s.ledger.state, seq: s.lastSeq };
  });
  handle('company:call', (method: string, args: unknown[]) => {
    if (lan) return lan.call(method, args);
    if (remote) return remote.call(method, args);
    const s = activeStore();
    if (training) trainingLimit(s, method, args);
    return execute(s, currentUser(s), method, args);
  });

  // نسخة احتياطية: داخلية، أو ملف بينبعت (واتساب، درايف، فلاشة...)
  handle('backup:config', () => {
    requirePermission('backup.manage');
    return backupCfgOut();
  });
  handle('backup:setConfig', (cfg: { every?: number; external?: boolean; drive?: boolean; driveEvery?: number; driveKeep?: number }) => {
    requirePermission('backup.manage');
    const s = readSettings();
    const cur = autoCfg();
    s.autoBackup = { every: EVERY.includes(Number(cfg?.every)) ? Number(cfg.every) : cur.every, external: cfg?.external ?? cur.external };
    writeSettings(s);
    const st = store && !remote && !lan ? store : null;
    if (st && (cfg?.drive !== undefined || cfg?.driveEvery !== undefined || cfg?.driveKeep !== undefined)) {
      const cur = readBackupConfig(st);
      writeBackupConfig(st, { ...cur, ...(cfg.drive !== undefined ? { drive: cfg.drive === true } : {}), ...(cfg.driveEvery !== undefined ? { driveEvery: Number(cfg.driveEvery) } : {}), ...(cfg.driveKeep !== undefined ? { driveKeep: Number(cfg.driveKeep) } : {}) });
      if (cfg.drive) mobileDriveTick();
    }
    return backupCfgOut();
  });

  // Google Drive (تطبيق أندرويد بس؛ نسخة الويب على الآيفون بالمشاركة اليدوية)
  const needDrive = () => {
    if (!driveAvailable()) throw new Error('Google Drive متاح بتطبيق أندرويد بس');
  };
  handle('gdrive:status', () => ({ available: driveAvailable(), ...(driveAvailable() ? drive.status() : { linked: false }) }), { allowLocked: true });
  handle('gdrive:link', async () => {
    needDrive();
    const who = await drive.link();
    // أول ربط وفي شركة مفتوحة: منشغّل الرفع التلقائي لإلها ومنرفع أول نسخة
    const st = store && !remote && !lan ? store : null;
    if (st && can(currentUser(st), 'backup.manage')) {
      writeBackupConfig(st, { ...readBackupConfig(st), drive: true });
      void drive.uploadNow(st).catch(() => undefined).finally(() => void flushVfs().catch(() => undefined));
    }
    await flushVfs().catch(() => undefined);
    return who;
  }, { allowLocked: true });
  handle('gdrive:unlink', async () => {
    needDrive();
    await drive.unlink();
    await flushVfs().catch(() => undefined);
  }, { allowLocked: true });
  handle('gdrive:uploadNow', async () => {
    needDrive();
    requirePermission('backup.manage');
    const up = await drive.uploadNow(activeStore());
    await flushVfs().catch(() => undefined);
    return up.name;
  });
  handle('gdrive:list', async () => {
    needDrive();
    return drive.list();
  }, { allowLocked: true });
  handle('gdrive:restore', async (id: string) => {
    needDrive();
    return restoreBytes(await drive.download(String(id)));
  }, { allowLocked: true });
  handle('backup:chooseDir', notOnMobile('اختيار مجلد للنسخ'));
  handle('backup:reveal', notOnMobile('فتح مجلد النسخ'));

  handle('company:backup', async (toExternal: boolean) => {
    if (lan) throw new Error('النسخة الاحتياطية بتنعمل على الكمبيوتر الرئيسي نفسه (البيانات محفوظة عليه)');
    if (remote) {
      // جوال بعيد: النسخة من الجهاز الرئيسي عبر السحابة
      const bytes = await remote.backup();
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      return native.shareFile(`Wazn-${safeFolderName(remote.companyName)}-${stamp}.wazn`, bytes, 'application/octet-stream');
    }
    requirePermission('backup.manage');
    const s = activeStore();
    const dest = s.backup(path.join(s.dir, 'backups'), 5);
    if (!toExternal) return dest;
    await flushVfs();
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    return native.shareFile(`Wazn-${safeFolderName(s.meta.name)}-${stamp}.wazn`, packCompany(s.dir), 'application/octet-stream');
  });

  handle('company:wipe', (o: { mode: string; password: string }) => {
    const s = activeStore();
    const user = currentUser(s);
    if (user.role !== 'owner') throw new Error('تصفير الشركة للمالك فقط');
    if (o?.mode !== 'transactions' && o?.mode !== 'all') throw new Error('نوع تصفير غير معروف');
    if (!s.verify(user.username, String(o.password ?? ''))) throw new Error('كلمة السر غير صحيحة');
    const backupDir = s.reset(o.mode);
    send('company:reset');
    return backupDir;
  });

  handle('company:reveal', notOnMobile('فتح مجلد الشركة'));
  handle('lan:status', notOnMobile('تشغيل الجوال كجهاز رئيسي بالشبكة المحلية'));
  handle('lan:host', notOnMobile('تشغيل الجوال كجهاز رئيسي بالشبكة المحلية'));
  // الجوال كجهاز فرعي: بيوصل لكمبيوتر رئيسي على نفس الـ Wi-Fi (بالعنوان أو بمسح QR من الكمبيوتر)
  handle('lan:discover', () => [], { allowLocked: true });
  handle('lan:connect', async (o: { host?: string; port?: number; pairingCode?: string; username?: string; password: string; saved?: boolean }) => {
    const s = readSettings();
    const last = s.lastRemote;
    if (o?.saved && !(last?.pairingCode && last.username)) throw new Error('ما في جهاز رئيسي محفوظ، دخّل البيانات مرة وحدة');
    const target = o?.saved
      ? { host: last!.host, port: last!.port, pairingCode: last!.pairingCode!, username: last!.username! }
      : { host: String(o?.host ?? '').trim(), port: Number(o?.port) || DEFAULT_LAN_PORT, pairingCode: String(o?.pairingCode ?? ''), username: String(o?.username ?? '') };
    if (!target.host) throw new Error('اكتب عنوان الكمبيوتر الرئيسي أو امسح الـ QR من عنده');
    closeStore();
    // الـ QR فيه كل عناوين الكمبيوتر (Wi-Fi وسلك...): منجرّبهن لنلاقي اللي بيرد
    let client: LanClient | null = null;
    let hello: { name: string; id: string } | null = null;
    let lastErr: unknown = null;
    for (const host of target.host.split(/[,\s]+/).filter(Boolean)) {
      const c = new LanClient(host, target.port, target.pairingCode, nativeLanFetch);
      try {
        hello = await c.hello();
        client = c;
        target.host = host;
        break;
      } catch (e) {
        lastErr = e;
      }
    }
    if (!client || !hello) throw lastErr ?? new Error('تعذر الاتصال بالكمبيوتر الرئيسي');
    const r = await client.login(target.username, String(o?.password ?? ''), s.deviceId, 'جوال');
    const conn = new LanRemote(client, r.user, hello.name, r.state, r.seq);
    lan = conn;
    conn.listen(
      (items) => send('company:events', structuredClone(items)),
      () => send('company:reset'),
      (message) => send('lan:error', message),
    );
    const cur = readSettings();
    cur.lastRemote = { host: target.host, port: target.port, pairingCode: target.pairingCode, username: target.username, name: hello.name, id: hello.id };
    writeSettings(cur);
    return sessionInfo();
  }, { allowLocked: true });
  // وزن سحابي: الشركة على السيرفر (بدون جهاز رئيسي)
  handle('server:connect', async (o: { company: string; username: string; password: string }) => {
    const company = String(o?.company ?? '').trim().toLowerCase();
    if (!/^[a-z0-9_-]{3,64}$/.test(company)) throw new Error('اسم الشركة غير صحيح (حروف إنجليزية وأرقام، 3 أحرف على الأقل)');
    closeStore();
    const conn = await ServerRemote.login(company, String(o?.username ?? '').trim(), String(o?.password ?? ''));
    lan = conn;
    conn.listen(
      (items) => send('company:events', structuredClone(items)),
      () => send('company:reset'),
      (message) => {
        send('lan:error', message);
      },
    );
    const cur = readSettings();
    cur.lastServer = { company, username: String(o.username).trim(), name: conn.companyName };
    writeSettings(cur);
    return sessionInfo();
  }, { allowLocked: true });
  handle('server:last', () => readSettings().lastServer ?? null, { allowLocked: true });

  handle('lan:forget', () => {
    const s = readSettings();
    if (s.lastRemote) s.lastRemote = { host: s.lastRemote.host, port: s.lastRemote.port };
    writeSettings(s);
    return true;
  }, { allowLocked: true });

  // شاشة الزبون ما إلها معنى على الموبايل: التحديثات بتنتجاهل بهدوء
  handle('display:open', notOnMobile('شاشة الزبون'), { allowLocked: true });
  handle('display:close', () => undefined, { allowLocked: true });
  handle('display:status', () => false, { allowLocked: true });
  handle('display:update', () => undefined, { allowLocked: true });
  handle('display:last', () => null, { allowLocked: true });

  handle('device:scan', () => native.scanBarcode(), { allowLocked: true });

  // ── الاتصال عن بعد (خدمة إضافية) ──
  // جهاز رئيسي: نفس قنوات الكمبيوتر
  const cloudCode = (): string | null => readSettings().cloud?.[activeStore().meta.id] ?? null;
  const cloudStatus = () => ({ available: (lastLicense ?? licenseStatus()).cloud, enabled: !!cloudCode(), code: cloudCode(), devices: cloudSessions.devices() });
  const requireCloud = () => {
    if (!(lastLicense ?? licenseStatus()).cloud) throw new Error('خدمة الاتصال عن بعد غير مفعّلة في ترخيصك');
  };
  handle('cloud:status', () => {
    requirePermission('settings.manage');
    return cloudStatus();
  });
  handle('cloud:setup', (enable: boolean, newCode?: boolean) => {
    requirePermission('settings.manage');
    const id = activeStore().meta.id;
    if (enable) requireCloud();
    const s = readSettings();
    const all = { ...s.cloud };
    if (!enable) delete all[id];
    else if (newCode || !all[id]) all[id] = newCloudCode();
    s.cloud = all;
    writeSettings(s);
    cloudSessions.clear();
    return cloudStatus();
  });
  // «ربط الموقع (API)»: على الجهاز الرئيسي بس
  const site = siteLinkHandlers({
    fetch: (url, init) => fetch(url, init),
    panel: (IS_TEST_BUILD && localStorage.getItem('wazn.testPanel')) || PANEL_URL,
    available: () => !!(lastLicense ?? licenseStatus()).api,
    licenseKey: () => license.licenseKey(),
    read: () => readSettings().site?.[activeStore().meta.id] ?? null,
    write: (c) => {
      const s = readSettings();
      const all = { ...s.site };
      const id = activeStore().meta.id;
      if (c) all[id] = c;
      else delete all[id];
      s.site = all;
      writeSettings(s);
    },
  });
  for (const [ch, fn] of Object.entries(site)) {
    handle(ch, (...args: unknown[]) => {
      if (!store || remote) throw new Error('ربط الموقع بيشتغل على الجهاز الرئيسي بس');
      if (!['site:auto', 'site:push', 'site:pull', 'site:ack'].includes(ch)) requirePermission('settings.manage');
      return (fn as (...a: unknown[]) => unknown)(...args);
    });
  }
  handle('cloud:hostConfig', () => {
    if (!store || remote || !(lastLicense ?? licenseStatus()).cloud) return null;
    const code = cloudCode();
    return code ? { code } : null;
  });
  handle('cloud:hostLogin', (username: string, password: string, deviceId: string, deviceName: string) => {
    requireCloud();
    return cloudSessions.login(String(username), String(password), String(deviceId), String(deviceName));
  });
  handle('cloud:hostSnapshot', (token: string) => {
    requireCloud();
    return cloudSessions.snapshot(String(token));
  });
  handle('cloud:hostCall', (token: string, method: string, args: unknown[]) => {
    requireCloud();
    return cloudSessions.call(String(token), method, args);
  });
  handle('cloud:hostLogout', (token: string) => cloudSessions.logout(String(token)));
  handle('cloud:hostBackup', (token: string) => {
    requireCloud();
    const dir = activeStore().dir;
    return cloudSessions.backup(String(token), (f) => (fs.existsSync(path.join(dir, f)) ? new Uint8Array(fs.readFileSync(path.join(dir, f)) as Uint8Array) : null));
  });
  handle('cloud:hostState', () => {
    requireCloud();
    return cloudSessions.fullState();
  });
  handle('cloud:hostSince', (token: string, seq: number, hash: string) => {
    requireCloud();
    return cloudSessions.eventsAfter(String(token), Number(seq), String(hash));
  });
  handle('cloud:hostQueued', (username: string, password: string, method: string, args: unknown[], ids?: string[]) => {
    requireCloud();
    return cloudSessions.runQueued(String(username), String(password), String(method), Array.isArray(args) ? args : [], Array.isArray(ids) ? ids.map(String) : undefined);
  });

  // جوال بعيد: بيشتغل على بيانات الجهاز الرئيسي وبترخيصه (متل الأجهزة الفرعية على الشبكة)
  handle('cloud:last', () => readSettings().lastCloud ?? null, { allowLocked: true });
  handle('cloud:forget', () => {
    const s = readSettings();
    delete s.lastCloud;
    writeSettings(s);
    return true;
  }, { allowLocked: true });
  /** ضاع الجهاز الرئيسي: آخر نسخة من بيانات المحل بالسحابة ← ملف نسخة احتياطية (.wazn) بكلمة سر جديدة للمالك. */
  handle('cloud:recover', async (o: { code?: string; saved?: boolean; username: string; password: string }) => {
    const last = readSettings().lastCloud;
    const code = normalizeCloudCode(String((o?.saved ? last?.code : o?.code) ?? ''));
    if (!code) throw new Error('رمز الاتصال غير صحيح');
    const [{ CloudClient }, { FirestoreTransport }, { cloudRoom }, { recoverFromCloud }] = await loadChunk(() => Promise.all([import('../cloud/client'), import('../cloud/firestore'), import('../cloud/code'), import('../app/cloud-recover')]));
    const client = new CloudClient(new FirestoreTransport(), await cloudRoom(code), { username: String(o.username ?? ''), password: '', deviceId: readSettings().deviceId, deviceName: 'جوال' });
    const { name, bytes } = await recoverFromCloud(client, { username: String(o.username ?? ''), password: String(o.password ?? ''), tmpDir: `${ROOT}/tmp/recover-${Date.now()}` });
    const stamp = new Date().toISOString().slice(0, 10);
    return native.shareFile(`Wazn-${safeFolderName(name)}-مسترجعة-${stamp}.wazn`, bytes, 'application/octet-stream');
  });

  handle('cloud:connect', async (o: { code?: string; username?: string; password: string; saved?: boolean }) => {
    // saved = آخر اتصال محفوظ: بيكفي كلمة السر
    const last = readSettings().lastCloud;
    if (o?.saved && !last) throw new Error('ما في اتصال محفوظ، دخّل الرمز مرة وحدة');
    if (o?.saved) o = { ...o, code: last!.code, username: last!.username };
    const code = normalizeCloudCode(String(o?.code ?? ''));
    if (!code) throw new Error('رمز الاتصال غير صحيح. انسخه أو امسحه من الجهاز الرئيسي (الإعدادات ← الاتصال عن بعد).');
    closeStore();
    const [{ CloudClient }, { FirestoreTransport }, { cloudRoom }] = await loadChunk(() => Promise.all([import('../cloud/client'), import('../cloud/firestore'), import('../cloud/code')]));
    const s = readSettings();
    const room = await cloudRoom(code);
    const client = new CloudClient(new FirestoreTransport(), room, { username: String(o.username ?? ''), password: String(o.password ?? ''), deviceId: s.deviceId, deviceName: 'جوال' });
    // النسخة المحفوظة من آخر مرة: الدخول بيجيب الفرق بس
    const { loadCloudCache, cacheSaver, cacheFileName } = await loadChunk(() => import('../cloud/cache-file'));
    const cacheFile = `${USER_DATA}/${cacheFileName(room)}`;
    client.useCache(await loadCloudCache(fs as never, cacheFile, room));
    const key = `${room.room}|${String(o.username ?? '').trim().toLowerCase()}`;
    const saved = s.cloudOffline?.[key];
    // إذا هالجهاز دخل قبل بهالحساب (فيه بصمة كلمة السر) ما منستنى الرئيسي كتير
    const online = await client.hostOnline(!!saved?.verifier);
    if (online) {
      await client.login();
      client.pending = saved?.pending ?? [];
    } else {
      // الجهاز الرئيسي مطفي: منفتح آخر نسخة محفوظة، والعمليات الجديدة بتستنى ليرجع
      await client.openOffline(saved?.verifier, saved?.pending ?? []);
    }
    remote = client;
    const saver = cacheSaver(fs as never, cacheFile, room, client);
    remoteCache = saver;
    client.onChange = () => saver.schedule();
    void saver.save();
    const persist = () => {
      const cur = readSettings();
      cur.cloudOffline = { ...cur.cloudOffline, [key]: { verifier: cur.cloudOffline?.[key]?.verifier ?? saved?.verifier ?? '', pending: client.pending } };
      writeSettings(cur);
    };
    client.onMode = () => {
      persist();
      send('cloud:mode', { offline: client.offline, syncedAt: client.syncedAt, pending: client.pending.length });
    };
    client.onQueueReport = (r) => {
      const fails = r.failed.map((f) => `• ${f.error}`).join('\n');
      send(r.failed.length ? 'lan:error' : 'cloud:notice', r.failed.length ? `رجع الجهاز الرئيسي: تنفّذت ${r.done} عملية، وما تنفّذت ${r.failed.length}:\n${fails}` : `رجع الجهاز الرئيسي وتنفّذت كل العمليات اللي انعملت وهو مطفي (${r.done}).`);
    };
    client.listen(
      (items) => send('company:events', structuredClone(items)),
      () => send('company:reset'),
      (message) => send('lan:error', message),
    );
    if (online) {
      const v = await client.verifier();
      const cur = readSettings();
      cur.cloudOffline = { ...cur.cloudOffline, [key]: { verifier: v, pending: client.pending } };
      writeSettings(cur);
      client.collectQueued();
    }
    const latest = readSettings();
    latest.lastCloud = { code, username: String(o.username ?? ''), name: client.companyName };
    writeSettings(latest);
    return sessionInfo();
  }, { allowLocked: true });

  // الطباعة عبر أندرويد (طابعة الشبكة أو البلوتوث المعرّفة على الجهاز، أو حفظ PDF)
  handle('print:printers', () => []);
  handle('print:run', (opts: { paper: string }) => native.print(`وزن — ${opts?.paper ?? ''}`));
  handle('export:pdf', (opts: { paper: string; name: string }) => native.print(opts?.name || 'وزن'));

  handle('export:excel', async (name: string, sheets: ExportSheet[], format: 'xlsx' | 'csv' = 'xlsx') => {
    const file = `${safeFolderName(name)}.${format}`;
    const bytes = format === 'csv' ? new TextEncoder().encode(buildCsv(sheets[0]!)) : new Uint8Array(await buildWorkbook(sheets));
    return native.shareFile(file, bytes, format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  });

  handle('import:lastName', () => lastImportName);
  handle('import:excel', async () => {
    const picked = await native.pickFile('.xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    if (!picked) return null;
    lastImportName = picked.name;
    if (/\.(csv|txt)$/i.test(picked.name)) return readCsv(new TextDecoder().decode(picked.bytes));
    return readWorkbook(Buffer.from(picked.bytes));
  });
}

/** اسم آخر ملف Excel انفتح للاستيراد. */
let lastImportName = '';

// ───────── window.mizan ─────────

async function invoke(channel: string, ...args: unknown[]): Promise<unknown> {
  const h = handlers.get(channel);
  if (!h) throw new Error(`قناة غير معروفة: ${channel}`);
  if (training && TRAIN_BLOCKED.test(channel)) throw new Error('هالشي مش متاح بنسخة التدريب');
  if (!h.allowLocked && licenseBlocked() && !remote && !lan) throw new Error(licenseBlocked()!);
  // نسخة منفصلة من البيانات متل الكمبيوتر (IPC بينسخ)، حتى ما تعدّل الواجهة حالة الشركة مباشرة
  const value = await (h.fn as (...a: unknown[]) => unknown)(...structuredClone(args));
  return value === undefined ? undefined : structuredClone(value);
}

const EVENTS = ['update:progress', 'company:events', 'company:reset', 'company:closed', 'license:changed', 'lan:error', 'display:update', 'cloud:mode', 'cloud:notice'];

/**
 * بصمة نسخة الويب (آيفون): ما في معرّف جهاز بالمتصفح، فمنولّد معرّف عشوائي مرة وحدة ومنحفظه بمكانين
 * (localStorage وملفات البرنامج بـ IndexedDB) حتى ما يتغيّر إذا انمسح واحد منهن.
 */
async function webMachineId(): Promise<string> {
  const file = `${USER_DATA}/device-id`;
  let id = '';
  try {
    id = localStorage.getItem('wazn.webDeviceId') ?? '';
  } catch {
    /* ما في localStorage */
  }
  if (!id && fs.existsSync(file)) id = String(fs.readFileSync(file, 'utf8')).trim();
  if (!id) id = crypto.randomUUID();
  try {
    localStorage.setItem('wazn.webDeviceId', id);
  } catch {
    /* بيضل بالملفات */
  }
  if (!fs.existsSync(file) || String(fs.readFileSync(file, 'utf8')).trim() !== id) {
    fs.mkdirSync(USER_DATA, { recursive: true });
    fs.writeFileSync(file, id);
    await flushVfs();
  }
  // المتصفح ممكن يمسح بيانات المواقع لحالو: منطلب تخزين دائم
  void navigator.storage?.persist?.().catch(() => undefined);
  const hex = (createHash('sha256').update(`wazn-web|${id}`).digest('hex') as string).slice(0, 16).toUpperCase();
  return hex.match(/.{4}/g)!.join('-');
}

export async function startHost(): Promise<void> {
  const machineId = IS_WEB_BUILD ? await webMachineId() : await native.machineId();
  const feedUrls = IS_TEST_BUILD ? (localStorage.getItem('wazn.testFeed') ? [localStorage.getItem('wazn.testFeed')!] : []) : LICENSE_FEED_URLS;
  const redeemUrls = IS_TEST_BUILD ? (localStorage.getItem('wazn.testRedeem') ? [localStorage.getItem('wazn.testRedeem')!] : []) : LICENSE_REDEEM_URLS;
  license = new LicenseManager({ dataDir: USER_DATA, publicKey: LICENSE_PUBLIC_KEY, feedUrls, redeemUrls, appVersion: __APP_VERSION__, machineId, platform: 'mobile' });
  licenseStatus();
  registerHandlers();
  (window as unknown as { mizan: unknown }).mizan = {
    invoke,
    on: (channel: string, fn: Listener) => {
      if (!EVENTS.includes(channel)) throw new Error('قناة غير معروفة');
      let set = listeners.get(channel);
      if (!set) listeners.set(channel, (set = new Set()));
      set.add(fn);
      return () => set!.delete(fn);
    },
  };
  void refreshLicense();
  setInterval(() => void refreshLicense(), FEED_CHECK_HOURS * 3600_000);
  native.onResume(() => void refreshLicense());
  // قبل ما يروح التطبيق للخلفية: منتأكد إنو كل شي انحفظ
  native.onPause(() => {
    void mobileAutoBackup(true).then(() => flushVfs()).catch(() => undefined);
    mobileDriveTick();
  });
  setInterval(() => {
    void mobileAutoBackup();
    mobileDriveTick();
  }, 5 * 60_000);
}
