import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, safeStorage, screen, session as electronSession, shell, type IpcMainInvokeEvent, type WebContents } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIVITIES, can, chartFor, escposDrawer, escposReceipt, isLabelReceiptPrinterName, isReceiptPrinterName, tsplReceipt, RECEIPT_DOTS, toBitmap, type LabelBitmap, defaultTaxes, startCurrencies, validBaseCurrency, PERMISSIONS, whatsappGroupLink, whatsappUrl, type Activity, type Permission } from '../core';
import { cleanPoleConfig, polePorts, poleScan, poleShow, readPole, writePole } from './pole-display';
import { cleanScaleConfig, readScale, readScaleConfig, scalePorts, scaleScan, writeScaleConfig } from './scale-reader';
import { printRaw } from './raw-print';
import { cleanWaConfig, publicWaConfig, waCloudSend, type WaCloudConfig } from '../app/wa-cloud';
import { CloudSessions, CLOUD_MIN_DEVICES } from '../app/cloud-sessions';
import { BACKUP_FILES, unpackBackup } from '../app/backup-pack';
import { driveDownload, driveLink, driveList, driveState, driveStatus, driveUnlink, driveUploadNow, periodicDrive } from './gdrive-desktop';
import { autoBackup, chosenBackupRoot, lastAutoBackup, periodicBackup, readBackupConfig, writeBackupConfig, type BackupConfig } from './backup-location';
import { hostCompanyFor } from '../app/host-company';
import { DEFAULT_LAN_PORT, discoverHosts, LanClient, LanHost, newPairingCode } from '../app/lan';
import { OFFLINE } from '../cloud/client';
import { newCloudCode, normalizeCloudCode } from '../cloud/code';
import { FEED_CHECK_HOURS, LICENSE_FEED_URLS, LICENSE_REDEEM_URLS, PANEL_URL } from '../license/config';
import { siteLinkHandlers, type SiteLinkConfig } from '../app/site-link';
import { normalizeShortCode } from '../license/format';
import { LicenseManager, type LicenseStatus } from '../license/manager';
import { IS_TEST_BUILD, LICENSE_PUBLIC_KEY } from '../license/public-key';
import { CompanyStore, peekCompany, type Credentials } from '../storage/company-store';
import { CloudBackend, LocalBackend, RemoteBackend, type Backend } from './backend';
import { buildCsv, buildWorkbook, readWorkbook, type ExportSheet } from './exporter';
import { readCsv } from '../app/csv-read';
import { calibrateTouch, clockInfo, clockSet, displayInfo, hasMouse, installDisks, installRun, isWaznOs, osUpdate, resetTouch, openPrinters, osInfo, power, printerAction, printerAddIp, printerList, printerScan, remoteSupport, rotateDisplay, TIMEZONES, typeKey, wifiConnect, wifiList } from './waznos';
import appIcon from '../../build/icon.png?asset';

const here = path.dirname(fileURLToPath(import.meta.url));
const isDev = !app.isPackaged;

interface Settings {
  deviceId: string;
  recent: { name: string; dir: string }[];
  lan: { hostEnabled: boolean; port: number; pairingCode: string };
  /** آخر جهاز رئيسي بالشبكة: بالمرة الجاية بيكفي كلمة السر. */
  lastRemote?: { host: string; port: number; pairingCode?: string; username?: string; name?: string; id?: string };
  /** آخر اتصال عن بعد (رمز واسم مستخدم)، وبصمة كلمة السر والعمليات المأجّلة لكل غرفة ومستخدم. */
  lastCloud?: { code: string; username: string; name?: string };
  cloudOffline?: Record<string, { verifier: string; pending?: { id: string; method: string; at: number }[] }>;
  /** الاتصال عن بعد: رمز لكل شركة (حسب معرّفها). */
  cloud?: Record<string, string>;
  /** «ربط الموقع (API)»: مفاتيح وإعدادات لكل شركة. */
  site?: Record<string, SiteLinkConfig>;
}

let win: BrowserWindow | null = null;
let backend: Backend | null = null;
let host: LanHost | null = null;
let license: LicenseManager;
let lastLicense: LicenseStatus | null = null;
// الأجهزة البعيدة عبر السحابة: الواجهة بتشغّل الاتصال، وهون التحقق من كلمات السر والتنفيذ
const cloudSessions = new CloudSessions(() => localStore(), () => Math.max(CLOUD_MIN_DEVICES, (lastLicense ?? licenseStatus()).devices - 1));

// ───────────── الإعدادات المحلية ─────────────

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

// إعدادات WhatsApp Cloud API (فيها الرمز): ملف بهالجهاز، مشفّر بـ safeStorage إذا متاح
const waFile = () => path.join(app.getPath('userData'), 'wa-cloud.json');
function readWaConfig(): WaCloudConfig | null {
  try {
    const raw = JSON.parse(fs.readFileSync(waFile(), 'utf8')) as { enc?: boolean; data: string };
    const text = raw.enc ? safeStorage.decryptString(Buffer.from(raw.data, 'base64')) : raw.data;
    return JSON.parse(text) as WaCloudConfig;
  } catch {
    return null;
  }
}
function writeWaConfig(cfg: WaCloudConfig | null): void {
  if (!cfg) return void fs.rmSync(waFile(), { force: true });
  const text = JSON.stringify(cfg);
  const enc = safeStorage.isEncryptionAvailable();
  fs.writeFileSync(waFile(), JSON.stringify({ enc, data: enc ? safeStorage.encryptString(text).toString('base64') : text }));
}

function readSettings(): Settings {
  let s: Partial<Settings> = {};
  try {
    s = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
  } catch {
    // أول تشغيل
  }
  const full: Settings = {
    deviceId: s.deviceId ?? crypto.randomUUID(),
    recent: s.recent ?? [],
    lan: { hostEnabled: false, port: DEFAULT_LAN_PORT, pairingCode: newPairingCode(), ...s.lan },
    ...(s.lastRemote ? { lastRemote: s.lastRemote } : {}),
    ...(s.cloud ? { cloud: s.cloud } : {}),
    ...(s.lastCloud ? { lastCloud: s.lastCloud } : {}),
    ...(s.cloudOffline ? { cloudOffline: s.cloudOffline } : {}),
    ...(s.site ? { site: s.site } : {}),
  };
  if (!s.deviceId || !s.lan) writeSettings(full);
  return full;
}

