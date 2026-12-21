// الميزان الموصول عالكمبيوتر (RS-232 أو USB سيريال): بنقرا اللي بيبعتو على منفذ COM.
// بعض الموازين بتبعت الوزن بلا توقف، وبعضها بدها طلب (CAS: ENQ ثم DC1، أو «W»، أو «SI»).
// الإعداد لكل جهاز بـ userData/scale.json. الاختبارات بتحط globalThis.__waznScale بدل المنفذ.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseScale, type ScaleReading } from '../core/scale';
import { polePorts } from './pole-display';

export type ScaleRequest = 'none' | 'enq' | 'w' | 'si';

export interface ScaleConfig {
  port: string;
  baud: number;
  request: ScaleRequest;
  /** إذا الميزان بيبعت رقم بلا وحدة */
  unit: 'kg' | 'g';
}

const BAUDS = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];
const REQUESTS: ScaleRequest[] = ['none', 'enq', 'w', 'si'];

export function cleanScaleConfig(c: unknown): ScaleConfig | null {
  if (!c || typeof c !== 'object') return null;
  const o = c as Record<string, unknown>;
  const port = String(o.port ?? '');
  const ok = process.platform === 'win32' ? /^COM\d{1,3}$/i.test(port) : /^\/dev\/tty(S|USB|ACM)\d{1,3}$/.test(port);
  if (!ok) return null;
  return {
    port: port.toUpperCase().startsWith('COM') ? port.toUpperCase() : port,
    baud: BAUDS.includes(Number(o.baud)) ? Number(o.baud) : 9600,
    request: REQUESTS.includes(o.request as ScaleRequest) ? (o.request as ScaleRequest) : 'none',
    unit: o.unit === 'g' ? 'g' : 'kg',
  };
}

const file = (dir: string) => path.join(dir, 'scale.json');

export function readScaleConfig(dir: string): ScaleConfig | null {
  try {
    return cleanScaleConfig(JSON.parse(fs.readFileSync(file(dir), 'utf8')));
  } catch {
    return null;
  }
}

export function writeScaleConfig(dir: string, c: ScaleConfig | null): void {
  if (!c) fs.rmSync(file(dir), { force: true });
  else fs.writeFileSync(file(dir), JSON.stringify(c));
}

/** البايتات اللي منبعتها لنطلب الوزن (بينها استراحة صغيرة). */
export function requestBytes(r: ScaleRequest): number[][] {
  if (r === 'enq') return [[0x05], [0x11]]; // CAS: ENQ ← ACK ← DC1 ← الوزن
  if (r === 'w') return [[0x57, 0x0d, 0x0a]];
  if (r === 'si') return [[0x53, 0x49, 0x0d, 0x0a]]; // SICS (Mettler وغيرها)
  return [];
}

type Hook = (c: { port: string; baud: number; request: ScaleRequest }) => string | Promise<string>;
const hook = () => (globalThis as { __waznScale?: Hook }).__waznScale;

/** المنافذ الموجودة فعلاً (بالويندوز من النظام، وإلا COM1..12). */
export async function scalePorts(): Promise<string[]> {
  if (hook()) return process.platform === 'win32' ? ['COM1', 'COM2', 'COM3'] : ['/dev/ttyUSB0', '/dev/ttyS0'];
  if (process.platform !== 'win32') return polePorts();
  const out = await new Promise<string>((resolve) =>
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[System.IO.Ports.SerialPort]::GetPortNames() -join ","'], { timeout: 8000, windowsHide: true }, (e, so) => resolve(e ? '' : String(so))),
  );
  const list = [...new Set(out.split(/[,\s]+/).filter((p) => /^COM\d{1,3}$/i.test(p)).map((p) => p.toUpperCase()))];
  list.sort((a, b) => Number(a.slice(3)) - Number(b.slice(3)));
  return list.length ? list : polePorts();
}

// ويندوز: سكربت PowerShell بيفتح المنفذ (System.IO.Ports) لكل محاولة ويرجّع اللي انقرا (base64، سطر لكل محاولة).
// بيوقف بكير إذا وصل سطرين كاملين (أو سطر بعد طلب).
const PS = `
$ErrorActionPreference = 'Stop'
$tries = ConvertFrom-Json $env:WAZN_SCALE
foreach ($t in $tries) {
  $out = ''
  try {
    $p = New-Object System.IO.Ports.SerialPort $t.port, ([int]$t.baud), 'None', 8, 'One'
    $p.ReadTimeout = 200; $p.WriteTimeout = 500; $p.DtrEnable = $true; $p.RtsEnable = $true
    $p.Open(); $p.DiscardInBuffer()
    foreach ($chunk in $t.send) { $b = [byte[]]@($chunk); $p.Write($b, 0, $b.Length); Start-Sleep -Milliseconds 120 }
    $buf = New-Object System.Collections.Generic.List[byte]
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $need = if ($t.send.Count -gt 0) { 1 } else { 2 }
    while ($sw.ElapsedMilliseconds -lt [int]$t.ms) {
      $n = $p.BytesToRead
      if ($n -gt 0) {
        $b = New-Object byte[] $n; [void]$p.Read($b, 0, $n); $buf.AddRange($b)
        $s = [Text.Encoding]::ASCII.GetString($buf.ToArray())
        if (([regex]::Matches($s, '[^\\r\\n\\x02\\x03]*\\d[^\\r\\n\\x02\\x03]*[\\r\\n\\x03]')).Count -ge $need) { break }
      } else { Start-Sleep -Milliseconds 25 }
    }
    $p.Close()
    $out = [Convert]::ToBase64String($buf.ToArray())
  } catch { $out = '!' }
  Write-Output $out
}
`;

