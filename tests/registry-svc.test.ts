import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RegistryCore, svcActive } from '../admin/registry-core';

const key = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const A = '1A2B-3C4D-5E6F-7A8B';
const B = 'AAAA-BBBB-CCCC-DDDD';

describe('registry: وزن سحابي subscription', () => {
  it('opens, extends from the end date, expires, and company ids are unique', () => {
    const reg = new RegistryCore({ customers: [], agents: [] }, key);
    const c = reg.add({ name: 'محل', machineId: A, plan: 'annual' });
    const d = reg.add({ name: 'محل 2', machineId: B, plan: 'annual' });
    expect(() => reg.setSvcPlan(c.id, 'monthly')).toThrow(/معرّف/);
    expect(() => reg.setSvcPlan(c.id, 'monthly', 'A b')).toThrow(/معرّف/);
    reg.setSvcPlan(c.id, 'monthly', 'shop-one');
    const first = new Date(c.svcUntil!).getTime();
    expect(svcActive(c)).toBe(true);
    reg.setSvcPlan(c.id, 'monthly');
    expect(new Date(c.svcUntil!).getTime() - first).toBeGreaterThan(29 * 86_400_000);
    expect(() => reg.setSvcPlan(d.id, 'monthly', 'shop-one')).toThrow(/مستخدم/);
    expect(svcActive(c, Date.now() + 90 * 86_400_000)).toBe(false);
    reg.setSvcPlan(c.id, 'lifetime');
    expect(c.svcUntil).toBeNull();
    expect(svcActive(c, Date.now() + 9e12)).toBe(true);
    expect(() => reg.setSvcPlan(c.id, 'annual')).toThrow(/دائم/);
    reg.clearSvc(c.id);
    expect(c.svcCompany).toBeUndefined();
  });
});
