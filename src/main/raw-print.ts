import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * إرسال بايتات خام للطابعة (أوامر TSPL للملصقات) بدون تعريف الطباعة:
 * ويندوز عبر winspool (WritePrinter بنوع RAW) من PowerShell، ولينكس/ماك عبر `lp -o raw`.
 */
const PS = String.raw`param([string]$Printer, [string]$File)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class WaznRaw {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool OpenPrinter(string n, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError = true)] public static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] public static extern int StartDocPrinter(IntPtr h, int level, DOCINFO di);
  [DllImport("winspool.drv", SetLastError = true)] public static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] public static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] public static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] public static extern bool WritePrinter(IntPtr h, byte[] b, int n, out int w);
  public static string Send(string printer, byte[] data) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) return "open " + Marshal.GetLastWin32Error();
    try {
      DOCINFO di = new DOCINFO(); di.pDocName = "Wazn labels"; di.pDataType = "RAW";
      if (StartDocPrinter(h, 1, di) == 0) return "doc " + Marshal.GetLastWin32Error();
      StartPagePrinter(h);
      int w; bool ok = WritePrinter(h, data, data.Length, out w);
      EndPagePrinter(h); EndDocPrinter(h);
      return ok && w == data.Length ? "" : "write " + Marshal.GetLastWin32Error();
    } finally { ClosePrinter(h); }
  }
}
"@
$r = [WaznRaw]::Send($Printer, [System.IO.File]::ReadAllBytes($File))
if ($r) { Write-Error $r; exit 1 }
`;

export async function printRaw(printer: string, data: Uint8Array): Promise<void> {
  if (!printer) throw new Error('اختار طابعة الملصقات أول');
  // الاختبارات بتحط هالدالة بدل الطابعة
  const hook = (globalThis as { __waznRaw?: (p: string, d: Uint8Array) => void }).__waznRaw;
  if (hook) return hook(printer, data);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wazn-raw-'));
  const file = path.join(dir, 'job.bin');
  fs.writeFileSync(file, data);
  try {
    if (process.platform === 'win32') {
      const script = path.join(dir, 'raw.ps1');
      // BOM حتى PowerShell 5 يقرا الملف UTF-8
      fs.writeFileSync(script, '\ufeff' + PS, 'utf8');
      await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Printer', printer, '-File', file]);
    } else {
      await run('lp', ['-d', printer, '-o', 'raw', file]);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) =>
    execFile(cmd, args, { windowsHide: true, timeout: 30_000 }, (err, _out, stderr) =>
      err ? reject(new Error(`ما قدرت ابعت للطابعة: ${String(stderr || err.message).trim().slice(0, 200)}`)) : resolve(),
    ),
  );
}
