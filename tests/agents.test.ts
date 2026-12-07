import { generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { agentBalance, agentCloud, normalizeShortCode, Registry } from '../admin/registry';
import { compareVersions, parseFeed, parseLicense, updateFor } from '../src/license/license';
import { LicenseManager } from '../src/license/manager';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const PRIV = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const PUB = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const M1 = '1A2B-3C4D-5E6F-7A8B';
const M2 = '1111-2222-3333-4444';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mizan-agents-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('premium agent (flex + remote)', () => {
  it('flex codes activate monthly, annual or lifetime; remote activations come with the plan and the owner can add any number', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل مميز' });
    r.addPackage(a.id, { tier: 'p25' });
    expect(agentBalance(r.agent(a.id)).flex).toMatchObject({ total: 25, left: 25 });
    expect(agentCloud(r.agent(a.id))).toMatchObject({ total: 25, left: 25 });
    const m = r.add({ name: 'شهري', machineId: M1, plan: 'monthly', agentId: a.id });
    expect(m.plan).toBe('monthly');
    const y = r.add({ name: 'سنوي', machineId: M2, plan: 'annual', agentId: a.id });
    expect(y.plan).toBe('annual');
    const card = r.createCard({ plan: 'lifetime', agentId: a.id });
    expect(card.plan).toBe('lifetime');
    r.extend(m.id, 'monthly');
    expect(agentBalance(r.agent(a.id)).flex).toMatchObject({ used: 4, left: 21 });
    // الاتصال عن بعد من رصيد الوكيل
    r.agentSetCloud(a.id, m.id, 'lifetime'); // رصيد الوكيل المميز القديم = دائم
    expect(() => r.agentSetCloud(a.id, m.id, 'lifetime')).toThrow(/أصلاً/); // مفتوح دائم: ما بينخصم مرة تانية
    expect(r.find(m.id).cloud).toBe(true);
    expect(agentCloud(r.agent(a.id)).left).toBe(24);
    r.addCloud(a.id, 10, 'هدية');
    expect(agentCloud(r.agent(a.id)).left).toBe(34);
    expect(() => r.addCloud(a.id, -100)).toThrow();
    r.addCloud(a.id, -34);
    expect(() => r.agentSetCloud(a.id, y.id, 'lifetime')).toThrow(/خلص/);
    // وكيل عادي (رصيد سنوي) بيفعّل شهري كمان من 2.0.20: السنوي بيغطي الأقصر
    const b = r.addAgent({ name: 'وكيل عادي', packages: 1 });
    expect(r.add({ name: 'x', machineId: '9999-8888-7777-6666', plan: 'monthly', agentId: b.id }).plan).toBe('monthly');
    expect(agentBalance(r.agent(b.id)).annual.left).toBe(9);
    expect(() => r.agentSetCloud(b.id, m.id, 'lifetime')).toThrow(/زباينك/);
  });
  it('annual uses its own balance first, and falls back to flex when it runs out (or when the agent picks flex)', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل', packages: 1 });
    r.addPackage(a.id, { tier: 'p25' });
    r.add({ name: 'أ', machineId: M1, plan: 'annual', agentId: a.id });
    expect(agentBalance(r.agent(a.id))).toMatchObject({ annual: { used: 1 }, flex: { used: 0 } });
    r.add({ name: 'ب', machineId: M2, plan: 'annual', agentId: a.id, flex: true });
    expect(agentBalance(r.agent(a.id))).toMatchObject({ annual: { used: 1 }, flex: { used: 1 } });
  });
});

