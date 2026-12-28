import { describe, expect, it } from 'vitest';
import { escposJob, escposTest, toBitmap, tsplJob, tsplTest } from '../src/core/tspl';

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

  it('ESC/POS: receipt printers get each label as a raster image, shifted right and fed to the next label', () => {
    // 8×2 نقطة، أول سطر كلو أسود
    const bitmap = { widthBytes: 1, height: 2, bits: new Uint8Array([0xff, 0x00]) };
    const job = escposJob([{ bitmap, copies: 2 }], { w: 40, h: 30, gap: 2, dx: 1 });
    expect([...job.slice(0, 5)]).toEqual([0x1b, 0x40, 0x1b, 0x33, 0x00]);
    const s = text(job);
    expect(s).not.toContain('SIZE');
    // GS v 0: عرض 2 بايت (8 نقاط إزاحة + 8)، سطرين
    const at = job.indexOf(0x1d);
    expect([...job.slice(at, at + 8)]).toEqual([0x1d, 0x76, 0x30, 0x00, 2, 0, 2, 0]);
    expect([...job.slice(at + 8, at + 12)]).toEqual([0x00, 0xff, 0x00, 0x00]);
    // لفّ (30+2)×8 - 2 = 254 نقطة
    expect([...job.slice(at + 12, at + 15)]).toEqual([0x1b, 0x4a, 254]);
    // نسختين
    expect(s.split('\x1dv0').length - 1).toBe(2);
  });

  it('ESC/POS: up/down shift = paper feed before (any size), then completes the cycle', () => {
    const bitmap = { widthBytes: 1, height: 2, bits: new Uint8Array([0x80, 0x00]) };
    const plain = escposJob([{ bitmap, copies: 1 }], { w: 40, h: 30, gap: 2 });
    const job = escposJob([{ bitmap, copies: 1 }], { w: 40, h: 30, gap: 2, dy: 15 });
    // 15 مم = 120 نقطة قبل، وبالآخر 256 - 120 = 136
    expect([...job.slice(5, 8)]).toEqual([0x1b, 0x4a, 120]);
    expect([...job.slice(-3)]).toEqual([0x1b, 0x4a, 136]);
    expect(job.length).toBe(plain.length + 6);
    // سالب = نفس الشي من الدورة: -17 مم ≡ 15 مم (طول 32)
    expect([...escposJob([{ bitmap, copies: 1 }], { w: 40, h: 30, gap: 2, dy: -17 })]).toEqual([...job]);
  });

  it('ESC/POS: flip, tall labels in bands, and a test page', () => {
    const bitmap = { widthBytes: 1, height: 2, bits: new Uint8Array([0x80, 0x00]) };
    const flipped = escposJob([{ bitmap, copies: 1 }], { w: 40, h: 30, gap: 0, flip: true });
    const at = flipped.indexOf(0x1d);
    expect([...flipped.slice(at + 8, at + 10)]).toEqual([0x00, 0x01]);
    const t = escposTest({ w: 40, h: 50, gap: 2 });
    // 50 مم = 400 سطر = شريحتين (255 + 145)، ونسختين
    expect(text(t).split('\x1dv0').length - 1).toBe(4);
  });
});

describe('receipt straight to the printer', () => {
  it('knows receipt printers by name and leaves label printers alone', async () => {
    const { isReceiptPrinterName } = await import('../src/core/tspl');
    for (const n of ['Xprinter XP-80C (Copy 1)', 'XP-58IIH', 'POS-80', 'POS58 Printer', 'EPSON TM-T20II Receipt', 'RONGTA RP80', 'Wazn-80', '80mm Series Printer']) expect(isReceiptPrinterName(n), n).toBe(true);
    for (const n of ['HP LaserJet Pro M404', 'Canon iR2520', 'Microsoft Print to PDF', 'Xprinter XP-365B Label', 'Xprinter XP-365B (Copy 1)', 'XP-365B', 'XP-420B', 'TSC TTP-244']) expect(isReceiptPrinterName(n), n).toBe(false);
  });
  it('trims blank rows and ends with a cut', async () => {
    const { escposReceipt } = await import('../src/core/tspl');
    const bits = new Uint8Array(2 * 10);
    bits[4 * 2] = 0xff; // سطر حبر وحيد بالنص
    const out = escposReceipt({ widthBytes: 2, height: 10, bits }, { copies: 2 });
    const bands = [...out].filter((v, i, a) => v === 0x1d && a[i + 1] === 0x76).length;
    expect(bands).toBe(2);
    expect([...out.subarray(out.length - 4)]).toEqual([0x1d, 0x56, 0x42, 0x10]);
    expect(out[11]).toBe(1); // ارتفاع الشريحة = سطر واحد بعد القص
  });
  it('prints a receipt on a label-mode barcode printer as one TSPL label of its exact length', async () => {
    const { tsplReceipt, isLabelReceiptPrinterName } = await import('../src/core/tspl');
    expect(isLabelReceiptPrinterName('Xprinter XP-365B')).toBe(true);
    expect(isLabelReceiptPrinterName('XP-80C')).toBe(false);
    const bits = new Uint8Array(72 * 800); bits.fill(0xff, 72 * 10, 72 * 790);
    const txt = new TextDecoder('latin1').decode(tsplReceipt({ widthBytes: 72, height: 800, bits }, { paperMm: 80 }));
    expect(txt).toContain('SIZE 80 mm,103.5 mm');
    expect(txt).toContain('GAP 0 mm,0 mm');
    expect(txt).toContain('BITMAP 32,24,72,780,0,');
    expect(txt.trim().endsWith('PRINT 1,1')).toBe(true);
  });
});
