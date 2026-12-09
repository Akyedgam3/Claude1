import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RegistryCore } from '../admin/registry-core';

const key = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const A = '1A2B-3C4D-5E6F-7A8B';
const B = 'AAAA-BBBB-CCCC-DDDD';
const C = 'CCCC-1111-2222-3333';
const D = 'DDDD-4444-5555-6666';
const E = 'EEEE-7777-8888-9999';

describe('registry: login accounts (اسم مستخدم + كلمة سر بدل البصمة والكود)', () => {
  it('sets an account, unique username, and the same device gets its key back', () => {
    const reg = new RegistryCore({ customers: [], agents: [] }, key);
    const c = reg.add({ name: 'محل أ', machineId: A, plan: 'annual' });
    const d = reg.add({ name: 'محل ب', machineId: B, plan: 'annual' });
    reg.setAccount(c.id, 'Shop.A', 'h', 's');
    expect(reg.find(c.id).account?.username).toBe('shop.a');
    expect(() => reg.setAccount(d.id, 'shop.a', 'h', 's')).toThrow(/مستعمل/);
    expect(() => reg.setAccount(d.id, 'x', 'h', 's')).toThrow(/3–30/);
    expect(reg.loginAccount('SHOP.A', [A]).id).toBe(c.id);
    expect(() => reg.loginAccount('nobody', [A])).toThrow(/غلط/);
  });

  it('a new device takes over the license (old one is cancelled), account follows, limited to 3 moves per 30 days', () => {
    const reg = new RegistryCore({ customers: [], agents: [] }, key);
    const c = reg.add({ name: 'محل', machineId: A, plan: 'annual' });
    reg.setAccount(c.id, 'shop', 'h', 's');
    const code = c.code;
    const n1 = reg.loginAccount('shop', [B]);
    expect(n1.machineId).toBe(B);
    expect(reg.find(c.id).status).toBe('revoked');
    expect(n1.account?.username).toBe('shop');
    expect(n1.code).toBe(code);
    const n2 = reg.loginAccount('shop', [C]);
    const n3 = reg.loginAccount('shop', [D]);
    expect(n3.machineId).toBe(D);
    expect(n2.status).toBe('revoked');
    expect(() => reg.loginAccount('shop', [E])).toThrow(/كتير/);
    // الجهاز الحالي بيدخل عادي
    expect(reg.loginAccount('shop', [D]).id).toBe(n3.id);
  });

  it('a "+ phone" license activates the phone with the same account, and moves it', () => {
    const reg = new RegistryCore({ customers: [], agents: [] }, key);
    const c = reg.add({ name: 'محل', machineId: A, plan: 'annual', mobile: true });
    reg.setAccount(c.id, 'shop', 'h', 's');
    const ph = reg.loginAccount('shop', [B], 'mobile');
    expect(ph.phoneOf).toBe(c.id);
    expect(reg.loginAccount('shop', [A]).id).toBe(c.id);
    const ph2 = reg.loginAccount('shop', [C], 'mobile');
    expect(ph2.machineId).toBe(C);
    expect(reg.find(ph.id).status).toBe('revoked');
    expect(reg.find(c.id).status).toBe('active');
  });

  it('revoked license and agents: agent can only manage own customers', () => {
    const reg = new RegistryCore({ customers: [], agents: [] }, key);
    const ag = reg.addAgent({ name: 'وكيل', packages: 2 });
    const c = reg.add({ name: 'زبون', machineId: A, plan: 'annual', agentId: ag.id });
    const other = reg.add({ name: 'تاني', machineId: B, plan: 'annual' });
    expect(() => reg.setAccount(other.id, 'xxx', 'h', 's', ag.id)).toThrow(/مش إلك/);
    reg.setAccount(c.id, 'zzz', 'h', 's', ag.id);
    reg.setStatus(c.id, 'revoked');
    expect(() => reg.loginAccount('zzz', [A])).toThrow(/غلط/);
    reg.removeAccount(c.id, ag.id);
    expect(reg.find(c.id).account).toBeUndefined();
  });
});
