import { generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { agentBalance, agentCloud, POINT_TIERS, Registry } from '../admin/registry';

const { privateKey } = generateKeyPairSync('ed25519');
const PRIV = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mizan-points-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('sales points (نقاط البيع المعتمدة)', () => {
  it('a point is an agent flagged point, with dollar packages and the 1500$ mixed offer', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const p = r.addAgent({ name: 'نقطة الشام', point: true });
    expect(p.point).toBe(true);
    // عرض 1500$: 16 كمبيوتر دائم + 10 جوال دائم (جوال بس) + 5 عن بعد دائم
    r.addPointPackage(p.id, 'pt-offer1500');
    const b = agentBalance(r.agent(p.id));
    expect(b.lifetime.total).toBe(16);
    expect(b.lifetimePhone.total).toBe(10);
    expect(agentCloud(r.agent(p.id)).plans.lifetime.total).toBe(5);
    const offer = POINT_TIERS.find((t) => t.id === 'pt-offer1500')!;
    expect(Math.round(offer.items.reduce((s, x) => s + x.price, 0) * 100) / 100).toBe(1500);
    const paid = r.agent(p.id).packages.reduce((s, x) => s + x.price, 0);
    expect(Math.round(paid * 100) / 100).toBe(
      Math.round(offer.items.filter((x) => !x.cloud).reduce((s, x) => s + x.price, 0) * 100) / 100,
    );
    expect(r.agent(p.id).packages.every((x) => x.currency === 'USD')).toBe(true);
    // باقة فضّي كمبيوتر سنوي: 25 + 2 ببلاش بسعر 25 × 41.50
    r.addPointPackage(p.id, 'pt-pc-p25-a');
    expect(agentBalance(r.agent(p.id)).annual.total).toBe(27);
    expect(r.agent(p.id).packages.find((x) => x.tier === 'pt-pc-p25-a')!.price).toBe(1037.5);
    // الوكيل العادي ما بياخد باقات نقاط
    const ag = r.addAgent({ name: 'وكيل عادي' });
    expect(() => r.addPointPackage(ag.id, 'pt-offer1500')).toThrow();
    expect(() => r.addPointPackage(p.id, 'pt-xxx')).toThrow();
    expect(POINT_TIERS.length).toBe(1 + 3 * 4 * 2);
  });
});

describe('convert agent <-> sales point', () => {
  it('keeps balance and flips the flag', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل' });
    expect(() => r.addPointPackage(a.id, 'pt-offer1500')).toThrow();
    r.updateAgent(a.id, { point: true });
    expect(r.agent(a.id).point).toBe(true);
    r.addPointPackage(a.id, 'pt-offer1500');
    r.updateAgent(a.id, { point: false });
    expect(r.agent(a.id).point).toBeUndefined();
    expect(agentBalance(r.agent(a.id)).lifetime.total).toBe(16);
  });
});

describe('agent gives codes to its own sales point', () => {
  it('moves balance from the agent, never more than available', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل' });
    r.addPackage(a.id, { count: 10, price: 0, kind: 'annual' });
    r.addCloud(a.id, 3, undefined, 'annual');
    const pt = r.addAgent({ name: 'نقطتي', point: true, parentId: a.id });
    expect(r.agent(pt.id).parentId).toBe(a.id);
    r.grantToPoint(a.id, pt.id, { count: 4, kind: 'annual' });
    expect(agentBalance(r.agent(a.id)).annual.left).toBe(6);
    expect(agentBalance(r.agent(pt.id)).annual.left).toBe(4);
    expect(() => r.grantToPoint(a.id, pt.id, { count: 7, kind: 'annual' })).toThrow();
    expect(() => r.grantToPoint(a.id, pt.id, { count: 1, kind: 'lifetime' })).toThrow();
    r.grantToPoint(a.id, pt.id, { count: 2, cloud: true, plan: 'annual' });
    expect(agentCloud(r.agent(a.id)).plans.annual.left).toBe(1);
    expect(agentCloud(r.agent(pt.id)).plans.annual.left).toBe(2);
    expect(() => r.grantToPoint(a.id, pt.id, { count: 2, cloud: true, plan: 'annual' })).toThrow();
    // نقطة مش تابعة، ونقطة ما بتعطي نقاط، وفك الربط
    const other = r.addAgent({ name: 'نقطة تانية', point: true });
    expect(() => r.grantToPoint(a.id, other.id, { count: 1, kind: 'annual' })).toThrow();
    expect(() => r.grantToPoint(pt.id, other.id, { count: 1, kind: 'annual' })).toThrow();
    expect(() => r.addAgent({ name: 'وكيل تابع', parentId: a.id })).toThrow();
    r.updateAgent(pt.id, { parentId: null });
    expect(() => r.grantToPoint(a.id, pt.id, { count: 1, kind: 'annual' })).toThrow();
  });
});
