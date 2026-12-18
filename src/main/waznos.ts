// نظام وزن (Wazn OS): لينكس على شاشات الكاشير، ما فيه غير وزن.
// النت والكيبورد والطابعات والإطفاء بتنعمل من جوّا البرنامج، فهون الأوامر (بأسماء ثابتة، بدون shell).
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';

const VERSION_FILE = '/etc/wazn-os-version';

export const isWaznOs = (): boolean => process.platform === 'linux' && fs.existsSync(VERSION_FILE);

export interface WaznOsInfo {
  on: boolean;
  version?: string;
  online?: boolean;
  /** الشبكة الموصول عليها (واي فاي أو كابل). */
  network?: string;
  /** شغّال من الفلاشة (مش منصّب عالجهاز). */
  live?: boolean;
  /** عنوان الجهاز بالشبكة المحلية (للأجهزة التانية اللي بتتصل عليه). */
  ip?: string;
  disk?: { free: number; total: number };
  ram?: number;
  /** الدعم عن بعد (RustDesk) موجود بهالنسخة. */
  remote?: boolean;
}

export interface WifiNetwork {
  ssid: string;
  signal: number;
  secure: boolean;
  active: boolean;
}

function run(cmd: string, args: string[], timeout = 30_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout, env: { ...process.env, LC_ALL: 'C' } }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(stderr || err.message).trim().split('\n').pop() || 'فشل الأمر'));
      else resolve(String(stdout));
    });
  });
}

/** nmcli -t: الحقول مفصولة بـ «:» و«\:» جوّا القيمة. */
export function splitTerse(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '\\' && i + 1 < line.length) cur += line[++i];
    else if (c === ':') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

export function parseWifiList(text: string): WifiNetwork[] {
  const best = new Map<string, WifiNetwork>();
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const [inUse, ssid, signal, security] = splitTerse(line);
    if (!ssid) continue;
    const n: WifiNetwork = { ssid, signal: Number(signal) || 0, secure: !!security && security !== '--', active: inUse === '*' };
    const old = best.get(ssid);
    if (!old || n.active || (!old.active && n.signal > old.signal)) best.set(ssid, n);
  }
  return [...best.values()].sort((a, b) => Number(b.active) - Number(a.active) || b.signal - a.signal);
}

export async function osInfo(): Promise<WaznOsInfo> {
  if (!isWaznOs()) return { on: false };
  const version = fs.readFileSync(VERSION_FILE, 'utf8').trim();
  let online = false;
  let network: string | undefined;
  try {
    online = (await run('nmcli', ['-t', '-f', 'STATE', 'general'], 5000)).trim().startsWith('connected');
    for (const line of (await run('nmcli', ['-t', '-f', 'NAME,TYPE', 'connection', 'show', '--active'], 5000)).split('\n')) {
      const [name, type] = splitTerse(line);
      if (name && type !== 'loopback') {
        network = type?.includes('ethernet') ? 'كابل' : name;
        break;
      }
    }
  } catch {
    /* ما في NetworkManager */
  }
  return { on: true, version, online, network, live: isLive(), ip: localIp(), disk: diskSpace(), ram: os.totalmem(), remote: fs.existsSync(RUSTDESK) };
}

/** شغّال من الفلاشة؟ (بعد التنصيب عالقرص في /etc/wazn-installed) */
export function isLive(): boolean {
  if (fs.existsSync('/etc/wazn-installed')) return false;
  try {
    return /\bboot=casper\b/.test(fs.readFileSync('/proc/cmdline', 'utf8'));
  } catch {
    return false;
  }
}

export function localIp(nets: ReturnType<typeof os.networkInterfaces> = os.networkInterfaces()): string | undefined {
  for (const [name, list] of Object.entries(nets)) {
    if (/^(lo|docker|veth|br-|virbr)/.test(name)) continue;
    const v4 = list?.find((a) => a.family === 'IPv4' && !a.internal);
    if (v4) return v4.address;
  }
  return undefined;
}

function diskSpace(): { free: number; total: number } | undefined {
  try {
    const st = fs.statfsSync(fs.existsSync('/home/wazn') ? '/home/wazn' : '/');
    return { free: st.bavail * st.bsize, total: st.blocks * st.bsize };
  } catch {
    return undefined;
  }
}

function need(): void {
  if (!isWaznOs()) throw new Error('هالشي بس على نظام وزن');
}

