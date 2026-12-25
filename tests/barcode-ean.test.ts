import { BarcodeFormat, BinaryBitmap, DecodeHintType, HybridBinarizer, MultiFormatReader, RGBLuminanceSource } from '@zxing/library';
import { describe, expect, it } from 'vitest';
import { barcodePattern, eanValid } from '../src/renderer/src/components/print';

/** نرسم النمط صورة (كل وحدة 3 بكسل) ومنقراه بـ zxing متل القارئ */
function decode(pattern: string): { text: string; format: BarcodeFormat } {
  const unit = 3;
  const quiet = 12 * unit;
  const modules = [...pattern].reduce((s, d) => s + Number(d), 0);
  const w = modules * unit + 2 * quiet;
  const h = 60;
  const row = new Uint8ClampedArray(w).fill(255);
  let x = quiet;
  [...pattern].forEach((d, i) => {
    const n = Number(d) * unit;
    if (i % 2 === 0) row.fill(0, x, x + n);
    x += n;
  });
  const lum = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) lum.set(row, y * w);
  const reader = new MultiFormatReader();
  const hints = new Map();
  hints.set(DecodeHintType.TRY_HARDER, true);
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.CODE_128, BarcodeFormat.UPC_A]);
  const r = reader.decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(lum, w, h))), hints);
  return { text: r.getText(), format: r.getBarcodeFormat() };
}

describe('label barcodes', () => {
  it('a factory EAN-13 code is printed as EAN-13 (Turkish customer: box reads, label did not)', () => {
    expect(eanValid('6921042144238')).toBe(true);
    const p = barcodePattern('6921042144238');
    expect(p.kind).toBe('ean');
    expect(decode(p.pattern)).toEqual({ text: '6921042144238', format: BarcodeFormat.EAN_13 });
  });
  it('EAN-8 and arabic digits', () => {
    expect(decode(barcodePattern('96385074').pattern)).toEqual({ text: '96385074', format: BarcodeFormat.EAN_8 });
    expect(decode(barcodePattern('٦٩٢١٠٤٢١٤٤٢٣٨').pattern).text).toBe('6921042144238');
  });
  it('wrong check digit or own codes stay Code128', () => {
    for (const v of ['6921042144239', 'A100', '1234', '12345']) {
      const p = barcodePattern(v);
      expect(p.kind).toBe('code128');
      expect(decode(p.pattern)).toEqual({ text: v, format: BarcodeFormat.CODE_128 });
    }
  });
});
