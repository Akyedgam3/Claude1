import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { makeTranslator } from '../src/renderer/src/i18n/translate';

const dir = join(__dirname, '../src/renderer/src/i18n/tr');
const dict = Object.assign({}, ...readdirSync(dir).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))));

describe('Turkish translator', () => {
  const t = makeTranslator(dict);
  it('exact, edges and templates', () => {
    expect(t.text('فاتورة مبيع')).toBe('Satış faturası');
    expect(t.text('  فاتورة مبيع: ')).toBe('  Satış faturası: ');
    expect(t.text('3 مادة قربت تخلص (تحت الحد الأدنى)')).toBe('3 ürün bitmek üzere (asgari seviyenin altında)');
  });
  it('joined titles translate piece by piece', () => {
    const out = t.text('3 مادة قربت تخلص (تحت الحد الأدنى) · فاتورة مبيع')!;
    expect(out).toContain('ürün bitmek üzere');
    expect(out).toContain('Satış faturası');
  });
  it('joined alerts: the second template does not swallow the first', () => {
    expect(t.text('3 مادة قربت تخلص (تحت الحد الأدنى) · 4 دفعة بتنتهي صلاحيتها خلال شهر')).not.toMatch(/[؀-ۿ]/);
  });
  it('number next to a unit, and short templates need a whole word', () => {
    expect(t.text('38 قطعة')).toBe('38 Adet');
    expect(t.text('مادة جديد')).toBeNull();
    expect(t.text('ليرة تركية ₺')).toBe('Türk lirası ₺');
  });
  it('activity picker confirm button and currency group', () => {
    expect(t.text('كمّل بـ «تجارة عامة / خدمات»')).toBe('«Genel ticaret / hizmetler» ile devam et');
    expect(t.text('عملات تانية')).toBe('Diğer para birimleri');
  });
  it('non-Arabic text is left alone', () => {
    expect(t.text('12,500.00')).toBeNull();
  });
  it('placeholders in every entry match', () => {
    const ph = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort().join();
    const bad = Object.entries(dict).filter(([k, v]) => v && ph(k) !== ph(v as string));
    expect(bad).toEqual([]);
  });
});