export async function wifiList(): Promise<WifiNetwork[]> {
  need();
  return parseWifiList(await run('nmcli', ['-t', '-f', 'IN-USE,SSID,SIGNAL,SECURITY', 'device', 'wifi', 'list', '--rescan', 'yes'], 20_000));
}

export async function wifiConnect(ssid: unknown, password: unknown): Promise<boolean> {
  need();
  const name = String(ssid ?? '');
  const pass = String(password ?? '');
  if (!name || name.length > 64 || pass.length > 128) throw new Error('اسم الشبكة أو كلمة السر غلط');
  const args = ['device', 'wifi', 'connect', name];
  if (pass) args.push('password', pass);
  try {
    await run('nmcli', args, 45_000);
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    throw new Error(/secrets|password|802-1x|psk/i.test(m) ? 'كلمة السر غلط' : 'ما قدرنا نوصل على الشبكة');
  }
  return true;
}

/** كيبورد اللمس جوّا وزن: الكبسة بتوصل للخانة اللي عليها المؤشر متل كيبورد حقيقي. */
export function typeKey(wc: { sendInputEvent: (e: Electron.KeyboardInputEvent) => void }, key: unknown): boolean {
  need();
  const k = String(key ?? '');
  const named: Record<string, string> = { Backspace: 'Backspace', Enter: 'Enter', Tab: 'Tab', Left: 'Left', Right: 'Right' };
  if (named[k]) {
    wc.sendInputEvent({ type: 'keyDown', keyCode: named[k] });
    if (k === 'Enter') wc.sendInputEvent({ type: 'char', keyCode: '\r' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: named[k] });
    return true;
  }
  if (!k || k.length > 4) throw new Error('كبسة غير معروفة');
  for (const ch of k) wc.sendInputEvent({ type: 'char', keyCode: ch });
  return true;
}

let printers: ReturnType<typeof spawn> | null = null;

export function openPrinters(): boolean {
  need();
  // كبستين ورا بعض كانوا يفتحوا نافذتين
  if (printers && printers.exitCode === null && !printers.killed) return true;
  printers = spawn('system-config-printer', [], { stdio: 'ignore', detached: true });
  printers.on('exit', () => (printers = null));
  printers.unref();
  return true;
}

// ───── الطابعات (wazn-printers بـ waznos/files، root عبر sudoers) ─────
export interface OsPrinter {
  name: string;
  uri: string;
  /** طابعة إيصالات حرارية بتعريف وزن (rastertowazn) */
  receipt: boolean;
  isDefault: boolean;
  /** عرض ورق الإيصالات */
  width: 80 | 58 | null;
  /** usb / شبكة / غيرها */
  via: 'usb' | 'network' | 'other';
}

/** «wazn-printers list»: سطر لكل طابعة: الاسم|الجهاز|إيصالات؟|افتراضية؟|العرض */
export function parsePrinters(text: string): OsPrinter[] {
  const out: OsPrinter[] = [];
  for (const line of text.split('\n')) {
    const [name, uri, receipt, def, width] = line.trim().split('|');
    if (!name || uri === undefined) continue;
    out.push({
      name,
      uri,
      receipt: receipt === '1',
      isDefault: def === '1',
      width: receipt === '1' ? (width === '58' ? 58 : 80) : null,
      via: /^usb:/.test(uri) ? 'usb' : /^(socket|ipp|ipps|lpd|http|https|dnssd):/.test(uri) ? 'network' : 'other',
    });
  }
  return out;
}

const PRINTER_NAME = /^[A-Za-z0-9_.-]{1,60}$/;
const printersCmd = (args: string[], timeout = 60_000) => run('sudo', ['-n', '/usr/local/bin/wazn-printers', ...args], timeout);

export async function printerList(): Promise<OsPrinter[]> {
  need();
  return parsePrinters(await printersCmd(['list'], 20_000));
}

/** بحث عن طابعات USB جديدة وتعريفها (الإيصالات بتعريف وزن). */
export async function printerScan(): Promise<OsPrinter[]> {
  need();
  await printersCmd(['scan']);
  return printerList();
}

/** طابعة إيصالات عالشبكة (IP، منفذ 9100). */
export async function printerAddIp(address: unknown, width: unknown): Promise<OsPrinter[]> {
  need();
  const ip = String(address ?? '').trim();
  if (!/^[A-Za-z0-9.-]{3,63}(:\d{2,5})?$/.test(ip)) throw new Error('اكتب عنوان الطابعة متل 192.168.1.100');
  await printersCmd(['add-ip', ip, width === 58 || width === '58' ? '58' : '80']);
  return printerList();
}

