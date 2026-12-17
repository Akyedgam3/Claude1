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

/** معايرة اللمس: 4 نقاط عالشاشة (xinput_calibrator)، والنتيجة بتنحفظ وبتنطبق كل إقلاع. */
export async function calibrateTouch(): Promise<boolean> {
  need();
  try {
    await run('/usr/local/bin/wazn-touch-calibrate', [], 120_000);
  } catch {
    throw new Error('ما قدرنا نعاير اللمس: ما لقينا شاشة لمس بتنعاير، أو ما انلمست النقاط بالوقت');
  }
  return true;
}

export async function power(what: unknown): Promise<boolean> {
  need();
  if (what !== 'off' && what !== 'reboot') throw new Error('أمر غير معروف');
  await run('systemctl', [what === 'off' ? 'poweroff' : 'reboot'], 10_000);
  return true;
}
