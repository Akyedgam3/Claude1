// نظام وزن (Wazn OS): لينكس على شاشات الكاشير، ما فيه غير وزن.
// النت والكيبورد والطابعات والإطفاء بتنعمل من جوّا البرنامج، فهون الأوامر (بأسماء ثابتة، بدون shell).
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';

const VERSION_FILE = '/etc/wazn-os-version';

export const isWaznOs = (): boolean => process.platform === 'linux' && fs.existsSync(VERSION_FILE);

export interface WaznOsInfo {
  on: boolean;
  version?: string;
  online?: boolean;
  /** الشبكة الموصول عليها (واي فاي أو كابل). */
  network?: string;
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
  return { on: true, version, online, network };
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
