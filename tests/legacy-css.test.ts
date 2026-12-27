import { describe, expect, it } from 'vitest';
import { flattenColorMix, legacyCss } from '../scripts/legacy-css.mjs';

describe('Windows 7/8 build: color-mix flattened for Chrome 108', () => {
  it('takes the colour with the bigger share', () => {
    expect(flattenColorMix('color-mix(in srgb, var(--a, var(--b)) 14%, var(--surface))')).toBe('var(--surface)');
    expect(flattenColorMix('1px solid color-mix(in srgb,#000 70%,transparent)')).toBe('1px solid #000');
    expect(flattenColorMix('color-mix(in srgb, red, blue)')).toBe('red');
    expect(flattenColorMix('color-mix(in srgb, red, blue 80%)')).toBe('blue');
  });
  it('rewrites a whole stylesheet, custom properties too', () => {
    const out = legacyCss(':root{--x:color-mix(in srgb,var(--p) 25%,white)}.a{box-shadow:0 0 0 3px color-mix(in srgb,var(--p) 60%,transparent),0 1px color-mix(in srgb,#000 10%,#fff)}');
    expect(out).not.toContain('color-mix');
    expect(out).toBe(':root{--x:white}.a{box-shadow:0 0 0 3px var(--p),0 1px #fff}');
  });
});
