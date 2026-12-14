import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RegistryCore } from '../admin/registry-core';
import { updateFor } from '../src/license/license';
import { updateFor as updateForNoble } from '../src/license/format';

const key = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const SMALL_IMG = 'data:image/jpeg;base64,' + 'A'.repeat(500);

describe('صورة إعلان التحديث', () => {
  it('اللوحة بتقبل صورة مضغوطة صغيرة وبتحطها بالإعلان', () => {
    const reg = new RegistryCore({ customers: [], agents: [] }, key);
    const u = reg.setUpdate({ version: '2.0.62', url: 'https://waznsy.com/get.html', notes: 'شي جديد', image: SMALL_IMG });
    expect(u?.image).toBe(SMALL_IMG);
  });

  it('بترفض صورة مش صورة أو صورة كبيرة', () => {
    const reg = new RegistryCore({ customers: [], agents: [] }, key);
    expect(() => reg.setUpdate({ version: '2.0.62', url: 'https://waznsy.com/get.html', image: 'data:text/plain;base64,AAA' })).toThrow(/صورة/);
    expect(() => reg.setUpdate({ version: '2.0.62', url: 'https://waznsy.com/get.html', image: 'data:image/jpeg;base64,' + 'A'.repeat(300000) })).toThrow(/كبيرة/);
  });

  it('updateFor بيمرّر الصورة (data URL) ويطنّش قيمة غلط — وبالتطابق بين noble وnode', () => {
    const feed = { v: 1 as const, issuedAt: 'x', entries: {}, update: { version: '2.0.62', url: 'https://waznsy.com/x', notes: [], date: 'x', image: SMALL_IMG } };
    expect(updateFor(feed, '2.0.61')?.image).toBe(SMALL_IMG);
    expect(updateForNoble(feed, '2.0.61')?.image).toBe(SMALL_IMG);
    const bad = { ...feed, update: { ...feed.update, image: 'javascript:alert(1)' } };
    expect(updateFor(bad, '2.0.61')?.image).toBeUndefined();
    expect(updateForNoble(bad, '2.0.61')?.image).toBeUndefined();
  });
});
