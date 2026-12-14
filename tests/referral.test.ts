import { generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Registry } from '../admin/registry';
import { normalizeRefCode, refCodeOf, REF_BONUS_DAYS, REF_FRIEND_DAYS } from '../src/license/referral';
import { parseLicense, parseFeed } from '../src/license/license';

// «جيب جارك»: الزبون القديم بياخد شهر لما صاحبو يشترك بكودو، والجديد أسبوعين زيادة
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const PRIV = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const PUB = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const A = '1A2B-3C4D-5E6F-7A8B';
const B = '1111-2222-3333-4444';
const C = '5555-6666-7777-8888';
const DAY = 86_400_000;
const days = (from: string | null | undefined, to: string | null | undefined) => Math.round((new Date(to!).getTime() - new Date(from!).getTime()) / DAY);

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wazn-ref-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('referral codes', () => {
  it('code is 6 chars, stable, and forgiving when typed', () => {
    const code = refCodeOf('abc');
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(refCodeOf('abc')).toBe(code);
    expect(refCodeOf('abd')).not.toBe(code);
    expect(normalizeRefCode(` ${code.slice(0, 3).toLowerCase()}-${code.slice(3)} `)).toBe(code);
    expect(normalizeRefCode('ABC')).toBe('');
    expect(normalizeRefCode('ABCDE0')).toBe(''); // 0 مش من الحروف
  });
});

describe('bring a neighbour', () => {
  it('trial with a code, then paying: owner +30 days, friend +14, feed counts refs', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const owner = r.add({ name: 'أبو علي', machineId: A, plan: 'annual' });
    const before = owner.expiresAt;
    expect(r.addReferral(refCodeOf(owner.id), [B])).toBe('أبو علي');
    r.selfTrial([B]);
    expect(r.find(owner.id).refs).toBeUndefined(); // التجربة لحالها ما بتعطي شي
    const friend = r.add({ name: 'أبو حسن', machineId: B, plan: 'annual' });
    const o = r.find(owner.id);
    expect(o.refs).toBe(1);
    expect(days(before, o.expiresAt)).toBe(REF_BONUS_DAYS);
    expect(parseLicense(o.key, PUB)!.expiresAt).toBe(o.expiresAt);
    expect(days(friend.issuedAt, r.find(friend.id).expiresAt)).toBe(365 + REF_FRIEND_DAYS);
    // المكافأة مرة وحدة بس
    r.extend(friend.id, 'annual');
    expect(r.find(owner.id).refs).toBe(1);
    const feed = parseFeed(r.buildFeed().text, PUB)!;
    expect(feed.entries[owner.id]!.refs).toBe(1);
    expect(feed.entries[friend.id]!.refs).toBeUndefined();
  });

  it('lifetime owner gets a month of remote connection; card redeem also rewards', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const owner = r.add({ name: 'دائم', machineId: A, plan: 'lifetime' });
    const card = r.createCard({ name: 'جديد', plan: 'annual' });
    r.addReferral(refCodeOf(owner.id), [C]);
    r.redeem(card.code, [C]);
    const o = r.find(owner.id);
    expect(o.expiresAt).toBeNull();
    expect(o.cloud).toBe(true);
    expect(days(new Date().toISOString(), o.cloudUntil)).toBe(REF_BONUS_DAYS);
    expect(o.refs).toBe(1);
  });

  it('refuses own code, unknown codes, trials as owners; ignores devices that already pay', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const owner = r.add({ name: 'أبو علي', machineId: A, plan: 'annual' });
    expect(() => r.addReferral(refCodeOf(owner.id), [A])).toThrow(/تبعك/);
    expect(() => r.addReferral('ZZZZZZ', [B])).toThrow(/مش موجود/);
    expect(() => r.addReferral('xx', [B])).toThrow(/غلط/);
    const t = r.selfTrial([C]);
    expect(() => r.addReferral(refCodeOf(t.id), [B])).toThrow(/مش موجود/);
    r.add({ name: 'قديم', machineId: B, plan: 'annual' });
    expect(r.addReferral(refCodeOf(owner.id), [B])).toBeUndefined();
    expect(r.find(owner.id).refs).toBeUndefined();
  });

  it('agent converting a trial to paid (extend) rewards too', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const owner = r.add({ name: 'أبو علي', machineId: A, plan: 'monthly' });
    r.addReferral(refCodeOf(owner.id), [B]);
    const t = r.selfTrial([B]);
    r.extend(t.id, 'annual');
    expect(r.find(owner.id).refs).toBe(1);
  });
});
