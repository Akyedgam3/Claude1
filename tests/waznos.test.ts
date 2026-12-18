import { describe, expect, it } from 'vitest';
import { correction, localIp, mul3, parseDisks, parseMatrix, parseTimedate, parseWifiList, parseXPointers, parseXrandr, ROTATION_MATRIX, splitTerse } from '../src/main/waznos';

describe('Wazn OS wifi', () => {
  it('splits nmcli terse output with escaped colons', () => {
    expect(splitTerse('*:My\\:Net:80:WPA2')).toEqual(['*', 'My:Net', '80', 'WPA2']);
  });
  it('dedupes networks, active first then signal', () => {
    const list = parseWifiList([' :Shop:40:WPA2', ' :Home:90:WPA2', '*:Shop:35:WPA2', ' ::70:WPA2', ' :Open:60:'].join('\n'));
    expect(list.map((n) => n.ssid)).toEqual(['Shop', 'Home', 'Open']);
    expect(list[0]).toMatchObject({ active: true, secure: true });
    expect(list[2]?.secure).toBe(false);
  });
});

describe('Wazn OS touch', () => {
  it('lists slave pointers without XTEST', () => {
    const text = [
      '⎡ Virtual core pointer                    \tid=2\t[master pointer  (3)]',
      '⎜   ↳ Virtual core XTEST pointer              \tid=4\t[slave  pointer  (2)]',
      '⎜   ↳ eGalax Inc. USB TouchController         \tid=10\t[slave  pointer  (2)]',
      '⎜   ↳ Logitech USB Optical Mouse              \tid=11\t[slave  pointer  (2)]',
      '⎣ Virtual core keyboard                   \tid=3\t[master keyboard (2)]',
      '    ↳ AT Translated Set 2 keyboard            \tid=12\t[slave  keyboard (3)]',
    ].join('\n');
    expect(parseXPointers(text)).toEqual([
      { id: 10, name: 'eGalax Inc. USB TouchController' },
      { id: 11, name: 'Logitech USB Optical Mouse' },
    ]);
  });
  it('reads the transformation matrix', () => {
    expect(parseMatrix('\tCoordinate Transformation Matrix (161):\t1.000000, 0.000000, 0.000000, 0.000000, 1.000000, 0.000000, 0.000000, 0.000000, 1.000000\n')).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(parseMatrix('nothing')).toBeNull();
  });
  it('fixes an offset, scaled and mirrored touch', () => {
    // اللمسة بتجي يمين ومكبّرة: o = 0.8·e + 0.15 بالعرض، ومقلوبة بالطول
    const T: [number, number][] = [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]];
    const pts = T.map(([ex, ey]) => ({ ex, ey, ox: 0.8 * ex + 0.15, oy: 1 - ey }));
    const fix = correction(pts)!;
    const apply = (m: number[], x: number, y: number) => [m[0]! * x + m[1]! * y + m[2]!, m[3]! * x + m[4]! * y + m[5]!];
    for (const p of pts) {
      const [x, y] = apply(fix, p.ox, p.oy);
      expect(x).toBeCloseTo(p.ex, 6);
      expect(y).toBeCloseTo(p.ey, 6);
    }
    expect(mul3(fix, [1, 0, 0, 0, 1, 0, 0, 0, 1])).toEqual(fix);
    expect(correction(pts.slice(0, 2))).toBeNull();
  });
});

describe('Wazn OS printers', () => {
  it('parses «wazn-printers list»', async () => {
    const { parsePrinters } = await import('../src/main/waznos');
    const list = parsePrinters('Receipt-80|usb://Printer/POS-80?serial=1|1|1|80\nReceipt-LAN|socket://192.168.1.50:9100|1|0|58\nHP-P1102|usb://HP/LaserJet?serial=0|0|0|\n\n');
    expect(list).toEqual([
      { name: 'Receipt-80', uri: 'usb://Printer/POS-80?serial=1', receipt: true, isDefault: true, width: 80, via: 'usb' },
      { name: 'Receipt-LAN', uri: 'socket://192.168.1.50:9100', receipt: true, isDefault: false, width: 58, via: 'network' },
      { name: 'HP-P1102', uri: 'usb://HP/LaserJet?serial=0', receipt: false, isDefault: false, width: null, via: 'usb' },
    ]);
  });

  it('ships receipt drivers for 80mm (576 dots) and 58mm (384 dots)', async () => {
    const fs = await import('node:fs');
    for (const [mm, dots] of [[80, 576], [58, 384]]) {
      const ppd = fs.readFileSync(`waznos/files/usr/share/ppd/wazn/wazn-receipt-${mm}.ppd`, 'latin1');
      expect(ppd).toContain(`*WaznDots: "${dots}"`);
      expect(ppd).toContain('rastertowazn');
    }
    const filter = fs.statSync('waznos/files/usr/lib/cups/filter/rastertowazn');
    expect(filter.mode & 0o111).toBeTruthy();
  });
});

describe('Wazn OS: install, clock, display', () => {
  it('parses wazn-install disks', () => {
    const d = parseDisks('/dev/sda|128035676160|KINGSTON SA400|sata|0\n/dev/nvme0n1|256060514304||nvme|0\nbad line\n');
    expect(d).toEqual([
      { path: '/dev/sda', size: 128035676160, model: 'KINGSTON SA400', tran: 'sata', removable: false },
      { path: '/dev/nvme0n1', size: 256060514304, model: '', tran: 'nvme', removable: false },
    ]);
  });
  it('parses timedatectl show', () => {
    expect(parseTimedate('Timezone=Europe/Istanbul\nNTP=yes\nNTPSynchronized=no\nCanNTP=yes\n')).toEqual({ timezone: 'Europe/Istanbul', ntp: true, synced: false, ntpAvailable: true });
    expect(parseTimedate('Timezone=Asia/Damascus\nNTP=no\nCanNTP=no\n').ntpAvailable).toBe(false);
  });
  it('parses xrandr rotation', () => {
    expect(parseXrandr('Screen 0: minimum 8 x 8\neDP-1 connected primary 1366x768+0+0 (normal left inverted right x axis y axis) 344mm x 194mm\nHDMI-1 disconnected')).toEqual({ output: 'eDP-1', rotation: 'normal' });
    expect(parseXrandr('HDMI-1 connected 768x1366+0+0 left (normal left inverted right x axis y axis) 0mm x 0mm')).toEqual({ output: 'HDMI-1', rotation: 'left' });
    expect(parseXrandr('VGA-1 disconnected (normal left)')).toBeNull();
  });
  it('touch matrices map the screen corners', () => {
    // نقطة الزاوية (0,0) بعد اللف لازم تضل جوّا الشاشة
    for (const m of Object.values(ROTATION_MATRIX)) {
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as [number, number][]) {
        const X = m[0]! * x + m[1]! * y + m[2]!;
        const Y = m[3]! * x + m[4]! * y + m[5]!;
        expect(X >= 0 && X <= 1 && Y >= 0 && Y <= 1).toBe(true);
      }
    }
  });
  it('local ip skips loopback and docker', () => {
    expect(localIp({ lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true } as never], docker0: [{ address: '172.17.0.1', family: 'IPv4', internal: false } as never], wlp2s0: [{ address: '192.168.1.40', family: 'IPv4', internal: false } as never] })).toBe('192.168.1.40');
  });
});