describe('agents', () => {
  it('an annual customer can switch to lifetime from the lifetime balance', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل', packages: 1 });
    const c = r.add({ name: 'زبون', machineId: M1, plan: 'annual', agentId: a.id });
    expect(() => r.extend(c.id, 'lifetime')).toThrow(/الدائم/);
    r.addPackage(a.id, { tier: 'l10' });
    const up = r.extend(c.id, 'lifetime');
    expect(up.plan).toBe('lifetime');
    expect(up.expiresAt).toBeNull();
    expect(parseLicense(up.key, PUB)?.expiresAt ?? null).toBeNull();
    expect(agentBalance(r.agent(a.id))).toMatchObject({ annual: { used: 1 }, lifetime: { used: 1, left: 9 } });
    expect(() => r.extend(c.id, 'annual')).toThrow(/دائم/);
    // المدير بيقدر يمدد بدون خصم من الوكيل
    const c2 = r.add({ name: 'زبون 2', machineId: M2, plan: 'annual', agentId: a.id });
    r.extend(c2.id, 'lifetime', { free: true });
    expect(agentBalance(r.agent(a.id)).lifetime.used).toBe(1);
  });
  it('the owner can reduce an agent balance, never below what is used', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل', packages: 1 });
    r.addPackage(a.id, { tier: 'l10' });
    r.add({ name: 'زبون', machineId: M1, plan: 'annual', agentId: a.id });
    r.deductPackage(a.id, { kind: 'annual', count: 4, note: 'غلطة' });
    expect(agentBalance(r.agent(a.id))).toMatchObject({ annual: { total: 6, used: 1, left: 5 }, lifetime: { left: 10 } });
    expect(() => r.deductPackage(a.id, { kind: 'annual', count: 6 })).toThrow();
    expect(() => r.deductPackage(a.id, { kind: 'lifetime', mobile: true, count: 1 })).toThrow();
    r.deductPackage(a.id, { kind: 'lifetime', count: 10 });
    expect(agentBalance(r.agent(a.id)).lifetime.left).toBe(0);
  });
  it('a package adds 10 licenses and every activation uses one', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'أبو خالد — حلب', phone: '+963 911 111 111', packages: 1 });
    expect(agentBalance(a)).toMatchObject({ total: 10, used: 0, left: 10, annual: { left: 10 }, lifetime: { total: 0 } });
    expect(a.packages[0]).toMatchObject({ count: 10, price: 12_250, kind: 'annual', currency: 'SYP' });
    const c = r.add({ name: 'ماركت النور', machineId: M1, plan: 'annual', agentId: a.id });
    expect(c.plan).toBe('annual');
    expect(c.devices).toBe(2);
    expect(c.agentId).toBe(a.id);
    expect(parseLicense(c.key, PUB)?.machineId).toBe(M1);
    expect(agentBalance(r.agent(a.id)).left).toBe(9);
    // التجديد كمان بينخصم، وبأي مدة (شهر هون، من الرصيد السنوي)
    const renewed = r.extend(c.id, 'monthly');
    expect(renewed.plan).toBe('monthly');
    expect(renewed.expiresAt).not.toBeNull();
    expect(agentBalance(r.agent(a.id))).toMatchObject({ total: 10, used: 2, left: 8 });
    // بيضل محفوظ بعد إعادة التحميل
    const again = new Registry(path.join(dir, 'registry.json'), PRIV);
    expect(agentBalance(again.agent(a.id)).left).toBe(8);
    expect(again.customers[0]!.agentId).toBe(a.id);
  });

  it('sells permanent keys from the permanent balance only', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل دائم' });
    expect(() => r.add({ name: 'زبون', machineId: M1, plan: 'lifetime', agentId: a.id })).toThrow(/خلص.*الدائم/);
    r.addPackage(a.id, { tier: 'l25' });
    expect(agentBalance(r.agent(a.id))).toMatchObject({ annual: { total: 0 }, lifetime: { total: 25, left: 25 } });
    expect(r.agent(a.id).packages[0]).toMatchObject({ count: 25, price: 37_250, kind: 'lifetime', tier: 'l25' });
    // ما في رصيد سنوي: الدائم بيغطي السنوي و6 و3 أشهر والشهري (من 2.0.20)
    const y = r.add({ name: 'زبون سنوي', machineId: '1111-2222-3333-4444', plan: 'semiannual', agentId: a.id });
    expect(y.plan).toBe('semiannual');
    expect(agentBalance(r.agent(a.id)).lifetime.left).toBe(24);
    const c = r.add({ name: 'زبون', machineId: M1, plan: 'lifetime', agentId: a.id });
    expect(c.plan).toBe('lifetime');
    expect(c.expiresAt).toBeNull();
    expect(agentBalance(r.agent(a.id)).lifetime.left).toBe(23);
    expect(() => r.extend(c.id, 'annual')).toThrow(/دائم/);
    expect(() => r.addPackage(a.id, { tier: 'x' })).toThrow(/خطة/);
  });

  it('computer + phone licenses: one unit, a free phone key that renews with the computer', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل الجوال' });
    r.addPackage(a.id, { tier: 'a10m' });
    expect(agentBalance(r.agent(a.id))).toMatchObject({ annual: { total: 0 }, annualMobile: { total: 10, left: 10 } });
    // رصيد «+ جوال» ما بينصرف على رخصة كمبيوتر بس، والعكس
    expect(() => r.add({ name: 'زبون', machineId: M1, plan: 'annual', agentId: a.id })).toThrow(/خلص.*السنوي/);
    const pc = r.add({ name: 'محل الجوالات', machineId: M1, plan: 'annual', agentId: a.id, mobile: true });
    expect(pc.mobile).toBe(true);
    const phone = r.addPhone(pc.id, M2);
    expect(phone).toMatchObject({ phoneOf: pc.id, plan: 'annual', expiresAt: pc.expiresAt, agentId: a.id });
    expect(parseLicense(phone.key, PUB)?.machineId).toBe(M2);
    expect(agentBalance(r.agent(a.id)).annualMobile.left).toBe(9);
    expect(() => r.addPhone(pc.id, '9999-9999-9999-9999')).toThrow(/من قبل/);
    expect(() => r.extend(phone.id, 'annual')).toThrow(/الكمبيوتر/);
    // تجديد الكمبيوتر بيجدد الجوال كمان
    const renewed = r.extend(pc.id, 'annual');
    expect(r.find(phone.id).expiresAt).toBe(renewed.expiresAt);
    expect(agentBalance(r.agent(a.id)).annualMobile.left).toBe(8);
    // رخصة كمبيوتر بس ما إلها جوال
    r.addPackage(a.id, { tier: 'a10' });
    const only = r.add({ name: 'ماركت', machineId: '5555-6666-7777-8888', plan: 'annual', agentId: a.id });
    expect(() => r.addPhone(only.id, '1212-3434-5656-7878')).toThrow(/بس/);
  });

  it('phone-only packages: their own balance for phone codes and phone activations, and never for a computer', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل جوالات' });
    r.addPackage(a.id, { tier: 'a10p' });
    expect(agentBalance(r.agent(a.id))).toMatchObject({ annual: { total: 0 }, annualPhone: { total: 10, left: 10 } });
    // كمبيوتر ما بياخد من رصيد الجوال
    expect(() => r.add({ name: 'ماركت', machineId: M1, plan: 'annual', agentId: a.id })).toThrow(/خلص/);
    expect(() => r.createCard({ plan: 'annual', agentId: a.id, only: 'pc' })).toThrow(/خلص/);
    // جوال بالبصمة وكود جوال بس
    const ph = r.add({ name: 'جوال', machineId: M1, plan: 'quarterly', agentId: a.id, onPhone: true });
    expect(ph.onPhone).toBe(true);
    r.createCard({ plan: 'annual', agentId: a.id, only: 'mobile' });
    expect(agentBalance(r.agent(a.id)).annualPhone.left).toBe(8);
    // التجديد كمان من رصيد الجوال
    r.extend(ph.id, 'annual');
    expect(agentBalance(r.agent(a.id)).annualPhone.left).toBe(7);
    // رصيد «جوال بس» أول، وبعدين العادي
    r.addPackage(a.id, { tier: 'a10' });
    r.createCard({ plan: 'annual', agentId: a.id, only: 'mobile' });
    expect(agentBalance(r.agent(a.id))).toMatchObject({ annualPhone: { left: 6 }, annual: { left: 10 } });
    // الدائم جوال بس + إنقاص
    r.addPackage(a.id, { tier: 'l10p' });
    expect(() => r.createCard({ plan: 'lifetime', agentId: a.id, only: 'pc' })).toThrow(/خلص/);
    r.deductPackage(a.id, { kind: 'lifetime', phone: true, count: 2 });
    expect(agentBalance(r.agent(a.id)).lifetimePhone.left).toBe(8);
  });

  it('short activation codes: per customer, and prepaid cards without a fingerprint', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل الأكواد' });
    r.addPackage(a.id, { tier: 'a10' });
    r.addPackage(a.id, { tier: 'l10m' });
    // كل زبون جديد إلو كود 16 حرف، بيرجّع مفتاحه لنفس جهازه بس
    const c = r.add({ name: 'زبون', machineId: M1, plan: 'annual', agentId: a.id });
    expect(c.code).toMatch(/^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$/);
    expect(r.redeem(c.code!.replace(/-/g, '').toLowerCase(), ['0000-0000-0000-0000', M1]).key).toBe(c.key);
    expect(() => r.redeem(c.code!, [M2])).toThrow(/جهاز تاني|غير بصمة هالجهاز/);
    expect(() => r.redeem('ABCD', [M1])).toThrow(/16/);
    // رخصة «+ جوال»: كود الكمبيوتر نفسه بيفعّل الجوال أول مرة، وبعدها الجوال والكمبيوتر بيرجعولهم مفاتيحهم
    r.addPackage(a.id, { tier: 'a10m' });
    const m = r.add({ name: 'محل جوال', machineId: '9A9A-9A9A-9A9A-9A9A', plan: 'annual', agentId: a.id, mobile: true });
    const ph = r.redeem(m.code!, ['1B1B-1B1B-1B1B-1B1B']);
    expect(ph.phoneOf).toBe(m.id);
    expect(r.redeem(m.code!, ['1B1B-1B1B-1B1B-1B1B']).id).toBe(ph.id);
    expect(r.redeem(ph.code!, ['9A9A-9A9A-9A9A-9A9A']).id).toBe(m.id);
    expect(() => r.redeem(m.code!, ['2C2C-2C2C-2C2C-2C2C'])).toThrow(/متفعّل من قبل/);
    // كرت «دائم + جوال»: الرصيد بينخصم هلق، وأول جهاز بياخده، والتاني بياخد مفتاح الجوال
    const card = r.createCard({ name: 'محل الكرت', plan: 'lifetime', mobile: true, agentId: a.id });
    expect(agentBalance(r.agent(a.id)).lifetimeMobile.left).toBe(9);
    const pc = r.redeem(card.code, [M2]);
    expect(parseLicense(pc.key, PUB)).toMatchObject({ machineId: M2, plan: 'lifetime', customer: 'محل الكرت' });
    expect(r.redeem(card.code, [M2]).id).toBe(pc.id); // إعادة التنصيب على نفس الجهاز
    expect(agentBalance(r.agent(a.id)).lifetimeMobile.left).toBe(9); // ما انخصم مرتين
    const phone = r.redeem(card.code, ['5555-6666-7777-8888']);
    expect(phone.phoneOf).toBe(pc.id);
    expect(() => r.redeem(card.code, ['9999-9999-9999-9999'])).toThrow(/انستعمل/);
    // كرت سنوي بس جهاز واحد، والإلغاء قبل الاستعمال بيرجّع الرصيد
    const spare = r.createCard({ plan: 'annual', agentId: a.id });
    expect(agentBalance(r.agent(a.id)).annual.left).toBe(8);
    r.voidCard(spare.id);
    expect(agentBalance(r.agent(a.id)).annual.left).toBe(9);
    expect(() => r.redeem(spare.code, [M2])).toThrow(/ملغى/);
    expect(() => r.voidCard(card.id)).toThrow(/انستعمل/);
    // الكرت بيضل شغّال حتى لو الوكيل انوقف بعد ما باعه
    const sold = r.createCard({ plan: 'annual', agentId: a.id });
    r.updateAgent(a.id, { active: false });
    expect(r.redeem(sold.code, ['1212-3434-5656-7878']).agentId).toBe(a.id);
    // كرت على جهاز إلو ترخيص سنوي: بيجدده بدل ما يرفض
    r.updateAgent(a.id, { active: true });
    const before = r.find(c.id).expiresAt!;
    const renewal = r.createCard({ plan: 'annual', agentId: a.id });
    const renewed = r.redeem(renewal.code, [M1]);
    expect(renewed.id).toBe(c.id);
    expect(new Date(renewed.expiresAt!).getTime()).toBeGreaterThan(new Date(before).getTime() + 300 * 86_400_000);
    expect(parseLicense(renewed.key, PUB)?.expiresAt).toBe(renewed.expiresAt);
    // والدائم ما بيحتاج تجديد
    const extra = r.createCard({ plan: 'annual', agentId: a.id });
    expect(() => r.redeem(extra.code, [M2])).toThrow(/دائم/);
    expect(normalizeShortCode(' abcd efgh jkmn pqrs ')).toBe('ABCD-EFGH-JKMN-PQRS');
    expect(normalizeShortCode('1A2B-3C4D-5E6F-7A8B')).toBeNull(); // البصمة مش كود
  });

  it('refuses activation when the balance is empty or the agent is stopped', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل', packages: 0 });
    expect(() => r.add({ name: 'زبون', machineId: M1, plan: 'annual', agentId: a.id })).toThrow(/رصيد/);
    r.addPackage(a.id, { count: 1, price: 6 });
    r.updateAgent(a.id, { active: false });
    expect(() => r.add({ name: 'زبون', machineId: M1, plan: 'annual', agentId: a.id })).toThrow(/موقوف/);
    r.updateAgent(a.id, { active: true });
    const c = r.add({ name: 'زبون', machineId: M1, plan: 'annual', agentId: a.id });
    expect(() => r.extend(c.id, 'annual')).toThrow(/رصيد/);
    // نفس الجهاز ما بياخد ترخيصين
    r.addPackage(a.id);
    expect(() => r.add({ name: 'زبون 2', machineId: M1, plan: 'annual', agentId: a.id })).toThrow(/ترخيص من قبل/);
    expect(r.add({ name: 'زبون 2', machineId: M2, plan: 'annual', agentId: a.id }).devices).toBe(2);
  });

  it('warns when a fingerprint already belongs to another customer', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    r.add({ name: 'زبون الرقة', machineId: M1, plan: 'annual' });
    expect(() => r.add({ name: 'زبون حماة', machineId: M1.toLowerCase(), plan: 'annual' })).toThrow(/زبون الرقة/);
    expect(r.add({ name: 'زبون حماة', machineId: M1, plan: 'annual', force: true }).name).toBe('زبون حماة');
  });

  it('validates packages and names', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    expect(() => r.addAgent({ name: ' ' })).toThrow();
    const a = r.addAgent({ name: 'وكيل' });
    expect(() => r.addAgent({ name: 'وكيل' })).toThrow(/نفس الاسم/);
    expect(() => r.addPackage(a.id, { count: 0 })).toThrow();
    expect(() => r.addPackage(a.id, { count: 1.5 })).toThrow();
    expect(() => r.addPackage(a.id, { price: -1 })).toThrow();
    expect(r.addPackage(a.id).packages[0]).toMatchObject({ count: 10, price: 12_250, kind: 'annual', tier: 'a10' });
  });
});

