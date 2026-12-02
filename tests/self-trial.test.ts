import { generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Registry } from '../admin/registry';
import { parseLicense } from '../src/license/license';
import { LicenseManager } from '../src/license/manager';
import { SELF_TRIAL_NAME } from '../src/license/format';

// «جرّب 7 أيام» من البرنامج: مرة وحدة لكل جهاز، وأرقام البيع (فريقنا + الوكلاء) من اللوحة
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const PRIV = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const PUB = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const M1 = '1A2B-3C4D-5E6F-7A8B';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wazn-trial-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('self trial', () => {
  it('7 days once per device; asking again returns the same trial; a licensed device is refused', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const c = r.selfTrial([M1.toLowerCase(), 'xx']);
    expect(c.trial).toBe(true);
    expect(c.name).toBe(SELF_TRIAL_NAME);
    const p = parseLicense(c.key, PUB)!;
    expect(p.machineId).toBe(M1);
    const days = (new Date(p.expiresAt!).getTime() - new Date(p.issuedAt).getTime()) / 86_400_000;
    expect(Math.round(days)).toBe(7);
    expect(r.selfTrial([M1]).id).toBe(c.id);
    expect(r.customers.filter((x) => x.trial)).toHaveLength(1);
    r.add({ name: 'محل', machineId: '1111-2222-3333-4444', plan: 'annual' });
    expect(() => r.selfTrial(['1111-2222-3333-4444'])).toThrow(/مفعّل/);
    expect(() => r.selfTrial(['bad'])).toThrow(/بصمة/);
  });

  it('sales contacts = our team + active agents with a phone', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    r.addAgent({ name: 'زاجل', phone: '0999 111 222', city: 'إدلب' });
    r.addAgent({ name: 'بلا رقم' });
    const off = r.addAgent({ name: 'موقوف', phone: '0999 000 000' });
    r.updateAgent(off.id, { active: false });
    const c = r.salesContacts();
    expect(c.team.length).toBeGreaterThan(0);
    expect(c.agents.map((a) => a.name)).toContain('زاجل');
    expect(c.agents.map((a) => a.name)).not.toContain('بلا رقم');
    expect(c.agents.map((a) => a.name)).not.toContain('موقوف');
    expect(c.agents.find((a) => a.name === 'زاجل')?.city).toBe('إدلب');
  });

  it('the app marks a self trial and shows its days', async () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: { body?: string }) => {
      if (String(url).endsWith('/api/trial')) {
        const b = JSON.parse(init!.body!) as { machineIds: string[] };
        return new Response(JSON.stringify({ key: r.selfTrial(b.machineIds).key }), { status: 200 });
      }
      if (String(url).endsWith('/api/contacts')) return new Response(JSON.stringify(r.salesContacts()), { status: 200 });
      return new Response('', { status: 404 });
    }) as typeof fetch;
    try {
      const m = new LicenseManager({ dataDir: dir, publicKey: PUB, feedUrls: [], redeemUrls: ['https://panel.test/api/redeem'], machineId: M1 });
      expect(m.status().reason).toBe('none');
      const s = await m.startTrial();
      expect(s.locked).toBe(false);
      expect(s.trial).toBe(true);
      expect(s.daysLeft).toBe(7);
      const c = await m.contacts(true);
      expect(c?.team.length).toBeGreaterThan(0);
      // بدون نت: آخر نسخة محفوظة
      globalThis.fetch = (async () => { throw new Error('offline'); }) as typeof fetch;
      expect((await m.contacts(true))?.team.length).toBeGreaterThan(0);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('a buyer after a self trial: the agent card or the fingerprint makes a real customer and ends the trial', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل', phone: '0999' });
    r.addPackage(a.id, { tier: 'p25' });
    // بالكرت (كود 16 حرف)
    r.selfTrial([M1]);
    const card = r.createCard({ name: 'محل الشوكولا', plan: 'annual', agentId: a.id });
    const c = r.redeem(card.code, [M1]);
    expect(c.name).toBe('محل الشوكولا');
    expect(c.trial).toBeUndefined();
    expect(c.agentId).toBe(a.id);
    expect(parseLicense(c.key, PUB)!.customer).toBe('محل الشوكولا');
    expect(r.customers.find((x) => x.name === SELF_TRIAL_NAME && x.machineId === M1)!.status).toBe('revoked');
    // بالبصمة
    const M2 = '2222-3333-4444-5555';
    r.selfTrial([M2]);
    const d = r.add({ name: 'محل تاني', machineId: M2, plan: 'annual', agentId: a.id });
    expect(d.trial).toBeUndefined();
    expect(r.customers.find((x) => x.name === SELF_TRIAL_NAME && x.machineId === M2)!.status).toBe('revoked');
    // ورجع طلب التجربة على نفس الجهاز: مرفوض (مش تجربة جديدة)
    expect(() => r.selfTrial([M2])).toThrow();
  });

  it('a self trial the owner extends to lifetime in the panel shows as lifetime, not «تجربة» (same key, the feed changes it)', async () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const t = r.selfTrial([M1]);
    const feed = () => r.buildFeed().text;
    const m = new LicenseManager({ dataDir: dir, publicKey: PUB, feedUrls: ['https://feed.test/feed.txt'], machineId: M1, fetcher: async () => feed() });
    m.activate(t.key);
    await m.refresh();
    expect(m.status().trial).toBe(true);
    r.extend(t.id, 'lifetime');
    expect(r.customers.find((x) => x.id === t.id)!.name).not.toBe(SELF_TRIAL_NAME);
    await m.refresh();
    const s = m.status();
    expect(s.locked).toBe(false);
    expect(s.trial).toBeUndefined();
    expect(s.planName).toBe('شراء دائم');
    expect(s.expiresAt).toBeNull();
  });

  it('the customer writes his name before the trial: the panel shows it, the key still says «نسخة تجريبية», and after buying the key has his name', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const t = r.selfTrial([M1], 'desktop', { name: 'محل أبو أحمد', phone: '0999 123 456' });
    expect(t.name).toBe('محل أبو أحمد');
    expect(t.phone).toBe('0999 123 456');
    expect(parseLicense(t.key, PUB)!.customer).toBe(SELF_TRIAL_NAME);
    const c = r.extend(t.id, 'annual');
    expect(c.name).toBe('محل أبو أحمد');
    expect(parseLicense(c.key, PUB)!.customer).toBe('محل أبو أحمد');
  });
});