export async function printerAction(what: unknown, name: unknown, value?: unknown): Promise<OsPrinter[]> {
  need();
  const n = String(name ?? '');
  if (!PRINTER_NAME.test(n)) throw new Error('اسم طابعة غير صالح');
  if (what === 'default') await printersCmd(['default', n]);
  else if (what === 'remove') await printersCmd(['remove', n]);
  else if (what === 'width') await printersCmd(['width', n, value === 58 || value === '58' ? '58' : '80']);
  else throw new Error('أمر غير معروف');
  return printerList();
}

// ───── اللمس والماوس (xinput) ─────
export interface XPointer {
  id: number;
  name: string;
}

/** «xinput list --short»: الأجهزة اللي بتحرّك السهم (slave pointer). */
export function parseXPointers(text: string): XPointer[] {
  const out: XPointer[] = [];
  for (const line of text.split('\n')) {
    const m = /↳\s+(.+?)\s+id=(\d+)\s+\[slave\s+pointer/.exec(line);
    if (m && !/XTEST/i.test(m[1]!)) out.push({ id: Number(m[2]), name: m[1]!.trim() });
  }
  return out;
}

/** أجهزة بتنعدّ «pointer» وهي مش ماوس (كبسات الصوت بالكيبورد، زر الطاقة...). */
const NOT_MOUSE = /keyboard|consumer control|system control|button|video bus|hotkey|wmi|accel/i;

/** المصفوفة 3×3 (صف ورا صف) من «xinput list-props». */
export function parseMatrix(props: string): number[] | null {
  const m = /Coordinate Transformation Matrix \(\d+\):\s*([-\d.,\se]+)/.exec(props);
  const v = m?.[1]?.split(',').map((x) => Number(x.trim()));
  return v && v.length === 9 && v.every(Number.isFinite) ? v : null;
}

export interface CalPoint {
  /** وين إجت اللمسة (0..1 من عرض/طول الشاشة) */
  ox: number;
  oy: number;
  /** وين كان لازم تجي */
  ex: number;
  ey: number;
}

function solve3(m: number[][], r: number[]): number[] | null {
  const det = (a: number[][]) => a[0]![0]! * (a[1]![1]! * a[2]![2]! - a[1]![2]! * a[2]![1]!) - a[0]![1]! * (a[1]![0]! * a[2]![2]! - a[1]![2]! * a[2]![0]!) + a[0]![2]! * (a[1]![0]! * a[2]![1]! - a[1]![1]! * a[2]![0]!);
  const d = det(m);
  if (Math.abs(d) < 1e-9) return null;
  return [0, 1, 2].map((c) => det(m.map((row, i) => row.map((v, j) => (j === c ? r[i]! : v)))) / d);
}

/** التصحيح (affine) اللي بيوصّل اللمسات لمكانها، بالمربعات الصغرى. بيقبل الشاشة المقلوبة والمبدّلة. */
export function correction(points: CalPoint[]): number[] | null {
  if (points.length < 3) return null;
  const n: number[][] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const rx = [0, 0, 0];
  const ry = [0, 0, 0];
  for (const p of points) {
    const v = [p.ox, p.oy, 1];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) n[i]![j]! += v[i]! * v[j]!;
      rx[i]! += v[i]! * p.ex;
      ry[i]! += v[i]! * p.ey;
    }
  }
  const a = solve3(n, rx);
  const b = solve3(n, ry);
  return a && b ? [...a, ...b, 0, 0, 1] : null;
}

export function mul3(a: number[], b: number[]): number[] {
  const r: number[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!);
  return r;
}

async function pointers(): Promise<(XPointer & { abs: boolean })[]> {
  const list = parseXPointers(await run('xinput', ['list', '--short'], 5000));
  return Promise.all(list.map(async (p) => ({ ...p, abs: /mode=absolute/i.test(await run('xinput', ['query-state', String(p.id)], 5000).catch(() => '')) })));
}

/** في ماوس موصول؟ (السهم بيطلع بس وقتها) */
export async function hasMouse(): Promise<boolean> {
  need();
  try {
    return (await pointers()).some((p) => !p.abs && !NOT_MOUSE.test(p.name));
  } catch {
    return true;
  }
}

const CTM = 'Coordinate Transformation Matrix';
const TOUCH_FILE = () => `${process.env.HOME || '/home/wazn'}/.wazn-touch.sh`;