interface Attempt {
  port: string;
  baud: number;
  request: ScaleRequest;
  ms: number;
}

async function readWindows(tries: Attempt[]): Promise<(string | null)[]> {
  const payload = JSON.stringify(tries.map((t) => ({ port: t.port, baud: t.baud, ms: t.ms, send: requestBytes(t.request) })));
  const total = tries.reduce((s, t) => s + t.ms + 900, 4000);
  const out = await new Promise<string>((resolve, reject) =>
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS], { timeout: total, windowsHide: true, env: { ...process.env, WAZN_SCALE: payload } }, (e, so) =>
      e && !so ? reject(e) : resolve(String(so)),
    ),
  );
  const lines = out.split(/\r?\n/).filter((l) => l.trim() !== '');
  return tries.map((_, i) => {
    const l = lines[i]?.trim();
    if (!l || l === '!') return null;
    return Buffer.from(l, 'base64').toString('latin1');
  });
}

const exec = (cmd: string, args: string[]) => new Promise<void>((resolve) => execFile(cmd, args, { timeout: 5000 }, () => resolve()));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function readPosix(t: Attempt): Promise<string | null> {
  await exec('stty', ['-F', t.port, String(t.baud), 'cs8', '-cstopb', '-parenb', 'raw', '-echo', 'clocal']);
  let fd: fs.promises.FileHandle;
  try {
    fd = await fs.promises.open(t.port, fs.constants.O_RDWR | fs.constants.O_NOCTTY | fs.constants.O_NONBLOCK);
  } catch {
    return null;
  }
  const chunks: Buffer[] = [];
  try {
    for (const c of requestBytes(t.request)) {
      await fd.write(Buffer.from(c)).catch(() => undefined);
      await sleep(120);
    }
    const need = t.request === 'none' ? 2 : 1;
    const end = Date.now() + t.ms;
    const buf = Buffer.alloc(512);
    while (Date.now() < end) {
      try {
        const { bytesRead } = await fd.read(buf, 0, buf.length, null);
        if (bytesRead > 0) {
          chunks.push(Buffer.from(buf.subarray(0, bytesRead)));
          const s = Buffer.concat(chunks).toString('latin1');
          if ((s.match(/[^\r\n\x02\x03]*\d[^\r\n\x02\x03]*[\r\n\x03]/g) ?? []).length >= need) break;
          continue;
        }
      } catch {
        /* EAGAIN: لسا ما وصل شي */
      }
      await sleep(25);
    }
  } finally {
    await fd.close().catch(() => undefined);
  }
  return Buffer.concat(chunks).toString('latin1');
}

export async function readMany(tries: Attempt[]): Promise<(string | null)[]> {
  const h = hook();
  if (h) return Promise.all(tries.map(async (t) => (await h({ port: t.port, baud: t.baud, request: t.request })) ?? null));
  if (process.platform === 'win32') return readWindows(tries);
  const out: (string | null)[] = [];
  for (const t of tries) out.push(await readPosix(t));
  return out;
}

let queue: Promise<unknown> = Promise.resolve();
const serial = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
};

/** قراءة وحدة من الميزان. null = ما وصل وزن مفهوم. */
export function readScale(c: ScaleConfig, ms = 1500): Promise<(ScaleReading & { raw: string }) | null> {
  return serial(async () => {
    const [raw] = await readMany([{ port: c.port, baud: c.baud, request: c.request, ms }]);
    if (raw == null) throw new Error(`ما قدرنا نفتح ${c.port}: تأكد إن الميزان موصول وما في برنامج تاني فاتحو`);
    const r = parseScale(raw, c.unit);
    return r ? { ...r, raw: raw.slice(-200) } : null;
  });
}

/** كل التركيبات اللي منجرّبها بالبحث التلقائي، الأشهر أول. */
export function scaleCombos(ports: string[]): Attempt[] {
  const out: Attempt[] = [];
  for (const baud of [9600, 2400, 4800, 19200])
    for (const port of ports) for (const request of REQUESTS) out.push({ port, baud, request, ms: request === 'none' ? 1200 : 800 });
  return out;
}

/** البحث التلقائي: أول تركيبة بيوصل منها وزن مفهوم (لازم يكون في شي عالميزان أو صفر ظاهر). */
export function scaleScan(ports: string[]): Promise<{ config: ScaleConfig; reading: ScaleReading } | null> {
  return serial(async () => {
    const combos = scaleCombos(ports);
    // بالويندوز كل دفعة بـ PowerShell وحدة (تشغيلو بطيء)
    const size = process.platform === 'win32' && !hook() ? 12 : 1;
    for (let i = 0; i < combos.length; i += size) {
      const batch = combos.slice(i, i + size);
      const res = await readMany(batch);
      for (let j = 0; j < batch.length; j++) {
        const raw = res[j];
        if (!raw) continue;
        const reading = parseScale(raw, 'kg');
        if (reading) {
          const t = batch[j]!;
          return { config: { port: t.port, baud: t.baud, request: t.request, unit: 'kg' }, reading };
        }
      }
    }
    return null;
  });
}
