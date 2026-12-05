import { it, expect } from 'vitest';
import { cleanNumber } from '../src/renderer/src/api';
it('comma', () => {
  expect(cleanNumber('2,5')).toBe('2.5');
  expect(cleanNumber('10,25')).toBe('10.25');
  expect(cleanNumber('1,500')).toBe('1500');
  expect(cleanNumber('1,500,000')).toBe('1500000');
  expect(cleanNumber('1,500.5')).toBe('1500.5');
  expect(cleanNumber('٢٫٥')).toBe('2.5');
  expect(cleanNumber('10000')).toBe('10000');
});