/** معايرة اللمس من جوّا وزن: 4 لمسات ← تصحيح ← مصفوفة كل شاشة لمس، ومحفوظة لكل إقلاع (autostart). */
export async function calibrateTouch(points: unknown): Promise<number> {
  need();
  const pts = Array.isArray(points) ? (points as CalPoint[]).filter((p) => [p?.ox, p?.oy, p?.ex, p?.ey].every((v) => typeof v === 'number' && Number.isFinite(v) && v > -2 && v < 3)) : [];
  const fix = pts.length >= 4 ? correction(pts) : null;
  if (!fix) throw new Error('اللمسات مش واضحة، جرّب كمان مرة');
  const touch = (await pointers()).filter((p) => p.abs);
  if (!touch.length) throw new Error('ما لقينا شاشة لمس');
  const lines: string[] = ['#!/bin/sh'];
  for (const t of touch) {
    const cur = parseMatrix(await run('xinput', ['list-props', String(t.id)], 5000)) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const next = mul3(fix, cur).map((v) => String(Math.round(v * 1e6) / 1e6));
    await run('xinput', ['set-prop', String(t.id), CTM, ...next], 5000);
    lines.push(`xinput set-prop "${t.name.replace(/["$`\\]/g, '')}" "${CTM}" ${next.join(' ')} 2>/dev/null`);
  }
  fs.writeFileSync(TOUCH_FILE(), lines.join('\n') + '\n');
  return touch.length;
}

/** رجّع اللمس متل ما كان (قبل المعايرة). */
export async function resetTouch(): Promise<boolean> {
  need();
  for (const t of (await pointers()).filter((p) => p.abs)) await run('xinput', ['set-prop', String(t.id), CTM, '1', '0', '0', '0', '1', '0', '0', '0', '1'], 5000);
  fs.rmSync(TOUCH_FILE(), { force: true });
  return true;
}

/** رابط ملف تحديث النظام: نفس مكان ملف التنصيب اللي بالقائمة الموقّعة (waznsy.com/dl أو GitHub). */
export function osUpdateUrl(setupUrl: string): string {
  return setupUrl.replace(/[^/]+$/, 'WaznOS-update.tar.gz');
}

/** تحديث نظام وزن من جوّا البرنامج: ملف صغير (البرنامج + ملفات النظام) بدل ISO جديد. */
export async function osUpdate(setupUrl: string, progress: (done: number, total: number) => void): Promise<void> {
  need();
  const urls = [osUpdateUrl(setupUrl), 'https://github.com/Akyedgam3/mizan-updates/releases/latest/download/WaznOS-update.tar.gz'];
  const file = `/tmp/wazn-update-${Date.now()}.tar.gz`;
  let ok = false;
  for (const url of [...new Set(urls)]) {
    if (!/^https:\/\//.test(url)) continue;
    try {
      const res = await fetch(url);
      if (!res.ok || !res.body) continue;
      const total = Number(res.headers.get('content-length')) || 0;
      const out = fs.createWriteStream(file);
      let done = 0;
      const reader = res.body.getReader();
      for (;;) {
        const { done: end, value } = await reader.read();
        if (end) break;
        done += value.length;
        if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()));
        progress(done, total);
      }
      await new Promise<void>((r, j) => out.end((e?: Error | null) => (e ? j(e) : r())));
      if (done > 1_000_000) {
        ok = true;
        break;
      }
    } catch {
      /* الرابط التاني */
    }
  }
  if (!ok) throw new Error('ما قدرنا ننزّل التحديث، تأكد من النت');
  try {
    await run('sudo', ['-n', '/usr/local/bin/wazn-os-update', file], 180_000);
  } catch (e) {
    fs.rmSync(file, { force: true });
    throw new Error('ما قدرنا نركّب التحديث: ' + (e instanceof Error ? e.message : ''));
  }
}

export async function power(what: unknown): Promise<boolean> {
  need();
  if (what !== 'off' && what !== 'reboot') throw new Error('أمر غير معروف');
  await run('systemctl', [what === 'off' ? 'poweroff' : 'reboot'], 10_000);
  return true;
}

// ───────────── التنصيب على قرص الجهاز ─────────────

export interface OsDisk {
  path: string;
  size: number;
  model: string;
  /** usb / sata / nvme / mmc */
  tran: string;
  removable: boolean;
}

