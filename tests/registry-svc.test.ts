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

describe('registry: agent opens وزن سحابي from his own codes', () => {
  it('annual costs an annual code, lifetime a lifetime code, only own customers, undo refunds', async () => {
    const { agentBalance } = await import('../admin/registry-core');
    const reg = new RegistryCore({ customers: [], agents: [] }, key);
    const a = reg.addAgent({ name: 'وكيل', packages: 1 });
    const other = reg.addAgent({ name: 'وكيل 2', packages: 1 });
    const c = reg.add({ name: 'زبون', machineId: A, plan: 'annual', agentId: a.id });
    const foreign = reg.add({ name: 'غريب', machineId: B, plan: 'annual', agentId: other.id });
    const used = () => agentBalance(reg.agent(a.id)).used;
    const u0 = used();
    expect(() => reg.agentSetSvc(a.id, foreign.id, 'annual', 'x-co')).toThrow(/زباينك/);
    expect(() => reg.agentSetSvc(a.id, c.id, 'monthly', 'x-co')).toThrow(/سنوي أو دائم/);
    const r = reg.agentSetSvc(a.id, c.id, 'annual', 'agent-co');
    expect(r.first).toBe(true);
    expect(used()).toBe(u0 + 1);
    reg.undoAgentSvc(a.id, c.id, true);
    expect(used()).toBe(u0);
    expect(reg.find(c.id).svcCompany).toBeUndefined();
    // الدائم بدو كود دائم: الوكيل ما عندو
    expect(() => reg.agentSetSvc(a.id, c.id, 'lifetime', 'agent-co')).toThrow(/خلص/);
    expect(reg.find(c.id).svcCompany).toBeUndefined();
  });
});