describe('app updates', () => {
  it('compares versions', () => {
    expect(compareVersions('0.3.0', '0.2.9')).toBe(1);
    expect(compareVersions('1.2.10', '1.2.9')).toBe(1);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
    expect(compareVersions('0.2.0', '0.10.0')).toBe(-1);
  });

  it('publishes a signed update that installed apps pick up', async () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    expect(() => r.setUpdate({ version: 'x', url: 'https://a/b.exe' })).toThrow();
    expect(() => r.setUpdate({ version: '0.3.0', url: 'http://a/b.exe' })).toThrow(/https/);
    expect(() => r.setUpdate({ version: '0.3.0', url: 'https://a/b.exe', minVersion: '0.4.0' })).toThrow();
    r.setUpdate({ version: '0.3.0', url: 'https://example.com/Mizan-0.3.0.exe', notes: 'قسم المطاعم\n\nقسم الخياطة', minVersion: '0.2.0' });
    const { text } = r.publish(path.join(dir, 'feed.txt'));
    const feed = parseFeed(text, PUB)!;
    expect(feed.update?.notes).toEqual(['قسم المطاعم', 'قسم الخياطة']);

    expect(updateFor(feed, '0.3.0')).toBeNull();
    expect(updateFor(feed, '0.2.5')).toMatchObject({ version: '0.3.0', mandatory: false });
    expect(updateFor(feed, '0.1.9')?.mandatory).toBe(true);

    const m = new LicenseManager({ dataDir: dir, publicKey: PUB, feedUrls: ['https://feed'], fetcher: async () => text, machineId: M1, appVersion: '0.2.0' });
    expect(m.status().update).toBeUndefined();
    expect(await m.refresh()).toBe(true);
    expect(m.status().update).toMatchObject({ version: '0.3.0', url: 'https://example.com/Mizan-0.3.0.exe', mandatory: false });

    r.setUpdate(null);
    expect(parseFeed(r.publish(path.join(dir, 'feed.txt')).text, PUB)!.update).toBeUndefined();
  });

  it('imports keys issued elsewhere so the next publish keeps them', () => {
    // مفاتيح طلعت من سجل تاني (مثلاً وصاحب المشروع بعيد عن اللابتوب)
    const other = new Registry(path.join(dir, 'other.json'), PRIV);
    const k1 = other.add({ name: 'بكر', machineId: M1, plan: 'lifetime', devices: 2 }).key;
    const k2 = other.add({ name: 'محمود', machineId: M2, plan: 'lifetime', devices: 2 }).key;
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'LaptopHome', packages: 1 });
    const res = r.importKeys(JSON.stringify({ customers: [{ key: k1, agent: 'LaptopHome', cloud: true, notes: 'حماة' }, { key: k2, phone: '+963 956 060 786' }] }));
    expect(res.added).toEqual(['بكر', 'محمود']);
    expect(agentBalance(r.agent(a.id)).used).toBe(1);
    const feed = parseFeed(r.publish(path.join(dir, 'feed.txt')).text, PUB)!;
    expect(Object.keys(feed.entries)).toHaveLength(2);
    expect(feed.entries[parseLicense(k1, PUB)!.id]).toMatchObject({ cloud: true, expiresAt: null, devices: 2 });
    // مرة تانية: ما بيتكرر
    expect(r.importKeys(k1 + '\n' + k2)).toEqual({ added: [], skipped: ['بكر', 'محمود'] });
    // مفتاح من مكان غريب بيترفض
    const { privateKey: x } = generateKeyPairSync('ed25519');
    const bad = new Registry(path.join(dir, 'bad.json'), x.export({ type: 'pkcs8', format: 'pem' }).toString()).add({ name: 'ز', machineId: M1, plan: 'monthly' }).key;
    expect(() => r.importKeys(bad)).toThrow(/غير صالح/);
  });
});