function writeSettings(s: Settings): void {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  const tmp = `${settingsFile()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
  fs.renameSync(tmp, settingsFile()); // حفظ آمن من انقطاع الكهرباء
}

/** نسخة مستعادة: اسمها بالقائمة وشاشة الدخول فيه «(مستعادة)» حتى ما تتلخبط مع الأصلية (تقرير 2.0.14) */
function shownName(name: string, dir: string): string {
  return path.basename(dir).includes('(مستعادة)') && !name.includes('مستعادة') ? `${name} (مستعادة)` : name;
}

function remember(name: string, dir: string): void {
  name = shownName(name, dir);
  const s = readSettings();
  s.recent = [{ name, dir }, ...s.recent.filter((r) => r.dir !== dir)].slice(0, 10);
  writeSettings(s);
}

function companiesRoot(): string {
  // نسخة 1.2.3 (باسم معيار) كانت تعمل الشركات الجديدة بمجلد Miyar؛ منكمّل فيه إذا هو الموجود بس
  const main = path.join(app.getPath('documents'), 'Mizan');
  const alt = path.join(app.getPath('documents'), 'Miyar');
  return !fs.existsSync(main) && fs.existsSync(alt) ? alt : main;
}

/** نسخة .wazn (من ملف أو من الدرايف) ← مجلد شركة جديد «(مستعادة)». */
function restoreWazn(bytes: Uint8Array): { dir: string; name: string; usernames: string[] } {
  const files = unpackBackup(bytes);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wazn-restore-'));
  try {
    for (const [f, data] of Object.entries(files)) fs.writeFileSync(path.join(tmp, f), data);
    const { meta, usernames } = peekCompany(tmp);
    const dir = uniqueDir(`${meta.name} (مستعادة)`);
    fs.mkdirSync(dir, { recursive: true });
    for (const f of Object.keys(files)) fs.copyFileSync(path.join(tmp, f), path.join(dir, f));
    return { dir, name: shownName(meta.name, dir), usernames };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function safeFolderName(name: string): string {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim() || 'شركة';
}

function uniqueDir(name: string): string {
  let dir = path.join(companiesRoot(), safeFolderName(name));
  for (let i = 2; fs.existsSync(dir); i++) dir = path.join(companiesRoot(), `${safeFolderName(name)} (${i})`);
  return dir;
}

// ───────────── الترخيص ─────────────

function licenseStatus(): LicenseStatus {
  lastLicense = license.status();
  return lastLicense;
}

function licenseBlocked(): string | null {
  const s = lastLicense ?? licenseStatus();
  return s.locked ? (s.message ?? 'البرنامج غير مفعّل') : null;
}

async function refreshLicense(): Promise<void> {
  try {
    await refreshLicenseNow();
  } catch (e) {
    console.error('license refresh failed', e);
  }
}

async function refreshLicenseNow(): Promise<void> {
  await license.refresh();
  const before = lastLicense;
  const now = licenseStatus();
  if (!before || before.locked !== now.locked || before.message !== now.message || before.daysLeft !== now.daysLeft || before.devices !== now.devices || before.cloud !== now.cloud || !!before.api !== !!now.api || !!before.lite !== !!now.lite || before.expiresAt !== now.expiresAt || before.update?.version !== now.update?.version) {
    send('license:changed', now);
  }
  if (!now.locked) syncFeedRates();
  // إيقاف فوري عند قفل الترخيص (إلا الأجهزة الفرعية التي يتحكم بها الجهاز الرئيسي)
  if (now.locked && backend?.kind === 'local') {
    stopHosting();
    await closeBackend();
    send('company:closed', now.message);
  }
}

// ───────────── الجلسة والشركة ─────────────

function send(channel: string, payload?: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function activeBackend(): Backend {
  if (!backend) throw new Error('لا توجد شركة مفتوحة');
  if (backend.kind === 'local' && licenseBlocked()) throw new Error(licenseBlocked()!);
  return backend;
}

/** عمليات الإدارة على الجهاز (الشبكة، النسخ) تحتاج صلاحية المستخدم المسجّل. */
function requirePermission(p: Permission): void {
  const b = activeBackend();
  if (!can(b.user, p)) throw new Error(`لا تملك صلاحية: ${PERMISSIONS[p]}`);
}

function localStore(): CompanyStore {
  const b = activeBackend();
  if (!(b instanceof LocalBackend)) throw new Error('هذه العملية متاحة على الجهاز الرئيسي فقط');
  return b.store;
}

function attach(b: Backend): void {
  backend = b;
  b.listen(
    (items) => send('company:events', items),
    () => send('company:reset'),
    (message) => send('lan:error', message),
  );
  syncFeedRates();
  if (b.kind === 'local') {
    try {
      periodicBackup(localStore()); // بيبلّش عدّاد النسخ الدوري من لحظة فتح الشركة
    } catch {
      /* ما في شركة محلية */
    }
  }
}

/** سعر الصرف من لوحة الإدارة (بالقائمة الموقّعة) بينسجّل لحالو بالشركة المفتوحة على هالجهاز. */
function syncFeedRates(): void {
  if (backend?.kind !== 'local') return;
  try {
    localStore().ledger.applyFeedRates((lastLicense ?? licenseStatus()).rates);
  } catch (e) {
    console.error('feed rates', e);
  }
}

async function closeBackend(): Promise<void> {
  stopHosting(); // لا يبقى الخادم يقدّم بيانات شركة أُغلقت
  cloudSessions.clear();
  const b = backend;
  backend = null;
  if (b) await b.close();
}

async function startHosting(): Promise<void> {
  const store = localStore();
  stopHosting();
  const s = readSettings();
  host = new LanHost(hostCompanyFor(store, { blocked: licenseBlocked, devices: () => (lastLicense ?? licenseStatus()).devices }), s.lan.pairingCode, s.lan.port);
  try {
    await host.start();
  } catch (e) {
    host?.stop();
    host = null;
    throw new Error(`تعذر تشغيل وضع الخادم على المنفذ ${s.lan.port}: ${(e as Error).message}`);
  }
}

function stopHosting(): void {
  host?.stop();
  host = null;
}

function sessionInfo() {
  if (!backend) return null;
  return {
    kind: backend.kind,
    user: backend.user,
    company: backend.companyName,
    ...(backend instanceof LocalBackend
      ? { dir: backend.store.dir, viaRecovery: backend.store.viaRecovery, recoveredTail: backend.store.recoveredTail }
      : backend instanceof CloudBackend
        ? { address: backend.address, cloud: { offline: backend.client.offline, syncedAt: backend.client.syncedAt, pending: backend.client.pending.length } }
        : { address: (backend as RemoteBackend).address }),
  };
}

// ───────────── قنوات الاتصال مع الواجهة ─────────────

/** نقبل الطلبات من نافذة البرنامج فقط. */
function trusted(e: IpcMainInvokeEvent): boolean {
  const url = e.senderFrame?.url ?? '';
  return e.sender === win?.webContents && (url.startsWith('file://') || (isDev && !!process.env['ELECTRON_RENDERER_URL'] && url.startsWith(process.env['ELECTRON_RENDERER_URL'])));
}

/** يحوّل الأخطاء إلى رسالة نصية تصل للواجهة كما هي. */
function handle(channel: string, fn: (...args: never[]) => unknown, opts: { allowLocked?: boolean } = {}): void {
  ipcMain.handle(channel, async (e, ...args) => {
    if (!trusted(e)) return { ok: false, error: 'طلب غير موثوق' };
    try {
      if (!opts.allowLocked && licenseBlocked() && backend?.kind !== 'remote') throw new Error(licenseBlocked()!);
      return { ok: true, value: await (fn as (...a: unknown[]) => unknown)(...args) };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });
}

/** أحجام الورق العادية؛ الحراري بيضل على مقاس CSS (طول حسب الإيصال). */
const PAGE_SIZES: Record<string, 'A4' | 'A5' | 'A6'> = { a4: 'A4', a5: 'A5', a6: 'A6' };

/** مقاس ورق مخصص بالمليمتر (ملصقات: 40×30، 50×25...) ← ميكرون لـ Electron. */
function customSize(opts: { size?: { w: number; h: number } }): { width: number; height: number } | null {
  const s = opts.size;
  if (!s || !(s.w >= 10 && s.w <= 300 && s.h >= 10 && s.h <= 3000)) return null;
  return { width: Math.round(s.w * 1000), height: Math.round(s.h * 1000) };
}

const PX_PER_MM = 96 / 25.4;

const pdfPages = (data: Buffer): number => (data.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;

/**
 * قبل الطباعة:
 * - الحراري (80/58mm): منقيس الإيصال بوضع الطباعة ومنبعت طول الورقة على قده، فما بيتقسم لورقتين
 *   (كانت الطابعة تقص ورقة تانية فيها «شكراً لزيارتكم» بس).
 * - A4/A5: منجرّب الطباعة بملف PDF بالذاكرة؛ إذا طلعت صفحتين منصغّر شوي شوي (لحد 76%) لتجي بصفحة وحدة،
 *   وإذا الفاتورة طويلة فعلاً منتركها متل ما هي.
 * بيرجّع دالة بترجّع الصفحة متل ما كانت.
 */
async function fitForPrint(contents: WebContents, paper: string, fit: boolean): Promise<{ height?: number; scale?: number; restore: () => Promise<void> }> {
  const none = { restore: async () => {} };
  if (paper === '80mm' || paper === '58mm') {
    const dbg = contents.debugger;
    let attached = false;
    try {
      if (!dbg.isAttached()) {
        dbg.attach('1.3');
        attached = true;
      }
      await dbg.sendCommand('Emulation.setEmulatedMedia', { media: 'print' });
      // الطول الحقيقي للإيصال: منستنى الصور (الشعار) تخلص تحميل، ومنقيس الإيصال نفسه (موضوع absolute فما بيكبّر
      // الصندوق اللي حواليه) — كانت الإيصالات اللي فيها شعار تنقص بالقياس وتنطبع على قطعتين
      const px = (await contents.executeJavaScript(`(async () => {
        const all = [...document.querySelectorAll('.print-area')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
        const el = all[all.length - 1];
        if (!el) return 0;
        await Promise.all([...el.querySelectorAll('img')].map((i) => (i.complete ? (i.decode ? i.decode().catch(() => {}) : null) : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 1500); }))));
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        const top = el.getBoundingClientRect().top;
        let bottom = el.getBoundingClientRect().bottom;
        for (const t of el.querySelectorAll('.thermal-doc')) if (t.getClientRects().length) bottom = Math.max(bottom, t.getBoundingClientRect().bottom);
        return Math.ceil(Math.max(bottom - top, el.scrollHeight));
      })()`)) as number;
      await dbg.sendCommand('Emulation.setEmulatedMedia', { media: '' });
      if (!px) return none;
      return { height: Math.min(3000, Math.max(40, Math.ceil(px / PX_PER_MM + 8))), restore: none.restore };
    } catch {
      return none;
    } finally {
      try {
        if (attached) dbg.detach();
      } catch {
        /* ignore */
      }
    }
  }
  const size = PAGE_SIZES[paper];
  if (!fit || !size) return none;
  // التصغير بـ zoom على المحتوى نفسه: خيار scale تبع الطباعة بيزيح الصفحة العربية (من اليمين لليسار) لبرّا الورقة
  // من جهة اليسار (كانت فواتير الـA5 تطلع مقصوصة)
  const setZoom = (z: number | null) =>
    contents.executeJavaScript(`(() => {
      let st = document.getElementById('wazn-print-zoom');
      if (${z === null}) { st && st.remove(); return; }
      if (!st) { st = document.createElement('style'); st.id = 'wazn-print-zoom'; document.head.appendChild(st); }
      st.textContent = '@media print { :root { --fit-zoom: ${z ?? 1}; } .print-area { zoom: var(--fit-zoom); } }';
    })()`);
  const restore = async () => {
    await setZoom(null).catch(() => undefined);
  };
  try {
    const pages = async () => pdfPages(await contents.printToPDF({ printBackground: true, preferCSSPageSize: true, pageSize: size }));
    // صفحتين أو تلاتة (شروط طويلة، QR كتير): منصغّر لحد ما تجي بورقة وحدة، وأكتر من هيك بتنطبع على كذا ورقة عادي
    const n = await pages();
    if (n < 2 || n > 3) return none;
    for (const z of [0.94, 0.88, 0.82, 0.76, 0.7, 0.64, 0.58]) {
      await setZoom(z);
      if ((await pages()) === 1) return { restore };
    }
    await restore();
  } catch {
    await restore();
  }
  return none;
}

/**
 * الإيصال الحراري بنافذة مخفية لحالها فيها الإيصال بس (نفس الستايلات): الطابعة ما بتشوف باقي البرنامج أبداً،
 * فحتى لو تعريف الطابعة تجاهل مقاس الورقة أو الشاشة كانت طويلة ما بيطلع ورق زيادة («نقطة البيع بتطبع 20 صفحة»).
 * بيرجّع null إذا ما في إيصال ينطبع (منرجع للطريقة القديمة).
 */
/** ورقة تجربة للطابعة (نظام وزن ← الطابعات ← «تجربة»): إيصال صغير، أو A4 للطابعات العادية. */
async function printTestReceipt(name: string, width: 80 | 58 | null): Promise<boolean> {
  if (!/^[A-Za-z0-9_.-]{1,60}$/.test(name)) throw new Error('اسم طابعة غير صالح');
  const w = width ?? 0;
  const html = `<!doctype html><html dir="rtl"><head><meta charset="utf-8"><style>
    @page { size: ${w ? `${w}mm 90mm` : 'A4'}; margin: ${w ? '0' : '15mm'}; }
    body { margin: 0; font-family: 'Noto Sans Arabic', 'Noto Sans', sans-serif; text-align: center; color: #000; }
    .box { padding: 4mm ${w ? '5mm' : '0'}; } h1 { font-size: ${w ? 20 : 34}px; margin: 2mm 0; } p { margin: 1.5mm 0; font-size: ${w ? 13 : 18}px; }
    .bar { border-top: 3mm solid #000; margin: 3mm 0; }
  </style></head><body><div class="box"><h1>وزن</h1><p>الطابعة شغّالة</p><p dir="ltr">${name}</p><div class="bar"></div><p>${w ? `ورق ${w} ملم` : 'طابعة عادية'}</p><p dir="ltr">${new Date().toLocaleString('en-GB')}</p></div></body></html>`;
  const pw = new BrowserWindow({ show: false, width: 600, height: 800, webPreferences: { javascript: false, sandbox: true } });
  try {
    await pw.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    return await new Promise<boolean>((resolve, reject) =>
      pw.webContents.print({ silent: true, deviceName: name, printBackground: true, ...(w ? { pageSize: { width: w * 1000, height: 90_000 }, margins: { marginType: 'none' as const } } : {}) }, (ok, why) => (ok ? resolve(true) : reject(new Error(why || 'ما انطبعت')))),
    );
  } finally {
    pw.destroy();
  }
}

async function printThermalIsolated(contents: WebContents, opts: { paper: string; printer?: string; copies?: number; roll?: boolean; direct?: 'auto' | 'on' | 'off' }): Promise<boolean | null> {
  const width = opts.paper === '58mm' ? 58 : 80;
  const dbg = contents.debugger;
  let attached = false;
  type Snap = { html: string; head: string; htmlAttrs: Record<string, string>; bodyClass: string; bodyData: Record<string, string> };
  let snap = null as Snap | null;
  try {
    if (!dbg.isAttached()) {
      dbg.attach('1.3');
      attached = true;
    }
    await dbg.sendCommand('Emulation.setEmulatedMedia', { media: 'print' });
    snap = (await contents.executeJavaScript(`(async () => {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      const all = [...document.querySelectorAll('.print-area')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
      const el = all[all.length - 1];
      if (!el) return null;
      const attrs = (e) => Object.fromEntries([...e.attributes].map((a) => [a.name, a.value]));
      return {
        html: el.outerHTML,
        head: [...document.querySelectorAll('style, link[rel="stylesheet"]')].map((e) => e.outerHTML).join(' '),
        htmlAttrs: attrs(document.documentElement),
        bodyClass: document.body.className,
        bodyData: { ...document.body.dataset },
      };
    })()`)) as Snap | null;
  } catch (e) {
    console.error('[print] snapshot failed:', e);
    snap = null;
  } finally {
    try {
      await dbg.sendCommand('Emulation.setEmulatedMedia', { media: '' });
      if (attached) dbg.detach();
    } catch {
      /* ignore */
    }
  }
  const got = snap as Snap | null;
  if (!got?.html) return null;
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const attrs = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
  const data = Object.fromEntries(Object.entries({ ...got.bodyData, paper: opts.paper }).map(([k, v]) => [`data-${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`, String(v)])) as Record<string, string>;
  const html = `<!doctype html><html${attrs(got.htmlAttrs)}><head><meta charset="utf-8"><base href="${esc(contents.getURL())}">${got.head}
<style>@page { size: ${width}mm auto; margin: 2mm 0; } html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; height: auto !important; overflow: visible !important; }
@media print { .print-area { position: static !important; inset: auto !important; } }</style></head>
<body class="${esc(got.bodyClass)}"${attrs(data)}>${got.html}</body></html>`;
  const file = path.join(os.tmpdir(), `wazn-receipt-${process.pid}.html`);
  fs.writeFileSync(file, html, 'utf8');
  // مباشر للطابعة (ESC/POS): بلا مقاس ورق بالتعريف، والطابعة بتقص بآخر كل إيصال
  const direct = await directReceiptPrinter(contents, opts);
  if (direct) {
    try {
      const bmp = await rasterReceipt(file, width, opts.paper === '58mm' ? '58mm' : '80mm');
      // طابعة باركود (XP-365B) بوضع الملصقات: TSPL بطول الإيصال، وإلا ESC/POS مع قص
      await printRaw(direct, isLabelReceiptPrinterName(direct) ? tsplReceipt(bmp, { copies: opts.copies ?? 1, paperMm: width }) : escposReceipt(bmp, { copies: opts.copies ?? 1 }));
      refocus();
      fs.rm(file, { force: true }, () => {});
      return true;
    } catch (e) {
      console.error('[print] direct receipt failed, using the driver:', e);
    }
  }
  const pw = new BrowserWindow({ show: false, width: Math.round(width * PX_PER_MM) + 16, height: 600, useContentSize: true, webPreferences: { javascript: true, sandbox: true, contextIsolation: true } });
  try {
    await pw.loadFile(file);
    const wc = pw.webContents;
    wc.debugger.attach('1.3');
    await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { media: 'print' });
    const px = (await wc.executeJavaScript(`(async () => {
      await document.fonts.ready.catch(() => {});
      await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 1500); }))));
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      const el = document.querySelector('.print-area');
      let bottom = el ? el.getBoundingClientRect().bottom : 0;
      for (const t of document.querySelectorAll('.thermal-doc, .print-area *')) if (t.getClientRects().length) bottom = Math.max(bottom, t.getBoundingClientRect().bottom);
      return Math.ceil(Math.max(bottom, el ? el.scrollHeight : 0));
    })()`)) as number;
    wc.debugger.detach();
    const h = Math.min(2000, Math.max(40, Math.ceil(px / PX_PER_MM + 6)));
    const pageSize = { width: width * 1000, height: h * 1000 };
    // الاختبارات بتحط __waznPrint (بدل الطابعة بتكتب PDF بنفس الخيارات)
    const doPrint: (o: Electron.WebContentsPrintOptions, cb: (ok: boolean) => void) => void = (globalThis as { __waznPrint?: (w: WebContents, o: Electron.WebContentsPrintOptions, cb: (ok: boolean) => void) => void }).__waznPrint?.bind(null, wc) ?? wc.print.bind(wc);
    return await new Promise<boolean>((resolve) => {
      doPrint(
        // «ورق الطابعة»: بعض التعاريف بترفض الطول المحسوب وبتقطّع الإيصال قطع صغيرة فاضية، فمنخلّي مقاس الرول تبع التعريف
        { printBackground: true, silent: !!opts.printer, ...(opts.printer ? { deviceName: opts.printer } : {}), ...(opts.roll ? {} : { pageSize }), margins: { marginType: 'none' as const }, copies: Math.max(1, Math.min(5, opts.copies ?? 1)) },
        (success) => {
          refocus();
          resolve(success);
        },
      );
    });
  } finally {
    if (!pw.isDestroyed()) pw.destroy();
    fs.rm(file, { force: true }, () => {});
  }
}

/** اسم الطابعة اللي منبعتلها الإيصال مباشرة، أو null = عبر التعريف. */
async function directReceiptPrinter(contents: WebContents, opts: { printer?: string; direct?: 'auto' | 'on' | 'off' }): Promise<string | null> {
  const mode = opts.direct ?? 'auto';
  if (mode === 'off') return null;
  let name = opts.printer ?? '';
  if (!name) {
    try {
      // ما في طابعة مختارة: الافتراضية (لينكس بيقول)، وإلا إذا في طابعة كاشير وحدة بس على الجهاز
      const all = await contents.getPrintersAsync();
      const def = all.find((p) => (p.options as Record<string, string> | undefined)?.['is-default'] === 'true');
      const pos = all.filter((p) => isReceiptPrinterName(p.name) || isLabelReceiptPrinterName(p.name));
      name = def?.name ?? (pos.length === 1 ? pos[0]!.name : '');
    } catch {
      name = '';
    }
  }
  if (!name) return null;
  return mode === 'on' || isReceiptPrinterName(name) || isLabelReceiptPrinterName(name) ? name : null;
}

/** الإيصال صورة أبيض وأسود بعرض رأس الطابعة (576 نقطة لـ80 مم، 384 لـ58 مم). */
async function rasterReceipt(file: string, widthMm: number, paper: '80mm' | '58mm'): Promise<LabelBitmap> {
  const dots = RECEIPT_DOTS[paper];
  const zoom = dots / (widthMm * PX_PER_MM);
  const pw = new BrowserWindow({ show: false, width: dots, height: 800, useContentSize: true, enableLargerThanScreen: true, webPreferences: { offscreen: true, javascript: true, sandbox: true, contextIsolation: true, zoomFactor: zoom } });
  try {
    await pw.loadFile(file);
    const wc = pw.webContents;
    wc.setZoomFactor(zoom);
    wc.debugger.attach('1.3');
    await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { media: 'print' });
    const css = (await wc.executeJavaScript(`(async () => {
      await document.fonts.ready.catch(() => {});
      await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 1500); }))));
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      const el = document.querySelector('.print-area');
      let bottom = el ? el.getBoundingClientRect().bottom : 0;
      for (const t of document.querySelectorAll('.thermal-doc, .print-area *')) if (t.getClientRects().length) bottom = Math.max(bottom, t.getBoundingClientRect().bottom);
      return Math.ceil(Math.max(bottom, el ? el.scrollHeight : 0));
    })()`)) as number;
    const total = Math.min(16000, Math.max(40, Math.ceil(css * zoom) + 8));
    // النافذة offscreen: الصورة الموثوقة هي آخر «paint» (capturePage عليها بيرجع فاضي على بعض أجهزة ويندوز، فكان يطلع إيصال أبيض)
    let painted: Electron.NativeImage | null = null;
    const onPaint = (_e: unknown, _dirty: unknown, image: Electron.NativeImage) => {
      const sz = image.getSize();
      if (sz.width >= dots - 2 && sz.height >= total - 2) painted = image;
    };
    wc.on('paint', onPaint);
    pw.setContentSize(dots, total);
    wc.invalidate();
    for (let i = 0; i < 20 && !painted; i++) {
      await new Promise((r) => setTimeout(r, 100));
      if (i % 5 === 4) wc.invalidate();
    }
    wc.off('paint', onPaint);
    await wc.executeJavaScript('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))))');
    const shots: Electron.NativeImage[] = [];
    if (painted) shots.push(painted);
    shots.push(await wc.capturePage({ x: 0, y: 0, width: dots, height: total }));
    for (let img of shots) {
      if (img.isEmpty()) continue;
      if (img.getSize().width !== dots) img = img.resize({ width: dots, quality: 'best' });
      const { width, height } = img.getSize();
      const bgra = img.toBitmap();
      // BGRA ← RGBA
      for (let i = 0; i < bgra.length; i += 4) {
        const b = bgra[i]!;
        bgra[i] = bgra[i + 2]!;
        bgra[i + 2] = b;
      }
      const bmp = toBitmap(bgra, width, height, 170);
      if (bmp.bits.some((v) => v !== 0)) return bmp;
    }
    // ولا نقطة حبر: ما منبعت ورقة بيضا، منرجع للطباعة عبر التعريف
    throw new Error('receipt raster came out blank');
  } finally {
    if (!pw.isDestroyed()) pw.destroy();
  }
}

async function printOrPdf(contents: WebContents, opts: { paper: string; printer?: string; copies?: number; roll?: boolean; direct?: 'auto' | 'on' | 'off'; pdf?: string; size?: { w: number; h: number }; fit?: boolean }): Promise<string | boolean> {
  if ((opts.paper === '80mm' || opts.paper === '58mm') && !opts.pdf && !opts.size) {
    try {
      const r = await printThermalIsolated(contents, opts);
      if (r !== null) return r;
      console.error('[print] no receipt to isolate, using the page');
    } catch (e) {
      console.error('[print] isolated receipt failed, using the page:', e);
    }
  }
  const fitted = opts.size ? { restore: async () => {} } : await fitForPrint(contents, opts.paper, opts.fit !== false);
  try {
    // الحراري: إذا ما قدرنا نقيس الطول منطبع على ورقة 80mm بطول A4 (مش على صفحة A4 كاملة)
    const thermal = opts.paper === '80mm' || opts.paper === '58mm';
    const h = fitted.height ?? (thermal && !opts.size ? 297 : 0);
    return await printOrPdfRaw(contents, { ...(h ? { ...opts, size: { w: opts.paper === '58mm' ? 58 : 80, h } } : opts), ...(fitted.scale ? { scale: fitted.scale } : {}) });
  } finally {
    await fitted.restore();
  }
}

async function printOrPdfRaw(contents: WebContents, opts: { paper: string; printer?: string; copies?: number; pdf?: string; size?: { w: number; h: number }; scale?: number }): Promise<string | boolean> {
  const custom = customSize(opts);
  if (opts.pdf) {
    const res = await afterDialog(dialog.showSaveDialog(win!, { title: 'حفظ PDF', defaultPath: path.join(app.getPath('documents'), `${safeFolderName(opts.pdf)}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] }));
    if (res.canceled || !res.filePath) return false;
    // printToPDF بياخد المقاس بالإنش (مش ميكرون متل print)
    // مقاس الحراري المحسوب لازم يغلب «@page 80mm auto» (كان يطلع الإيصال بنص صفحة A4 عند بعض الأجهزة)
    const data = await contents.printToPDF({ printBackground: true, preferCSSPageSize: !custom, ...(opts.scale ? { scale: opts.scale } : {}), ...(custom ? { pageSize: { width: custom.width / 25400, height: custom.height / 25400 }, margins: { top: 0, bottom: 0, left: 0, right: 0 } } : PAGE_SIZES[opts.paper] ? { pageSize: PAGE_SIZES[opts.paper] } : {}) });
    fs.writeFileSync(res.filePath, data);
    return res.filePath;
  }
  return new Promise<boolean>((resolve) => {
    contents.print(
      // حجم الورق لازم ينبعت للطابعة صراحة: بدونه الطابعة بتاخد A4 (الافتراضي عندها) وبتعطي «الورق غلط» إذا حاطط A5
      { printBackground: true, silent: !!opts.printer, ...(opts.scale ? { scaleFactor: Math.round(opts.scale * 100) } : {}), ...(opts.printer ? { deviceName: opts.printer } : {}), ...(custom ? { pageSize: custom, margins: { marginType: 'none' as const } } : PAGE_SIZES[opts.paper] ? { pageSize: PAGE_SIZES[opts.paper] } : {}), copies: Math.max(1, Math.min(5, opts.copies ?? 1)) },
      (success) => {
        refocus();
        resolve(success);
      },
    );
  });
}

