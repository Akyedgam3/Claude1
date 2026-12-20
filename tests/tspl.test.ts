import { describe, expect, it } from 'vitest';
import { toBitmap, tsplJob, tsplTest } from '../src/core/tspl';

const text = (b: Uint8Array) => Buffer.from(b).toString('latin1');

describe('TSPL label printing', () => {
  it('sends the real label size and gap, then each label with its copies', () => {
    const bitmap = { widthBytes: 2, height: 2, bits: new Uint8Array([0xff, 0x00, 0x0f, 0xf0]) };
    const job = tsplJob([{ bitmap, copies: 3 }, { bitmap, copies: 0 }], { w: 40, h: 30, gap: 2 });
    const s = text(job);
    expect(s).toContain('SIZE 40 mm,30 mm\r\n');
    expect(s).toContain('GAP 2 mm,0 mm\r\n');
    expect(s).toContain('DIRECTION 1,0\r\n');
    expect(s.match(/CLS/g)).toHaveLength(1);
    expect(s).toContain('BITMAP 0,0,2,2,0,');
    expect(s).toContain('PRINT 1,3\r\n');
    // البت 1 (أسود عنا) بيصير 0 بـ TSPL
    const at = job.indexOf(0x2c, s.indexOf('BITMAP') + 'BITMAP 0,0,2,2,0'.length) + 1;
    expect([...job.slice(at, at + 4)]).toEqual([0x00, 0xff, 0xf0, 0x0f]);
  });

  it('flip, offsets and limits', () => {
    const bitmap = { widthBytes: 1, height: 1, bits: new Uint8Array([0]) };
    const s = text(tsplJob([{ bitmap, copies: 1 }], { w: 50, h: 25, gap: 3, flip: true, dx: 1.5, dy: -1, density: 99 }));
    expect(s).toContain('DIRECTION 0,0');
    expect(s).toContain('REFERENCE 12,0');
    expect(s).toContain('BITMAP 0,8,');
    expect(s).toContain('DENSITY 15');
  });

  it('test page draws a frame on the label edges', () => {
    const s = text(tsplTest({ w: 40, h: 30, gap: 2 }));
    expect(s).toContain('BITMAP 0,0,40,240,0,');
    expect(s).toContain('PRINT 1,2');
  });

  it('toBitmap: dark pixels are black, transparent is white', () => {
    const rgba = new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 0, 20, 20, 20, 255]);
    const b = toBitmap(rgba, 4, 1);
    expect(b.widthBytes).toBe(1);
    expect(b.bits[0]).toBe(0b1001_0000);
  });
});