describe('trial', () => {
  it('1 to 7 free days, once per machine, replaced when the customer buys', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل', packages: 1 });
    expect(() => r.trial({ name: 'محل', machineId: M1, days: 8, agentId: a.id })).toThrow(/7/);
    expect(() => r.trial({ name: 'محل', machineId: M1, days: 0, agentId: a.id })).toThrow();
    const t = r.trial({ name: 'محل', machineId: M1, days: 3, agentId: a.id });
    expect(t.trial).toBe(true);
    expect(t.code).toMatch(/^[A-Z2-9]{4}-/);
    const lic = parseLicense(t.key, PUB)!;
    expect(Math.round((new Date(lic.expiresAt!).getTime() - Date.now()) / 86_400_000)).toBe(3);
    expect(agentBalance(r.agent(a.id)).left).toBe(10);
    expect(() => r.trial({ name: 'محل', machineId: M1, days: 2 })).toThrow(/تجربة من قبل/);
    // اشترى: التفعيل العادي بيلغي التجربة
    const paid = r.add({ name: 'محل', machineId: M1, plan: 'annual', agentId: a.id });
    expect(paid.trial).toBeUndefined();
    expect(r.customers.find((c) => c.id === t.id)!.status).toBe('revoked');
    expect(agentBalance(r.agent(a.id)).left).toBe(9);
    // جهاز إلو ترخيص ما بياخد تجربة
    r.add({ name: 'تاني', machineId: M2, plan: 'annual' });
    expect(() => r.trial({ name: 'تاني', machineId: M2, days: 1 })).toThrow(/ترخيص من قبل/);
  });
});

