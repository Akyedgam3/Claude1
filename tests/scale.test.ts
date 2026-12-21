import { describe, expect, it } from 'vitest';
import { parseScale, qtyFromScale, unitGrams } from '../src/core/scale';
import { requestBytes, scaleCombos, cleanScaleConfig } from '../src/main/scale-reader';

describe('scale parsing', () => {
  it('reads CAS continuous frames (ST/US, GS/NT)', () => {
    expect(parseScale('ST,GS,+  1.234kg\r\nST,GS,+  1.234kg\r\n')).toMatchObject({ kg: 1.234, stable: true });
    expect(parseScale('US,GS,+  0.502kg\r\n')).toMatchObject({ kg: 0.502, stable: false });
    // آخر سطر مقطوع بيتجاهل، والثابت أولى
    expect(parseScale('ST,NT,+  2.000kg\r\nUS,NT,+  2.10')).toMatchObject({ kg: 2, stable: true });
  });
  it('reads grams, pounds and bare numbers', () => {
    expect(parseScale('   850 g\r\n')!.kg).toBe(0.85);
    expect(parseScale('+0001.500 lb\r\n')!.kg).toBeCloseTo(0.6804, 3);
    expect(parseScale('0.750\r\n')!.kg).toBe(0.75);
    expect(parseScale('750\r\n', 'g')!.kg).toBe(0.75);
    expect(parseScale('\x02 1.25kg\x03')!.kg).toBe(1.25);
    expect(parseScale('S S      0.320 kg\r\n')).toMatchObject({ kg: 0.32, stable: true }); // SICS
  });
  it('ignores noise and overload', () => {
    expect(parseScale('ST,GS,\r\n')).toBeNull();
    expect(parseScale('OL\r\n')).toBeNull();
    expect(parseScale('')).toBeNull();
  });
  it('converts weight to the line unit', () => {
    expect(unitGrams('كيلو')).toBe(1000);
    expect(unitGrams('غرام')).toBe(1);
    expect(unitGrams('قطعة')).toBeNull();
    expect(qtyFromScale(1.234, 'كيلو')).toBe(1.234);
    expect(qtyFromScale(1.234, 'غرام')).toBe(1234);
    expect(qtyFromScale(1.5, 'علبة')).toBeNull();
    expect(qtyFromScale(0, 'كغ')).toBeNull();
  });
  it('config and requests', () => {
    expect(requestBytes('enq')).toEqual([[5], [17]]);
    expect(cleanScaleConfig({ port: process.platform === 'win32' ? 'com3' : '/dev/ttyUSB0', baud: 123 })).toMatchObject({ baud: 9600, request: 'none', unit: 'kg' });
    expect(cleanScaleConfig({ port: '../../etc/passwd' })).toBeNull();
    expect(scaleCombos(['A', 'B']).length).toBe(4 * 2 * 4);
  });
});
