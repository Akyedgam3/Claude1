import { describe, expect, it } from 'vitest';
import { correction, mul3, parseMatrix, parseWifiList, parseXPointers, splitTerse } from '../src/main/waznos';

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
