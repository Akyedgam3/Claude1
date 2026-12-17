import { describe, expect, it } from 'vitest';
import { cleanPoleConfig, poleBytes, poleNumber } from '../src/main/pole-display';

describe('pole display', () => {
  it('keeps digits and the decimal point only', () => {
    expect(poleNumber('8,800.00 ل.س')).toBe('8800.00');
    expect(poleNumber('$12.5')).toBe('12.5');
    expect(poleNumber('١٢٣٫٥٠ ل.س')).toBe('123.50');
    expect(poleNumber('')).toBe('0');
    // 8 خانات: الكسور بتنقص أول
    expect(poleNumber('1,234,567.89')).toBe('1234567.8');
    expect(poleNumber('123,456,789')).toBe('23456789');
  });
  it('builds LED commands: total lamp, then change after payment', () => {
    const total = poleBytes('led', { grand: '8,800.00 ل.س' });
    expect([...total.subarray(0, 6)]).toEqual([0x1b, 0x73, 0x32, 0x1b, 0x51, 0x41]);
    expect(total.subarray(6).toString('ascii')).toBe('8800.00\r');
    const change = poleBytes('led', { grand: '8,800', done: true, paid: { received: '10,000', change: '1,200' } });
    expect(change[2]).toBe(0x34);
    expect(change.subarray(6).toString('ascii')).toBe('1200\r');
    expect([...poleBytes('led', { grand: '', empty: true })]).toEqual([0x1b, 0x40, 0x0c]);
  });
  it('builds a two line VFD screen', () => {
    const b = poleBytes('vfd', { grand: '45.00 $' });
    const text = b.subarray(3).toString('ascii');
    expect(text).toHaveLength(40);
    expect(text.slice(0, 5)).toBe('TOTAL');
    expect(text.slice(20).trim()).toBe('45.00');
  });
  it('accepts only real serial ports', () => {
    const port = process.platform === 'win32' ? 'COM3' : '/dev/ttyS1';
    expect(cleanPoleConfig({ port, baud: 9600, kind: 'vfd' })).toEqual({ port, baud: 9600, kind: 'vfd' });
    expect(cleanPoleConfig({ port, baud: 7 })).toEqual({ port, baud: 2400, kind: 'led' });
    expect(cleanPoleConfig({ port: '/etc/passwd' })).toBeNull();
    expect(cleanPoleConfig({ port: '../../x' })).toBeNull();
  });
});

describe('pole scan', () => {
  it('tries LED first at 2400 then 9600, then VFD, numbering each combo', async () => {
    const { scanCombos } = await import('../src/main/pole-display');
    const c = scanCombos(['COM1', 'COM2']);
    expect(c).toHaveLength(8);
    expect(c[0]).toEqual({ port: 'COM1', baud: 2400, kind: 'led' });
    expect(c[2]).toEqual({ port: 'COM1', baud: 9600, kind: 'led' });
    expect(c[4]?.kind).toBe('vfd');
  });
});
