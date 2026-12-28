import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { agentApi, agentBalance, agentLite, RegistryCore } from '../admin/registry-core';

const key = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');

// طلب صاحب المشروع: رصيد «ربط الموقع» ورصيد «المبسّط» للوكلاء (متل رصيد «عن بعد»)
describe('agent balances for site link (API) and lite', () => {
  it('site link: the agent opens it from their balance, longer covers shorter, empty refuses', () => {
    const r = new RegistryCore({ customers: [], agents: [] }, key);
    const a = r.addAgent({ name: 'وكيل', packages: 1 });
    const c = r.add({ name: 'محل', machineId: '1A2B-3C4D-5E6F-7A8B', plan: 'annual', agentId: a.id });
    expect(() => r.agentSetApi(a.id, c.id, 'monthly')).toThrow(/ربط الموقع/);
    r.addSvc(a.id, 'api', 2, 'هدية', 'annual');
    r.agentSetApi(a.id, c.id, 'monthly');
    expect(r.find(c.id).apiPlan).toBe('monthly');
    expect(agentApi(r.agent(a.id)).plans.annual.left).toBe(1);
    expect(() => r.addSvc(a.id, 'api', -5, '', 'annual')).toThrow();
    r.addSvc(a.id, 'api', -1, '', 'annual');
    expect(agentApi(r.agent(a.id)).left).toBe(0);
  });

  it('lite: issue and renew come from the lite balance, not the full licenses; voided code gives it back', () => {
    const r = new RegistryCore({ customers: [], agents: [] }, key);
    const a = r.addAgent({ name: 'وكيل', packages: 1 });
    const full = agentBalance(r.agent(a.id)).left;
    expect(() => r.createCard({ plan: 'annual', agentId: a.id, lite: true })).toThrow(/المبسّط/);
    r.addSvc(a.id, 'lite', 3, '', 'lifetime');
    const c = r.add({ name: 'دكانة', machineId: '1A2B-3C4D-5E6F-7A8B', plan: 'annual', agentId: a.id, lite: true });
    expect(r.find(c.id).lite).toBe(true);
    r.extend(c.id, 'annual');
    const card = r.createCard({ plan: 'monthly', agentId: a.id, lite: true });
    expect(card.lite).toBe(true);
    expect(agentLite(r.agent(a.id)).plans.lifetime.left).toBe(0);
    expect(agentBalance(r.agent(a.id)).left).toBe(full);
    r.voidCard(card.id);
    expect(agentLite(r.agent(a.id)).plans.lifetime.left).toBe(1);
    expect(() => r.createCard({ plan: 'annual', agentId: a.id, lite: true, mobile: true })).toThrow();
  });
});