/** نافذة حفظ/فتح: بعد ما تتسكّر منرجّع التركيز للصفحة. */
async function afterDialog<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } finally {
    refocus();
  }
}

/**
 * ويندوز: بعد نافذة نظام (طباعة، حفظ، تأكيد) النافذة بترجع بس الكتابة ما بتوصل للخانات لحتى يتسكّر البرنامج.
 * منرجّع التركيز لمحتوى الصفحة.
 */
function refocus(): void {
  if (!win || win.isDestroyed()) return;
  if (process.platform === 'win32') {
    win.blur();
    win.focus();
  }
  win.webContents.focus();
}

// ───────────── شاشة الزبون ─────────────
// نافذة عرض بس: ما بتقدر تستدعي أي عملية (trusted بيقبل النافذة الرئيسية بس)، بتستقبل الطلب الحالي وبتعرضه.

let custWin: BrowserWindow | null = null;
let custLast: unknown = null;

function openCustomerDisplay(): { secondScreen: boolean } {
  const primary = screen.getPrimaryDisplay();
  const other = screen.getAllDisplays().find((d) => d.id !== primary.id);
  if (custWin && !custWin.isDestroyed()) {
    custWin.focus();
    return { secondScreen: !!other };
  }
  const b = other?.bounds;
  custWin = new BrowserWindow({
    ...(b ? { x: b.x, y: b.y, width: b.width, height: b.height, fullscreen: true } : { width: 1024, height: 640 }),
    title: 'وزن — شاشة الزبون',
    icon: appIcon,
    autoHideMenuBar: true,
    backgroundColor: '#071c18',
    webPreferences: { preload: path.join(here, '../preload/index.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false, devTools: isDev },
  });
  custWin.removeMenu();
  custWin.webContents.on('will-navigate', (e) => e.preventDefault());
  custWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  custWin.webContents.on('did-finish-load', () => custWin?.webContents.send('display:update', custLast));
  custWin.on('closed', () => (custWin = null));
  if (isDev && process.env['ELECTRON_RENDERER_URL']) void custWin.loadURL(`${process.env['ELECTRON_RENDERER_URL']}#customer`);
  else void custWin.loadFile(path.join(here, '../renderer/index.html'), { hash: 'customer' });
  return { secondScreen: !!other };
}

function registerIpc(): void {
  handle('display:open', () => openCustomerDisplay(), { allowLocked: true });
  // شاشة الزبون نفسها بتطلب آخر شي انبعت أول ما تفتح (ما إلها أي صلاحية غير هيك)
  ipcMain.handle('display:last', (e) => (custWin && e.sender === custWin.webContents ? { ok: true, value: custLast } : { ok: false, error: 'طلب غير موثوق' }));
  handle('display:close', () => {
    if (custWin && !custWin.isDestroyed()) custWin.close();
    custWin = null;
  }, { allowLocked: true });
  handle('pole:get', () => ({ config: readPole(app.getPath('userData')), ports: polePorts() }), { allowLocked: true });
  handle('pole:set', (c: unknown) => {
    const cfg = c === null ? null : cleanPoleConfig(c);
    if (c !== null && !cfg) throw new Error('المنفذ غير صالح');
    writePole(app.getPath('userData'), cfg);
    return cfg;
  });
  handle('pole:test', async (c: unknown) => {
    const cfg = cleanPoleConfig(c);
    if (!cfg) throw new Error('المنفذ غير صالح');
    try {
      await poleShow(cfg, { grand: '1234.50' });
    } catch {
      throw new Error(`ما قدرنا نبعت على ${cfg.port}: جرّب منفذ تاني`);
    }
    return true;
  });
  handle('pole:scan', async () => {
    const found = await poleScan(polePorts());
    if (!found.length) throw new Error('ما قدرنا نفتح ولا منفذ: تأكد إن الشاشة موصولة وإن البرنامج محدّث');
    return found;
  });
  // الميزان الموصول عالكمبيوتر
  handle('scale:get', async () => ({ config: readScaleConfig(app.getPath('userData')), ports: await scalePorts() }), { allowLocked: true });
  handle('scale:set', (c: unknown) => {
    const cfg = c === null ? null : cleanScaleConfig(c);
    if (c !== null && !cfg) throw new Error('المنفذ غير صالح');
    writeScaleConfig(app.getPath('userData'), cfg);
    return cfg;
  });
  handle('scale:read', async (c?: unknown) => {
    const cfg = c ? cleanScaleConfig(c) : readScaleConfig(app.getPath('userData'));
    if (!cfg) throw new Error('الميزان مش مضبوط: الإعدادات ← الإيصال وشاشة الزبون ← الميزان');
    return readScale(cfg);
  });
  handle('scale:scan', async () => scaleScan(await scalePorts()));
  handle('display:status', () => !!custWin && !custWin.isDestroyed(), { allowLocked: true });
  handle('display:update', (payload: unknown) => {
    if (JSON.stringify(payload ?? null).length > 1_500_000) throw new Error('بيانات شاشة الزبون كبيرة');
    custLast = payload;
    if (custWin && !custWin.isDestroyed()) custWin.webContents.send('display:update', payload);
    // الشاشة الرقمية الصغيرة (سيريال): المبلغ بس
    const pole = readPole(app.getPath('userData'));
    if (pole) {
      const p = (payload ?? {}) as { grand?: string; paid?: { received: string; change: string } | null; done?: boolean; lines?: unknown[] };
      void poleShow(pole, { grand: String(p.grand ?? ''), paid: p.paid ?? null, done: !!p.done, empty: !p.done && !(p.lines?.length) }).catch(() => undefined);
    }
  }, { allowLocked: true });
  handle(
    'app:info',
    () => {
      const s = readSettings();
      return {
        version: app.getVersion(),
        license: licenseStatus(),
        recent: s.recent.filter((r) => fs.existsSync(path.join(r.dir, 'company.json'))),
        session: sessionInfo(),
        // رمز الربط ما بيطلع للواجهة: بس إنو محفوظ
        lastRemote: s.lastRemote ? { host: s.lastRemote.host, port: s.lastRemote.port, username: s.lastRemote.username ?? '', name: s.lastRemote.name ?? '', saved: !!(s.lastRemote.pairingCode && s.lastRemote.username) } : null,
        deviceName: os.hostname(),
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

  // تحميل التحديث: الرابط فقط من القائمة الموقّعة، الواجهة ما بتقدر تفتح رابط من عندها
  handle('app:openUpdate', async () => {
    const u = (lastLicense ?? licenseStatus()).update;
    if (!u) throw new Error('لا يوجد تحديث');
    // نظام وزن: بينزّل ملف التحديث وبيركّبو، والبرنامج بيرجع يفتح لحالو (wazn-loop)
    if (isWaznOs()) {
      await osUpdate(u.url, (done, total) => win?.webContents.send('update:progress', { done, total }));
      setTimeout(() => app.exit(0), 1500);
      return 'installing';
    }
    // نسخة 32 بت: نفس الرابط بس لملف 32 بت (Wazn-Setup.exe ← Wazn-Setup-32bit.exe)
    // نسخة ويندوز 7/8 (Electron 22): ملفها لحالو (Wazn-Setup-Win7.exe / Wazn-Setup-Win7-32bit.exe)
    const legacy = Number(process.versions.electron.split('.')[0]) < 23;
    const file = `Wazn-Setup${legacy ? '-Win7' : ''}${process.arch === 'ia32' ? '-32bit' : ''}.exe`;
    const url = u.url.replace(/(Wazn|Mizan|Miyar)-Setup\.exe/i, file);
    await shell.openExternal(url);
    return true;
  }, { allowLocked: true });

  // واتساب: بس روابط wa.me لرقم ورسالة، الواجهة ما بتفتح أي رابط تاني
  // صفحة فيديوهات الشرح بالموقع (رابط ثابت)
  handle('app:openVideos', async () => {
    await shell.openExternal('https://waznsy.com/#videos');
    return true;
  });

  handle('app:whatsapp', async (phone: unknown, text: unknown) => {
    await shell.openExternal(whatsappUrl(String(phone ?? ''), String(text ?? '')));
    return true;
  });

  // مجموعة واتساب: الرابط ما بياخد نص، فمننسخ الرسالة ومنفتح المجموعة والمستخدم بيلصقها
  handle('app:openGroup', async (link: unknown, text: unknown) => {
    const url = whatsappGroupLink(String(link ?? ''));
    if (!url) throw new Error('رابط مجموعة الواتساب غير صالح');
    if (text) clipboard.writeText(String(text).slice(0, 6000));
    await shell.openExternal(url);
    return true;
  });

  // المطالبة التلقائية (WhatsApp Cloud API): الإعدادات والرمز على هالجهاز بس، مشفّرين بـ safeStorage
  handle('wa:get', () => publicWaConfig(readWaConfig()));
  handle('wa:set', (cfg: unknown) => {
    if (cfg === null) return (writeWaConfig(null), null);
    const next = cleanWaConfig((cfg ?? {}) as Partial<WaCloudConfig>, readWaConfig());
    writeWaConfig(next);
    return publicWaConfig(next);
  });
  handle('wa:send', async (to: unknown, params: unknown) => {
    const cfg = readWaConfig();
    if (!cfg) return { ok: false, error: 'المطالبة التلقائية مش مربوطة على هالجهاز' };
    if (!Array.isArray(params) || params.length > 10) throw new Error('بيانات غير صالحة');
    return waCloudSend(fetch as never, cfg, String(to ?? ''), params.map(String));
  });

  // صورة للواتساب: الواتساب ما بيقبل صورة من رابط، فمننسخها للحافظة ومنفتح المحادثة والمستخدم بيلصقها
  handle('app:whatsappImage', async (phone: unknown, png: unknown, _name: unknown, caption: unknown) => {
    if (!(png instanceof Uint8Array) || png.length > 15_000_000 || png[0] !== 0x89 || png[1] !== 0x50) throw new Error('صورة غير صالحة');
    const url = whatsappUrl(String(phone ?? ''), String(caption ?? ''));
    clipboard.writeImage(nativeImage.createFromBuffer(Buffer.from(png)));
    await shell.openExternal(url);
    return 'clipboard';
  });

  // نظام وزن (لينكس الكاشير): النت والكيبورد والطابعات والإطفاء من جوّا البرنامج
  handle('os:info', () => osInfo(), { allowLocked: true });
  handle('os:wifi', () => wifiList(), { allowLocked: true });
  handle('os:wifiConnect', (ssid: unknown, pass: unknown) => wifiConnect(ssid, pass), { allowLocked: true });
  handle('os:key', (key: unknown) => typeKey(win!.webContents, key), { allowLocked: true });
  handle('os:printers', () => openPrinters(), { allowLocked: true });
  handle('os:printerList', () => printerList(), { allowLocked: true });
  handle('os:printerScan', () => printerScan(), { allowLocked: true });
  handle('os:printerAddIp', (ip: unknown, width: unknown) => printerAddIp(ip, width), { allowLocked: true });
  handle('os:printerAction', (what: unknown, name: unknown, value: unknown) => printerAction(what, name, value), { allowLocked: true });
  handle('os:printerTest', (name: unknown, width: unknown) => printTestReceipt(String(name ?? ''), width === 58 ? 58 : width === 80 ? 80 : null), { allowLocked: true });
  handle('os:calibrate', (points: unknown) => calibrateTouch(points), { allowLocked: true });
  handle('os:touchReset', () => resetTouch(), { allowLocked: true });
  handle('os:mouse', () => hasMouse(), { allowLocked: true });
  handle('os:power', (what: unknown) => power(what), { allowLocked: true });
  handle('os:disks', () => installDisks(), { allowLocked: true });
  handle('os:install', (disk: unknown, keep: unknown) => installRun(disk, keep, (pct, text) => win?.webContents.send('os:installProgress', { pct, text })), { allowLocked: true });
  handle('os:clock', () => clockInfo(), { allowLocked: true });
  handle('os:clockSet', (what: unknown, value: unknown) => clockSet(what, value), { allowLocked: true });
  handle('os:timezones', () => TIMEZONES, { allowLocked: true });
  handle('os:display', () => displayInfo(), { allowLocked: true });
  handle('os:rotate', (r: unknown) => rotateDisplay(r), { allowLocked: true });
  handle('os:remote', () => remoteSupport(), { allowLocked: true });

  // شبكة أمان: الواجهة بتطلبها إذا انكبس على الصفحة وهي مش مستلمة الكيبورد
  handle('app:refocus', () => {
    refocus();
    return true;
  }, { allowLocked: true });
  handle('app:activities', () => Object.values(ACTIVITIES).map((a) => ({ id: a.id, name: a.name, description: a.description, icon: a.icon })), { allowLocked: true });

  // ── إنشاء وفتح الشركات (على هذا الجهاز) ──
  handle('company:create', async (o: { name: string; activity: Activity; baseCurrency: string; phone?: string; address?: string; ownerName: string; username: string; password: string }) => {
    if (!o.name?.trim()) throw new Error('اسم الشركة مطلوب');
    if (!(o.activity in ACTIVITIES)) throw new Error('نوع النشاط غير معروف');
    await closeBackend();
    const dir = uniqueDir(o.name);
    const { store, recoveryCode } = CompanyStore.create(dir, {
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
    attach(new LocalBackend(store));
    remember(o.name.trim(), dir);
    return { dir, recoveryCode };
  });

  handle('company:peek', async (dir?: string) => {
    if (!dir) {
      const res = await afterDialog(dialog.showOpenDialog(win!, { title: 'اختر مجلد الشركة', defaultPath: companiesRoot(), properties: ['openDirectory'] }));
      if (res.canceled || !res.filePaths[0]) return null;
      dir = res.filePaths[0];
    }
    const { meta, usernames } = peekCompany(dir);
    return { dir, name: shownName(meta.name, dir), activity: meta.activity, usernames };
  });

  handle('company:login', async (dir: string, creds: Credentials) => {
    await closeBackend();
    const store = CompanyStore.open(dir, creds);
    attach(new LocalBackend(store));
    remember(store.ledger.state.info?.name ?? store.meta.name, dir);
    if (readSettings().lan.hostEnabled) await startHosting().catch((e: Error) => send('lan:error', e.message));
    return sessionInfo();
  });

  /** استعادة نسخة احتياطية: تُنسخ إلى مجلد جديد ثم تُفتح بتسجيل الدخول. */
  handle('company:restore', async () => {
    // ملف .wazn (من الجوال أو من الاتصال عن بعد)، أو company.json جوا مجلد نسخة الكمبيوتر
    const res = await afterDialog(dialog.showOpenDialog(win!, {
      title: 'اختر ملف النسخة (.wazn) أو ملف company.json من مجلد النسخة',
      properties: ['openFile'],
      filters: [{ name: 'نسخة وزن', extensions: ['wazn', 'json'] }],
    }));
    if (res.canceled || !res.filePaths[0]) return null;
    const picked = res.filePaths[0];
    if (picked.toLowerCase().endsWith('.wazn')) return restoreWazn(new Uint8Array(fs.readFileSync(picked)));
    const src = path.dirname(picked);
    const { meta, usernames } = peekCompany(src);
    const dir = uniqueDir(`${meta.name} (مستعادة)`);
    fs.mkdirSync(dir, { recursive: true });
    for (const f of BACKUP_FILES) {
      if (fs.existsSync(path.join(src, f))) fs.copyFileSync(path.join(src, f), path.join(dir, f));
    }
    return { dir, name: shownName(meta.name, dir), usernames };
  });

  handle('company:close', async () => {
    stopHosting();
    await closeBackend();
  }, { allowLocked: true });

  handle('company:state', () => activeBackend().snapshot());
  handle('company:call', (method: string, args: unknown[]) => activeBackend().call(method, args));

  handle('company:backup', async (toExternal: boolean) => {
    requirePermission('backup.manage');
    if (backend instanceof CloudBackend) {
      // كمبيوتر بعيد: نسخة كاملة من الجهاز الرئيسي بملف .wazn
      const stamp = new Date().toISOString().slice(0, 10);
      const res = await afterDialog(dialog.showSaveDialog(win!, { title: 'حفظ نسخة احتياطية من الجهاز الرئيسي', defaultPath: `Wazn-${safeFolderName(backend.companyName)}-${stamp}.wazn`, filters: [{ name: 'نسخة وزن', extensions: ['wazn'] }] }));
      if (res.canceled || !res.filePath) return null;
      fs.writeFileSync(res.filePath, await backend.client.backup());
      return res.filePath;
    }
    const store = localStore();
    if (!toExternal) {
      const r = autoBackup(store);
      if (r.failed) throw new Error(`انعملت النسخة جوّا مجلد الشركة بس: ${r.failed}`);
      return r.path;
    }
    const res = await afterDialog(dialog.showOpenDialog(win!, { title: 'اختر مكان النسخة الاحتياطية (فلاشة مثلاً)', properties: ['openDirectory'] }));
    if (res.canceled || !res.filePaths[0]) return null;
    return store.backup(path.join(res.filePaths[0], `Wazn-${safeFolderName(store.meta.name)}`), Infinity);
  });

  /** تصفير الشركة (للمالك فقط، بكلمة السر): نسخة احتياطية تلقائية، ثم سجل جديد بدون حركات. */
  handle('company:wipe', async (o: { mode: string; password: string }) => {
    const store = localStore();
    const user = activeBackend().user;
    if (user.role !== 'owner') throw new Error('تصفير الشركة للمالك فقط');
    if (o?.mode !== 'transactions' && o?.mode !== 'all') throw new Error('نوع تصفير غير معروف');
    if (!store.verify(user.username, String(o.password ?? ''))) throw new Error('كلمة السر غير صحيحة');
    const wasHosting = !!host;
    stopHosting(); // الأجهزة المتصلة بتعيد الاتصال وبتاخد الحالة الجديدة
    const backupDir = store.reset(o.mode);
    send('company:reset');
    if (wasHosting) await startHosting().catch((e: Error) => send('lan:error', e.message));
    return backupDir;
  });

  handle('backup:config', () => {
    requirePermission('backup.manage');
    const store = localStore();
    return { ...readBackupConfig(store), internalDir: path.join(store.dir, 'backups'), lastAuto: lastAutoBackup(store), gdrive: { ...driveStatus(), last: driveState(store) } };
  });
  handle('backup:setConfig', (cfg: BackupConfig) => {
    requirePermission('backup.manage');
    const store = localStore();
    const next = writeBackupConfig(store, { ...readBackupConfig(store), ...(cfg ?? {}) });
    if (next.drive) periodicDrive(store);
    return { ...next, internalDir: path.join(store.dir, 'backups'), lastAuto: lastAutoBackup(store), gdrive: { ...driveStatus(), last: driveState(store) } };
  });
  // ── Google Drive ──
  handle('gdrive:status', () => driveStatus(), { allowLocked: true });
  handle('gdrive:link', async () => {
    const who = await driveLink();
    if (backend?.kind === 'local') {
      try {
        requirePermission('backup.manage');
        const store = localStore();
        writeBackupConfig(store, { ...readBackupConfig(store), drive: true });
        void driveUploadNow(store).catch(() => undefined);
      } catch {
        /* ما في شركة مفتوحة: ربط من شاشة البداية للاستعادة بس */
      }
    }
    win?.focus();
    return who;
  });
  handle('gdrive:unlink', () => {
    requirePermission('backup.manage');
    driveUnlink();
  });
  handle('gdrive:uploadNow', async () => {
    requirePermission('backup.manage');
    const up = await driveUploadNow(localStore());
    return up.name;
  });
  handle('gdrive:list', async () => {
    const all = await driveList();
    return all.map((f) => ({ id: f.id, name: f.name, size: f.size, createdTime: f.createdTime, companyName: f.companyName ?? '' }));
  });
  handle('gdrive:restore', async (id: string) => restoreWazn(await driveDownload(String(id))));
  handle('backup:chooseDir', async () => {
    requirePermission('backup.manage');
    const store = localStore();
    const cur = readBackupConfig(store);
    const res = await afterDialog(dialog.showOpenDialog(win!, { title: 'اختر مكان النسخ الاحتياطي التلقائي', ...(cur.dir ? { defaultPath: cur.dir } : {}), properties: ['openDirectory', 'createDirectory'] }));
    if (res.canceled || !res.filePaths[0]) return null;
    const dir = res.filePaths[0];
    fs.accessSync(dir, fs.constants.W_OK);
    return { ...writeBackupConfig(store, { ...cur, dir }), internalDir: path.join(store.dir, 'backups') };
  });
  handle('backup:reveal', () => {
    requirePermission('backup.manage');
    const store = localStore();
    const root = chosenBackupRoot(store);
    const dir = root && fs.existsSync(root) ? root : path.join(store.dir, 'backups');
    fs.mkdirSync(dir, { recursive: true });
    return shell.openPath(dir);
  });

  handle('company:reveal', () => {
    requirePermission('backup.manage');
    return shell.openPath(localStore().dir);
  });

  // ── الشبكة المحلية ──
  handle('lan:status', () => {
    requirePermission('settings.manage');
    localStore();
    const s = readSettings();
    return {
      enabled: s.lan.hostEnabled,
      running: !!host,
      port: s.lan.port,
      pairingCode: s.lan.pairingCode,
      addresses: Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n!.address),
      devices: host?.devices ?? [],
    };
  });

  handle('lan:host', async (enable: boolean, newCode?: boolean) => {
    requirePermission('settings.manage');
    localStore(); // وضع الخادم للجهاز الرئيسي بعد فتح الشركة فقط
    const s = readSettings();
    s.lan.hostEnabled = enable;
    if (newCode) s.lan.pairingCode = newPairingCode();
    writeSettings(s);
    stopHosting();
    if (enable) await startHosting();
    return true;
  });

  // الأجهزة الرئيسية (وضع الخادم مفعّل) على نفس الشبكة
  handle('lan:discover', () => discoverHosts(), { allowLocked: true });

  /** saved = آخر جهاز رئيسي محفوظ: بيكفي كلمة السر، وإذا تغيّر عنوانه منلاقيه بالبحث. */
  handle('lan:connect', async (o: { host?: string; port?: number; pairingCode?: string; username?: string; password: string; saved?: boolean }) => {
    const s = readSettings();
    const last = s.lastRemote;
    if (o.saved && !(last?.pairingCode && last.username)) throw new Error('ما في جهاز رئيسي محفوظ، دخّل البيانات مرة وحدة');
    const target = o.saved
      ? { host: last!.host, port: last!.port, pairingCode: last!.pairingCode!, username: last!.username!, id: last!.id }
      : { host: String(o.host ?? '').trim(), port: Number(o.port) || DEFAULT_LAN_PORT, pairingCode: String(o.pairingCode ?? ''), username: String(o.username ?? ''), id: undefined as string | undefined };
    if (!target.host) throw new Error('اختار الجهاز الرئيسي أو اكتب عنوانه');
    await closeBackend();
    let client = new LanClient(target.host, target.port, target.pairingCode);
    let hello: { name: string; id: string };
    try {
      hello = await client.hello();
    } catch (e) {
      // عنوان الجهاز الرئيسي تغيّر (الراوتر بيعطي عناوين جديدة): منلاقيه بالشبكة بمعرّف الشركة
      const found = target.id ? (await discoverHosts()).find((h) => h.id === target.id) : undefined;
      if (!found) throw e;
      target.host = found.host;
      target.port = found.port;
      client = new LanClient(found.host, found.port, target.pairingCode);
      hello = await client.hello();
    }
    const r = await client.login(target.username, String(o.password ?? ''), s.deviceId, os.hostname());
    attach(new RemoteBackend(client, r.user, hello.name, r.state, r.seq));
    const cur = readSettings();
    cur.lastRemote = { host: target.host, port: target.port, pairingCode: target.pairingCode, username: target.username, name: hello.name, id: hello.id };
    writeSettings(cur);
    return sessionInfo();
  }, { allowLocked: true });

  handle('lan:forget', () => {
    const s = readSettings();
    if (s.lastRemote) s.lastRemote = { host: s.lastRemote.host, port: s.lastRemote.port };
    writeSettings(s);
    return true;
  }, { allowLocked: true });

  // ── كمبيوتر بعيد عبر الإنترنت (متل جوال البيت): بيشتغل بترخيص الجهاز الرئيسي ──
  handle('cloud:last', () => {
    const l = readSettings().lastCloud;
    return l ? { code: l.code, username: l.username, name: l.name ?? '' } : null;
  }, { allowLocked: true });

  handle('cloud:forget', () => {
    const s = readSettings();
    delete s.lastCloud;
    writeSettings(s);
    return true;
  }, { allowLocked: true });

  /** ضاع الجهاز الرئيسي: آخر نسخة من بيانات المحل بالسحابة ← ملف نسخة احتياطية (.wazn) بكلمة سر جديدة للمالك. */
  handle('cloud:recover', async (o: { code?: string; saved?: boolean; username: string; password: string }) => {
    const s = readSettings();
    const code = normalizeCloudCode(String((o.saved ? s.lastCloud?.code : o.code) ?? ''));
    if (!code) throw new Error('رمز الاتصال غير صحيح');
    const [{ CloudClient }, { FirestoreTransport }, { cloudRoom }, { recoverFromCloud }] = await Promise.all([import('../cloud/client'), import('../cloud/firestore'), import('../cloud/code'), import('../app/cloud-recover')]);
    const client = new CloudClient(new FirestoreTransport(), await cloudRoom(code), { username: o.username, password: '', deviceId: s.deviceId, deviceName: os.hostname() });
    const { name, bytes } = await recoverFromCloud(client, { username: String(o.username ?? ''), password: String(o.password ?? ''), tmpDir: path.join(app.getPath('temp'), `wazn-recover-${Date.now()}`) });
    const stamp = new Date().toISOString().slice(0, 10);
    const res = await afterDialog(dialog.showSaveDialog(win!, { title: 'حفظ بيانات المحل المسترجعة', defaultPath: path.join(app.getPath('documents'), `Wazn-${safeFolderName(name)}-مسترجعة-${stamp}.wazn`), filters: [{ name: 'نسخة وزن', extensions: ['wazn'] }] }));
    if (res.canceled || !res.filePath) return null;
    fs.writeFileSync(res.filePath, bytes);
    return res.filePath;
  }, { allowLocked: true });

  handle('cloud:connect', async (o: { code?: string; username?: string; password: string; saved?: boolean }) => {
    const s = readSettings();
    if (o.saved && !s.lastCloud) throw new Error('ما في اتصال محفوظ، دخّل الرمز مرة وحدة');
    const code = normalizeCloudCode(String((o.saved ? s.lastCloud!.code : o.code) ?? ''));
    const username = String((o.saved ? s.lastCloud!.username : o.username) ?? '');
    if (!code) throw new Error('رمز الاتصال غير صحيح. انسخه من الجهاز الرئيسي (الإعدادات ← الاتصال عن بعد).');
    await closeBackend();
    const [{ CloudClient }, { FirestoreTransport }, { cloudRoom }] = await Promise.all([import('../cloud/client'), import('../cloud/firestore'), import('../cloud/code')]);
    const room = await cloudRoom(code);
    const client = new CloudClient(new FirestoreTransport(), room, { username, password: String(o.password ?? ''), deviceId: s.deviceId, deviceName: os.hostname() });
    // النسخة المحفوظة من آخر مرة: الدخول بيجيب الفرق بس (أسرع بكتير على نت ضعيف)
    const { loadCloudCache, cacheSaver, cacheFileName } = await import('../cloud/cache-file');
    const cacheFile = path.join(app.getPath('userData'), cacheFileName(room));
    client.useCache(await loadCloudCache(fs, cacheFile, room));
    const key = `${room.room}|${username.trim().toLowerCase()}`;
    const saved = s.cloudOffline?.[key];
    // إذا هالجهاز دخل قبل بهالحساب (فيه بصمة كلمة السر) ما منستنى الرئيسي كتير
    const online = await client.hostOnline(!!saved?.verifier);
    if (online) {
      await client.login();
      client.pending = saved?.pending ?? [];
    } else {
      // الجهاز الرئيسي مطفي: منفتح آخر نسخة، والعمليات الجديدة بتستنى ليرجع
      await client.openOffline(saved?.verifier, saved?.pending ?? []);
    }
    const persist = (verifier?: string) => {
      const cur = readSettings();
      cur.cloudOffline = { ...cur.cloudOffline, [key]: { verifier: verifier ?? cur.cloudOffline?.[key]?.verifier ?? saved?.verifier ?? '', pending: client.pending } };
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
    const saver = cacheSaver(fs, cacheFile, room, client);
    client.onChange = () => saver.schedule();
    const be = new CloudBackend(client);
    const close0 = be.close.bind(be);
    be.close = async () => {
      await saver.stop();
      return close0();
    };
    attach(be);
    void saver.save();
    if (online) {
      persist(await client.verifier());
      client.collectQueued();
    }
    const latest = readSettings();
    latest.lastCloud = { code, username, name: client.companyName };
    writeSettings(latest);
    return sessionInfo();
  }, { allowLocked: true });

  // ── الاتصال عن بعد (خدمة إضافية بتتفعّل من الترخيص) ──
  const cloudCode = (): string | null => readSettings().cloud?.[localStore().meta.id] ?? null;
  const cloudStatus = () => ({
    available: (lastLicense ?? licenseStatus()).cloud,
    enabled: !!cloudCode(),
    code: cloudCode(),
    devices: cloudSessions.devices(),
  });
  const requireCloud = () => {
    if (!(lastLicense ?? licenseStatus()).cloud) throw new Error('خدمة الاتصال عن بعد غير مفعّلة في ترخيصك');
  };

  handle('cloud:status', () => {
    requirePermission('settings.manage');
    return cloudStatus();
  });

  // «ربط الموقع (API)»: على الجهاز الرئيسي بس (المفاتيح بإعدادات الجهاز لكل شركة)
  const site = siteLinkHandlers({
    fetch: (url, init) => fetch(url, init),
    panel: ((isDev || IS_TEST_BUILD) && process.env['WAZN_PANEL_URL']) || PANEL_URL,
    available: () => !!(lastLicense ?? licenseStatus()).api,
    licenseKey: () => license.licenseKey(),
    read: () => readSettings().site?.[localStore().meta.id] ?? null,
    write: (c) => {
      const s = readSettings();
      const all = { ...s.site };
      const id = localStore().meta.id;
      if (c) all[id] = c;
      else delete all[id];
      s.site = all;
      writeSettings(s);
    },
  });
  for (const [ch, fn] of Object.entries(site)) {
    handle(ch, (...args: never[]) => {
      if (!(backend instanceof LocalBackend)) throw new Error('ربط الموقع بيشتغل على الجهاز الرئيسي بس');
      if (!['site:auto', 'site:push', 'site:pull', 'site:ack'].includes(ch)) requirePermission('settings.manage');
      return (fn as (...a: unknown[]) => unknown)(...args);
    });
  }

  handle('cloud:setup', (enable: boolean, newCode?: boolean) => {
    requirePermission('settings.manage');
    const id = localStore().meta.id;
    if (enable) requireCloud();
    const s = readSettings();
    const all = { ...s.cloud };
    if (!enable) delete all[id];
    else if (newCode || !all[id]) all[id] = newCloudCode();
    s.cloud = all;
    writeSettings(s);
    cloudSessions.clear(); // رمز جديد أو إيقاف: كل الأجهزة البعيدة بتنفصل
    return cloudStatus();
  });

  /** للواجهة: هل لازم تشغّل الاتصال عن بعد على هالجهاز؟ */
  handle('cloud:hostConfig', () => {
    if (!(backend instanceof LocalBackend) || !(lastLicense ?? licenseStatus()).cloud) return null;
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
    const dir = localStore().dir;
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

  // ── الطباعة والتصدير ──
  handle('print:raw', (printer: string, data: Uint8Array) => printRaw(String(printer ?? ''), new Uint8Array(data)));
  handle('drawer:open', async (printer?: string) => {
    const name = await directReceiptPrinter(win!.webContents, { ...(printer ? { printer: String(printer) } : {}), direct: 'on' });
    if (!name) throw new Error('ما لقيت طابعة الإيصالات. اختارها من الإعدادات ← الطباعة والفواتير ← طابعة الإيصالات');
    await printRaw(name, escposDrawer());
  });
  handle('print:printers', async () => (await win!.webContents.getPrintersAsync()).map((p) => ({ name: p.name, label: p.displayName || p.name })));
  handle('print:run', (opts: { paper: string; printer?: string; copies?: number; roll?: boolean; direct?: 'auto' | 'on' | 'off'; size?: { w: number; h: number }; fit?: boolean }) => printOrPdf(win!.webContents, opts));
  handle('export:pdf', (opts: { paper: string; name: string; fit?: boolean }) => printOrPdf(win!.webContents, { paper: opts.paper, pdf: opts.name, ...(opts.fit === false ? { fit: false } : {}) }));

  handle('export:excel', async (name: string, sheets: ExportSheet[], format: 'xlsx' | 'csv' = 'xlsx') => {
    const res = await afterDialog(dialog.showSaveDialog(win!, {
      title: 'حفظ الملف',
      defaultPath: path.join(app.getPath('documents'), `${safeFolderName(name)}.${format}`),
      filters: format === 'csv' ? [{ name: 'CSV', extensions: ['csv'] }] : [{ name: 'Excel', extensions: ['xlsx'] }],
    }));
    if (res.canceled || !res.filePath) return null;
    if (format === 'csv') fs.writeFileSync(res.filePath, buildCsv(sheets[0]!), 'utf8');
    else fs.writeFileSync(res.filePath, await buildWorkbook(sheets));
    return res.filePath;
  });

  handle('import:lastName', () => lastImportName);
  handle('import:excel', async () => {
    const res = await afterDialog(dialog.showOpenDialog(win!, { title: 'اختر ملف Excel أو CSV', filters: [{ name: 'Excel / CSV', extensions: ['xlsx', 'csv', 'txt'] }], properties: ['openFile'] }));
    if (res.canceled || !res.filePaths[0]) return null;
    lastImportName = path.basename(res.filePaths[0]);
    // CSV: ملفات التصدير تبع RADIUS وأنظمة تانية
    if (/\.(csv|txt)$/i.test(res.filePaths[0])) return readCsv(fs.readFileSync(res.filePaths[0], 'utf8'));
    return readWorkbook(fs.readFileSync(res.filePaths[0]));
  });
}

/** اسم آخر ملف Excel انفتح للاستيراد (بينحفظ مع الاستيراد حتى ينحذف الملف لحالو إذا كان غلط). */
let lastImportName = '';

// ───────────── النافذة والحماية ─────────────

function createWindow(): void {
  win = new BrowserWindow({
    width: 1366,
    height: 860,
    // شاشات الكاشير (نظام وزن) أحياناً 800×600
    minWidth: isWaznOs() ? 800 : 1024,
    minHeight: isWaznOs() ? 560 : 640,
    title: 'وزن',
    icon: appIcon,
    autoHideMenuBar: true,
    backgroundColor: '#f5f6f8',
    show: false,
    webPreferences: {
      preload: path.join(here, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: isDev,
    },
  });
  win.removeMenu();
  win.once('ready-to-show', () => win?.show());
  // لما النافذة ترجع للواجهة، التركيز لازم يرجع لمحتواها كمان (وإلا الكتابة بالخانات بتوقف على ويندوز)
  win.on('focus', () => {
    if (win && !win.isDestroyed() && !win.webContents.isFocused()) win.webContents.focus();
  });
  // سكّرنا البرنامج: شاشة الزبون بتتسكّر معه
  win.on('closed', () => {
    if (custWin && !custWin.isDestroyed()) custWin.close();
  });

  // منع التنقل لأي صفحة أخرى أو فتح نوافذ جديدة
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());
  if (!isDev) {
    win.webContents.on('before-input-event', (e, input) => {
      if ((input.control || input.meta) && input.shift && ['i', 'j', 'c'].includes(input.key.toLowerCase())) e.preventDefault();
      if (input.key === 'F12') e.preventDefault();
    });
  }

  // لغة ملف التنصيب (عربي/تركي): بتنفع أول مرة بس، بعدها اختيار الإعدادات بيغلب
  const lang = installLang();
  if (isDev && process.env['ELECTRON_RENDERER_URL']) void win.loadURL(process.env['ELECTRON_RENDERER_URL'] + (lang ? `?lang=${lang}` : ''));
  else void win.loadFile(path.join(here, '../renderer/index.html'), lang ? { query: { lang } } : undefined);
}

// مجلد البيانات (الترخيص والإعدادات) ثابت على Mizan مهما تغيّر اسم المنتج، حتى ما يضيع شي عند الزباين
app.setPath('userData', path.join(app.getPath('appData'), 'Mizan'));

// صيغة التاريخ في حقول الإدخال: يوم/شهر/سنة كما هو معتاد في سوريا
app.commandLine.appendSwitch('lang', 'en-GB');

// نسخة واحدة فقط من البرنامج على الجهاز
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(async () => {
    // رفض كل طلبات الأذونات (كاميرا، ميكروفون، موقع...)
    electronSession.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    // رابط بديل للتجربة فقط في نسخة التطوير
    const testFeed = (isDev || IS_TEST_BUILD) && process.env['MIZAN_FEED_URL'] ? [process.env['MIZAN_FEED_URL']] : null;
    const feedUrls = testFeed ?? (IS_TEST_BUILD ? [] : LICENSE_FEED_URLS);
    const testRedeem = (isDev || IS_TEST_BUILD) && process.env['MIZAN_REDEEM_URL'] ? [process.env['MIZAN_REDEEM_URL']] : null;
    const redeemUrls = testRedeem ?? (IS_TEST_BUILD ? [] : LICENSE_REDEEM_URLS);
    license = new LicenseManager({ dataDir: app.getPath('userData'), publicKey: LICENSE_PUBLIC_KEY, feedUrls, redeemUrls, appVersion: app.getVersion() });
    licenseStatus();
    registerIpc();
    createWindow();
    void refreshLicense();
    setInterval(() => void refreshLicense(), FEED_CHECK_HOURS * 3600_000);
    // نسخة احتياطية دورية وقت البرنامج مفتوح (حسب الفترة المختارة، وبس إذا في حركات جديدة)
    setInterval(() => {
      if (backend?.kind !== 'local') return;
      try {
        periodicBackup(localStore());
        periodicDrive(localStore());
      } catch (e) {
        console.error('periodic backup', e);
      }
    }, 5 * 60_000);
  });
  app.on('before-quit', () => {
    stopHosting();
    void closeBackend();
  });
  app.on('window-all-closed', () => app.quit());
}

/** اللغة اللي اختارها الزبون بملف التنصيب (wazn-lang.txt جنب البرنامج)، أو WAZN_LANG للتجربة. */
function installLang(): 'ar' | 'tr' | null {
  const env = process.env['WAZN_LANG'];
  if (env === 'tr' || env === 'ar') return env;
  try {
    const v = fs.readFileSync(path.join(path.dirname(app.getPath('exe')), 'wazn-lang.txt'), 'utf8').trim();
    return v === 'tr' || v === 'ar' ? v : null;
  } catch {
    return null;
  }
}