// من 2.0.20: الرصيد الأعلى بيغطي الأقل (دائم ← أي مدة، سنوي ← سنة وأقل)، وكذلك رصيد «عن بعد»
describe('agent credits cover shorter plans', () => {
  it('annual credit activates 1/3/6/12 months, lifetime credit everything, and the smallest fitting credit goes first', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل المدد' });
    r.addPackage(a.id, { tier: 'a10' });
    r.addPackage(a.id, { tier: 'l10' });
    const ids = ['A1A1-0000-0000-0001', 'A1A1-0000-0000-0002', 'A1A1-0000-0000-0003', 'A1A1-0000-0000-0004'];
    const plans = ['monthly', 'quarterly', 'semiannual', 'annual'] as const;
    plans.forEach((plan, i) => expect(r.add({ name: `ز${i}`, machineId: ids[i]!, plan, agentId: a.id }).plan).toBe(plan));
    // كلهن من السنوي، الدائم ما انلمس
    expect(agentBalance(r.agent(a.id))).toMatchObject({ annual: { left: 6 }, lifetime: { left: 10 } });
    expect(r.agent(a.id).uses.map((u) => u.plan)).toEqual([...plans]);
    // الدائم ما بينصرف من السنوي
    const life = r.add({ name: 'دائم', machineId: 'A1A1-0000-0000-0005', plan: 'lifetime', agentId: a.id });
    expect(life.expiresAt).toBeNull();
    expect(agentBalance(r.agent(a.id))).toMatchObject({ annual: { left: 6 }, lifetime: { left: 9 } });
    // خلص السنوي: الـ 3 أشهر بتنصرف من الدائم
    r.deductPackage(a.id, { kind: 'annual', count: 6 });
    const q = r.add({ name: 'ربع', machineId: 'A1A1-0000-0000-0006', plan: 'quarterly', agentId: a.id });
    expect(q.plan).toBe('quarterly');
    expect(agentBalance(r.agent(a.id))).toMatchObject({ annual: { left: 0 }, lifetime: { left: 8 } });
    // تجديد 6 أشهر
    const ren = r.extend(q.id, 'semiannual');
    expect(ren.plan).toBe('semiannual');
    expect(agentBalance(r.agent(a.id)).lifetime.left).toBe(7);
  });

  it('remote credit of a longer plan opens a shorter one', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const a = r.addAgent({ name: 'وكيل عن بعد', packages: 1 });
    const c = r.add({ name: 'زبون', machineId: 'B2B2-0000-0000-0001', plan: 'annual', agentId: a.id });
    r.addCloud(a.id, 1, '', 'lifetime');
    const out = r.agentSetCloud(a.id, c.id, 'monthly');
    expect(out.cloudPlan).toBe('monthly');
    expect(agentCloud(r.agent(a.id)).plans.lifetime.left).toBe(0);
    expect(r.agent(a.id).cloudUses?.[0]).toMatchObject({ plan: 'lifetime', as: 'monthly' });
    expect(() => r.agentSetCloud(a.id, c.id, 'monthly')).toThrow(/خلص/);
  });
});