export function parseDisks(text: string): OsDisk[] {
  return text
    .split('\n')
    .map((l) => l.trim().split('|'))
    .filter((f) => f.length >= 5 && /^\/dev\/[a-z0-9]+$/.test(f[0] ?? ''))
    .map(([path = '', size = '', model = '', tran = '', rm = '']) => ({ path, size: Number(size) || 0, model: model.trim(), tran: tran.trim(), removable: rm.trim() === '1' }));
}

const installCmd = (args: string[], timeout = 60_000) => run('sudo', ['-n', '/usr/local/bin/wazn-install', ...args], timeout);

export async function installDisks(): Promise<OsDisk[]> {
  need();
  return parseDisks(await installCmd(['disks'], 20_000));
}

/** بيمسح القرص وبينصّب نظام وزن عليه (مع نقل بيانات وزن إذا keep). التقدّم «P نسبة نص»، والغلط «E نص». */
export async function installRun(disk: unknown, keep: unknown, progress: (pct: number, text: string) => void): Promise<boolean> {
  need();
  const path = String(disk ?? '');
  if (!(await installDisks()).some((d) => d.path === path)) throw new Error('اختار قرص من القائمة');
  await new Promise<void>((resolve, reject) => {
    const p = spawn('sudo', ['-n', '/usr/local/bin/wazn-install', 'run', path, keep === false ? 'fresh' : 'keep'], { env: { ...process.env, LC_ALL: 'C' } });
    let err = '';
    let buf = '';
    let ok = false;
    p.stdout.on('data', (d: Buffer) => {
      buf += d.toString();
      let i: number;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        const m = /^P (\d+) (.*)$/.exec(line);
        if (m) progress(Math.min(100, Number(m[1])), m[2] ?? '');
        else if (line.startsWith('E ')) err = line.slice(2);
        else if (line === 'OK') ok = true;
      }
    });
    p.stderr.on('data', (d: Buffer) => (err ||= d.toString().trim().split('\n').pop() || ''));
    p.on('error', (e) => reject(e));
    p.on('close', (code) => (code === 0 && ok ? resolve() : reject(new Error(err || 'ما كمل التنصيب'))));
  });
  return true;
}

// ───────────── الوقت والشاشة ─────────────

/** المناطق الزمنية اللي بتطلع بالقائمة (والباقي بيقبلهن wazn-sys كمان). */
export const TIMEZONES: [string, string][] = [
  ['Asia/Damascus', 'دمشق'],
  ['Europe/Istanbul', 'إسطنبول'],
  ['Asia/Beirut', 'بيروت'],
  ['Asia/Amman', 'عمّان'],
  ['Asia/Baghdad', 'بغداد'],
  ['Asia/Riyadh', 'الرياض'],
  ['Asia/Dubai', 'دبي'],
  ['Asia/Kuwait', 'الكويت'],
  ['Asia/Qatar', 'الدوحة'],
  ['Africa/Cairo', 'القاهرة'],
  ['Africa/Tripoli', 'طرابلس الغرب'],
  ['Africa/Algiers', 'الجزائر'],
  ['Africa/Casablanca', 'الدار البيضاء'],
  ['Europe/Berlin', 'ألمانيا'],
];

export interface OsClock {
  timezone: string;
  ntp: boolean;
  synced: boolean;
  /** ntp: الوقت التلقائي متوفر بهالنسخة */
  ntpAvailable: boolean;
  brightness: number | null;
}

