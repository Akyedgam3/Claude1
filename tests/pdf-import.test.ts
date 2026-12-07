import { describe, expect, it } from 'vitest';
import { HOLE, fillHoles, guessDefaults, normText, voteWords } from '../src/renderer/src/pdf-import/table';

const h = (s: string) => s.replace(/#/g, HOLE);

describe('pdf import text merge', () => {
  it('keeps complete PDF words and fills holed words from OCR', () => {
    expect(fillHoles(h('شاي الأم### 1كغ ك#س'), 'شاي الأمين 1آكغ كيس')).toBe('شاي الأمين 1كغ كيس');
  });
  it('keeps OCR words next to a holed word that swallowed the space', () => {
    expect(fillHoles(h('زع##الأم### 400غ أحمر س##ر ممتاز'), 'زعتر الأمين 400غ أحمر سوبر ممتاز')).toBe('زعتر الأمين 400غ أحمر سوبر ممتاز');
  });
  it('takes digits from the PDF, not OCR', () => {
    expect(fillHoles(h('حلاوة الأم### 200غ'), 'حلاوة الأمين 0غ')).toBe('حلاوة الأمين 200غ');
  });
  it('drops holes when there is no OCR', () => {
    expect(fillHoles(h('رز الأم###'), '')).toBe('رز الأم');
  });
  it('normalises digits and diacritics', () => {
    expect(normText('طبيعيٍ  ١٢٫٥')).toBe('طبيعي 12.5');
  });
  it('fixes a single dotted-letter slip by majority', () => {
    const rows = ['تونا الذهبي', 'تونا الذهبي', 'زيت الذهبي', 'تونا الذهي'].map((الاسم) => ({ الاسم }));
    voteWords(rows, ['الاسم']);
    expect(rows[3]!.الاسم).toBe('تونا الذهبي');
  });
  it('guesses USD and the pack unit from headers', () => {
    expect(guessDefaults({ rows: [], columns: [], headers: ['سعر الطرد $'], title: '', holes: 0, ocrUsed: false })).toEqual({ currency: 'USD', unit: 'طرد' });
  });
});
