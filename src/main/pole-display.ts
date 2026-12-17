// الشاشة الرقمية الصغيرة للزبون (بأجهزة الكاشير): بتنوصل على منفذ COM (سيريال) وبتعرض المبلغ.
// نوعين: LED أرقام (8 خانات، أوامر ESC Q A) وVFD سطرين×20 (أوامر Epson). الإعداد لكل جهاز بـ userData/pole-display.json.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface PoleConfig {
  port: string;
  baud: number;
  kind: 'led' | 'vfd';
}

export interface PoleView {
  /** المبلغ مع الرموز متل ما بيطلع بالفاتورة */
  grand: string;
  paid?: { received: string; change: string } | null;
  done?: boolean;
  empty?: boolean;
}

const BAUDS = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];

export function cleanPoleConfig(c: unknown): PoleConfig | null {
  if (!c || typeof c !== 'object') return null;
  const o = c as Record<string, unknown>;
  const port = String(o.port ?? '');
  const ok = process.platform === 'win32' ? /^COM\d{1,3}$/i.test(port) : /^\/dev\/tty(S|USB|ACM)\d{1,3}$/.test(port);
  if (!ok) return null;
  const baud = BAUDS.includes(Number(o.baud)) ? Number(o.baud) : 2400;
  return { port: port.toUpperCase().startsWith('COM') ? port.toUpperCase() : port, baud, kind: o.kind === 'vfd' ? 'vfd' : 'led' };
}

/** «8,800.00 ل.س» ← «8800.00»: الأرقام والفاصلة العشرية بس (الشاشة ما بتعرض حروف). */
export function poleNumber(text: string, max = 8): string {
  const s = String(text ?? '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/٫/g, '.');
  const neg = /-\s*\d/.test(s) ? '-' : '';
  let n = s.replace(/[^\d.]/g, '');
  const dot = n.indexOf('.');
  if (dot >= 0) n = n.slice(0, dot + 1) + n.slice(dot + 1).replace(/\./g, '');
  n = n.replace(/\.$/, '');
  n = neg + (n || '0');
  // الشاشة 8 خانات: منقص الكسور إذا ما وسعت
  while (n.replace('.', '').length > max && n.includes('.')) n = n.slice(0, -1).replace(/\.$/, '');
  return n.replace('.', '').length > max ? n.slice(-max) : n;
}

const ESC = 0x1b;

/** الأوامر اللي بتنبعت للشاشة. */
export function poleBytes(kind: PoleConfig['kind'], v: PoleView): Buffer {
  const showChange = !!(v.done && v.paid?.change);
  const value = v.empty ? '' : showChange ? v.paid!.change : v.grand;
  if (kind === 'led') {
    if (v.empty || !value) return Buffer.from([ESC, 0x40, 0x0c]);
    // اللمبة: 2 = المجموع، 4 = الباقي
    return Buffer.concat([Buffer.from([ESC, 0x73, showChange ? 0x34 : 0x32, ESC, 0x51, 0x41]), Buffer.from(poleNumber(value), 'ascii'), Buffer.from([0x0d])]);
  }
  const line = (a: string, b = '') => (a + ' '.repeat(20)).slice(0, 20 - b.length) + b;
  const top = v.empty || !value ? line('WELCOME') : line(showChange ? 'CHANGE' : 'TOTAL');
  const bottom = v.empty || !value ? line('') : line('', poleNumber(value, 19));
  return Buffer.concat([Buffer.from([ESC, 0x40, 0x0c]), Buffer.from(top + bottom, 'ascii')]);
}

const file = (dir: string) => path.join(dir, 'pole-display.json');

export function readPole(dir: string): PoleConfig | null {
  try {
    return cleanPoleConfig(JSON.parse(fs.readFileSync(file(dir), 'utf8')));
  } catch {
    return null;
  }
}

export function writePole(dir: string, c: PoleConfig | null): void {
  configured = '';
  if (!c) fs.rmSync(file(dir), { force: true });
  else fs.writeFileSync(file(dir), JSON.stringify(c));
}

/** المنافذ اللي ممكن تكون عليها الشاشة. */
export function polePorts(): string[] {
  if (process.platform === 'win32') return Array.from({ length: 12 }, (_, i) => `COM${i + 1}`);
  try {
    const all = fs.readdirSync('/dev').filter((n) => /^tty(S\d|USB\d|ACM\d)/.test(n));
    const out = all.filter((n) => !/^ttyS\d/.test(n) || Number(n.slice(4)) < 8).map((n) => `/dev/${n}`);
    return out.sort();
  } catch {
    return [];
  }
}

const exec = (cmd: string, args: string[]) => new Promise<void>((resolve, reject) => execFile(cmd, args, { timeout: 5000, windowsHide: true }, (e) => (e ? reject(e) : resolve())));

let configured = '';
let queue: Promise<void> = Promise.resolve();

async function send(c: PoleConfig, data: Buffer): Promise<void> {
  const key = `${c.port}:${c.baud}`;
  if (configured !== key) {
    if (process.platform === 'win32') await exec('mode', [`${c.port}:`, `BAUD=${c.baud}`, 'PARITY=n', 'DATA=8', 'STOP=1']).catch(() => undefined);
    else await exec('stty', ['-F', c.port, String(c.baud), 'cs8', '-cstopb', '-parenb', 'raw', '-echo', 'clocal']).catch(() => undefined);
    configured = key;
  }
  const target = process.platform === 'win32' ? `\\\\.\\${c.port}` : c.port;
  // لينكس: بدون ما نستنى إشارة الجهاز (منفذ فاضي كان يعلّق)
  const flags = process.platform === 'win32' ? 'w' : fs.constants.O_WRONLY | fs.constants.O_NOCTTY | fs.constants.O_NONBLOCK;
  const fd = await fs.promises.open(target, flags);
  try {
    await withTimeout(fd.write(data), 2000);
  } finally {
    await fd.close().catch(() => undefined);
  }
}

const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

/** كل التركيبات اللي منجرّبها بالبحث التلقائي، بالترتيب (الأشهر أول). */
export function scanCombos(ports: string[]): PoleConfig[] {
  const out: PoleConfig[] = [];
  for (const kind of ['led', 'vfd'] as const) for (const baud of [2400, 9600]) for (const port of ports) out.push({ port, baud, kind });
  return out;
}

/**
 * البحث التلقائي: كل تركيبة (منفذ × سرعة × نوع) بتنبعتلها رقم مختلف (1، 2، 3...).
 * الرقم اللي بيضل طالع عالشاشة = التركيبة الصح، والزبون بيكتبه.
 */
export async function poleScan(ports: string[]): Promise<{ n: number; config: PoleConfig }[]> {
  const done: { n: number; config: PoleConfig }[] = [];
  const combos = scanCombos(ports);
  for (let i = 0; i < combos.length; i++) {
    const c = combos[i]!;
    configured = '';
    const run = queue.then(() => send(c, poleBytes(c.kind, { grand: String(i + 1) })));
    queue = run.catch(() => undefined);
    try {
      await run;
      done.push({ n: i + 1, config: c });
    } catch {
      /* المنفذ مش موجود أو مسكّر */
    }
  }
  configured = '';
  return done;
}

/** بيعرض على الشاشة (بالترتيب، وأي خطأ بيرجع للي طلب التجربة بس). */
export function poleShow(c: PoleConfig, v: PoleView): Promise<void> {
  const run = queue.then(() => send(c, poleBytes(c.kind, v)));
  queue = run.catch(() => undefined);
  return run;
}
