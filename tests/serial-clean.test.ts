import { describe, expect, it } from 'vitest';
import { cleanSerial, serialTokens } from '../src/core';

describe('serial cleaning', () => {
  it('strips marks stuck from a scanner on an Arabic keyboard and keeps real serials', () => {
    expect(cleanSerial('6022604286276؛ʼ')).toBe('6022604286276');
    expect(cleanSerial('6022604281863و')).toBe('6022604281863');
    expect(cleanSerial('php6032505130448')).toBe('php6032505130448');
    expect(cleanSerial('٣٥٣٢٠٤')).toBe('353204');
    expect(cleanSerial('AA:BB:CC')).toBe('AA:BB:CC');
    expect(cleanSerial('X1#2')).toBe('X1#2');
    expect(serialTokens('111؛ʼ 222، 333\n444 و 555;666')).toEqual(['111', '222', '333', '444', '555', '666']);
  });
});