export function parseTimedate(text: string): Pick<OsClock, 'timezone' | 'ntp' | 'synced' | 'ntpAvailable'> {
  const kv = Object.fromEntries(text.split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
  return { timezone: kv.Timezone || 'Asia/Damascus', ntp: kv.NTP === 'yes', synced: kv.NTPSynchronized === 'yes', ntpAvailable: kv.CanNTP !== 'no' };
}

const sysCmd = (args: string[], timeout = 20_000) => run('sudo', ['-n', '/usr/local/bin/wazn-sys', ...args], timeout);

export async function clockInfo(): Promise<OsClock> {
  need();
  let td: Pick<OsClock, 'timezone' | 'ntp' | 'synced' | 'ntpAvailable'> = { timezone: 'Asia/Damascus', ntp: false, synced: false, ntpAvailable: false };
  try {
    td = parseTimedate(await run('timedatectl', ['show'], 5000));
  } catch {
    /* بلا systemd-timedated */
  }
  let brightness: number | null = null;
  try {
    const b = (await sysCmd(['brightness'], 5000)).trim();
    brightness = /^\d+$/.test(b) ? Number(b) : null;
  } catch {
    /* ما في إضاءة (شاشة مكتب) */
  }
  return { ...td, brightness };
}

export async function clockSet(what: unknown, value: unknown): Promise<OsClock> {
  need();
  const v = String(value ?? '');
  if (what === 'tz') {
    if (!/^[A-Za-z_]+(\/[A-Za-z_+-]+){1,2}$/.test(v)) throw new Error('منطقة غير معروفة');
    await sysCmd(['tz', v]);
  } else if (what === 'ntp') await sysCmd(['ntp', value ? 'on' : 'off']);
  else if (what === 'time') {
    if (!/^20\d\d-[01]\d-[0-3]\d [0-2]\d:[0-5]\d$/.test(v)) throw new Error('اكتب التاريخ والوقت صح');
    await sysCmd(['time', v]);
  } else if (what === 'brightness') {
    const n = Math.round(Number(value));
    if (!(n >= 1 && n <= 100)) throw new Error('نسبة غلط');
    await sysCmd(['brightness', String(n)]);
  } else throw new Error('أمر غير معروف');
  return clockInfo();
}

export type Rotation = 'normal' | 'left' | 'right' | 'inverted';
const ROTATIONS: Rotation[] = ['normal', 'left', 'right', 'inverted'];
/** مصفوفة اللمس لكل دوران (حتى اللمس يمشي مع الشاشة). */
export const ROTATION_MATRIX: Record<Rotation, number[]> = {
  normal: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  left: [0, -1, 1, 1, 0, 0, 0, 0, 1],
  right: [0, 1, 0, -1, 0, 1, 0, 0, 1],
  inverted: [-1, 0, 1, 0, -1, 1, 0, 0, 1],
};

/** xrandr --query: أول شاشة موصولة ودورانها. */
export function parseXrandr(text: string): { output: string; rotation: Rotation } | null {
  for (const line of text.split('\n')) {
    const m = /^(\S+) connected (?:primary )?(?:\d+x\d+\+\d+\+\d+ )?(normal|left|right|inverted)? ?\(/.exec(line);
    if (m) return { output: m[1] ?? '', rotation: (m[2] as Rotation) || 'normal' };
  }
  return null;
}

const DISPLAY_FILE = () => `${process.env.HOME || '/home/wazn'}/.wazn-display.sh`;

export async function displayInfo(): Promise<{ output: string; rotation: Rotation } | null> {
  need();
  try {
    return parseXrandr(await run('xrandr', ['--query'], 5000));
  } catch {
    return null;
  }
}

/** لف الشاشة (لشاشات الكاشير المركّبة بالعرض أو بالطول)، واللمس بيلف معها، وبينحفظ للإقلاع الجاي. */
export async function rotateDisplay(rotation: unknown): Promise<Rotation> {
  need();
  const r = rotation as Rotation;
  if (!ROTATIONS.includes(r)) throw new Error('اتجاه غلط');
  const d = await displayInfo();
  if (!d) throw new Error('ما لقينا الشاشة');
  await run('xrandr', ['--output', d.output, '--rotate', r], 10_000);
  const touch = (await pointers()).filter((p) => p.abs);
  for (const t of touch) await run('xinput', ['set-prop', String(t.id), CTM, ...ROTATION_MATRIX[r].map(String)], 5000).catch(() => undefined);
  const lines = ['#!/bin/sh', `xrandr --output "${d.output.replace(/["$`\\]/g, '')}" --rotate ${r} 2>/dev/null`];
  fs.writeFileSync(DISPLAY_FILE(), lines.join('\n') + '\n');
  // المعايرة القديمة كانت عالاتجاه القديم
  fs.writeFileSync(TOUCH_FILE(), ['#!/bin/sh', ...touch.map((t) => `xinput set-prop "${t.name.replace(/["$`\\]/g, '')}" "${CTM}" ${ROTATION_MATRIX[r].join(' ')} 2>/dev/null`)].join('\n') + '\n');
  return r;
}

// ───────────── الدعم عن بعد ─────────────

const RUSTDESK = '/usr/bin/rustdesk';

/** بيفتح RustDesk: الزبون بيقرالنا الرقم وكلمة السر اللي بيطلعو، ومنفوت عالشاشة من عنا. */
export function remoteSupport(): boolean {
  need();
  if (!fs.existsSync(RUSTDESK)) throw new Error('الدعم عن بعد بدو نسخة أحدث من فلاشة نظام وزن');
  const p = spawn(RUSTDESK, [], { detached: true, stdio: 'ignore' });
  p.unref();
  return true;
}
