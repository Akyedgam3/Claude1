import crypto from 'node:crypto';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RegistryCore } from '../admin/registry-core';
import { parseFeed } from '../src/license/format';
import { checkLicense } from '../src/license/license';
import { liteBlocked, setLiteNav } from '../src/renderer/src/nav';

const key = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const pub = () => crypto.createPublicKey(key).export({ type: 'spki', format: 'pem' }).toString();
const feedOf = (reg: RegistryCore) => parseFeed(reg.buildFeed().text, pub())!;

describe('«وزن المبسّط» (lite edition)', () => {
  it('panel flag reaches the signed feed, the phone key follows its computer, upgrade removes it', () => {
    const reg = new RegistryCore({ customers: [], agents: [] }, key);
    const pc = reg.add({ name: 'دكانة', machineId: '1A2B-3C4D-5E6F-7A8B', plan: 'annual', mobile: true });
    const phone = reg.addPhone(pc.id, 'AAAA-BBBB-CCCC-DDDD');
    expect(feedOf(reg).entries[pc.id]?.lite).toBeUndefined();
    reg.setLite(pc.id, true);
    expect(feedOf(reg).entries[pc.id]?.lite).toBe(true);
    expect(feedOf(reg).entries[phone.id]?.lite).toBe(true);
    expect(() => reg.setLite(phone.id, true)).toThrow();
    reg.setLite(pc.id, false);
    expect(feedOf(reg).entries[pc.id]?.lite).toBeUndefined();
    expect(feedOf(reg).entries[phone.id]?.lite).toBeUndefined();
  });

  it('a lite code makes a lite license; a full code on it upgrades', () => {
    const reg = new RegistryCore({ customers: [], agents: [] }, key);
    const card = reg.createCard({ name: 'بقالية', plan: 'annual', lite: true });
    const c = reg.redeem(card.code, ['1111-2222-3333-4444']);
    expect(c.lite).toBe(true);
    const full = reg.createCard({ name: 'بقالية', plan: 'annual' });
    const again = reg.redeem(full.code, ['1111-2222-3333-4444']);
    expect(again.id).toBe(c.id);
    expect(again.lite).toBeUndefined();
    // كود مبسّط ما بينزّل رخصة كاملة
    const lite2 = reg.createCard({ name: 'بقالية', plan: 'annual', lite: true });
    expect(reg.redeem(lite2.code, ['1111-2222-3333-4444']).lite).toBeUndefined();
  });

  it('the program reads lite from the feed', () => {
    const reg = new RegistryCore({ customers: [], agents: [] }, key);
    const c = reg.add({ name: 'محل', machineId: '1A2B-3C4D-5E6F-7A8B', plan: 'annual' });
    reg.setLite(c.id, true);
    const check = checkLicense(c.key, pub(), { machineId: '1A2B-3C4D-5E6F-7A8B', feed: feedOf(reg) });
    expect(check.status).toBe('valid');
    expect(check.status === 'valid' && check.lite).toBe(true);
  });

  it('only the quick screens open in lite mode', () => {
    setLiteNav(true);
    for (const k of ['dashboard', 'pos', 'sale', 'sale_return', 'debts', 'parties', 'cashbox', 'items', 'invoices', 'invoice']) expect(liteBlocked(k)).toBe(false);
    for (const k of ['journal', 'accounts', 'production', 'management', 'stock', 'partners']) expect(liteBlocked(k)).toBe(true);
    setLiteNav(false);
    expect(liteBlocked('journal')).toBe(false);
  });
});
