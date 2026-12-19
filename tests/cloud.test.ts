import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CloudSessions } from '../src/app/cloud-sessions';
import { execute } from '../src/app/executor';
import type { EventItem } from '../src/app/lan';
import { CloudClient } from '../src/cloud/client';
import { cloudCodeFromHash, cloudCodeLink, cloudRoom, newCloudCode, normalizeCloudCode } from '../src/cloud/code';
import { CloudHost, type CloudCompany } from '../src/cloud/host';
import { seal, unseal } from '../src/cloud/seal';
import { MemoryTransport } from '../src/cloud/transport';
import { unpackBackup } from '../src/app/backup-pack';
import { DEFAULT_CURRENCIES, chartFor, type User } from '../src/core';
import { CompanyStore } from '../src/storage/company-store';

let dir: string;
let store: CompanyStore;
const cashier: User = { id: 'u2', username: 'kasher', displayName: 'كاشير', role: 'cashier', active: true };
const sale = { kind: 'sale', date: '2026-01-02', lines: [{ itemId: 'i', qty: 1, price: 1000 }] };
const readCompanyFile = (f: string) => (fs.existsSync(path.join(dir, f)) ? new Uint8Array(fs.readFileSync(path.join(dir, f))) : null);
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function until(fn: () => boolean, ms = 3000) {
  for (let t = 0; t < ms && !fn(); t += 10) await wait(10);
  expect(fn()).toBe(true);
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wazn-cloud-'));
  store = CompanyStore.create(dir, {
    info: { name: 'محل السحابة', baseCurrency: 'SYP', fiscalYearStart: '01-01' },
    currencies: DEFAULT_CURRENCIES,
    accounts: chartFor('general'),
    owner: { username: 'admin', displayName: 'المالك', password: 'secret123' },
  }).store;
  execute(store, store.user, 'createUser', [cashier, 'cashier1']);
  execute(store, store.user, 'saveItem', [{ id: 'i', code: '1', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP' }]);
  execute(store, store.user, 'adjustStock', [{ kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'i', qty: 10, unitCost: 500 }] }]);
});
afterEach(() => {
  if (store.isOpen) store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('connection code', () => {
  it('generates readable codes and tolerates typing mistakes', async () => {
    const code = newCloudCode();
    expect(code).toMatch(/^([A-Z2-9]{4}-){7}[A-Z2-9]{4}$/);
    expect(normalizeCloudCode(code.toLowerCase().replace(/-/g, ' '))).toBe(code);
    expect(normalizeCloudCode(`wazn://connect/${code.replace(/-/g, '')}`)).toBe(code);
    expect(cloudCodeLink(code)).toMatch(/^https:\/\/.+\/app\/#c=[A-Z2-9]{32}$/);
    expect(normalizeCloudCode(cloudCodeLink(code))).toBe(code);
    expect(cloudCodeFromHash(new URL(cloudCodeLink(code)).hash)).toBe(code);
    expect(cloudCodeFromHash('')).toBeNull();
    expect(normalizeCloudCode('ABC')).toBeNull();
    const a = await cloudRoom(code);
    const b = await cloudRoom(code.toLowerCase());
    expect(a.room).toBe(b.room);
    expect(a.room).toMatch(/^[0-9a-f]{40}$/);
    expect((await cloudRoom(newCloudCode())).room).not.toBe(a.room);
  });

  it('binds ciphertext to its place and key', async () => {
    const { key } = await cloudRoom(newCloudCode());
    const other = (await cloudRoom(newCloudCode())).key;
    const doc = await seal(key, 'events/1', { x: 'سر' });
    expect(doc.ct).not.toContain('سر');
    expect(await unseal(key, 'events/1', doc)).toEqual({ x: 'سر' });
    await expect(unseal(key, 'events/2', doc)).rejects.toThrow(/تشفير/);
    await expect(unseal(other, 'events/1', doc)).rejects.toThrow(/تشفير/);
  });
});

describe('cloud host and client', () => {
  let t: MemoryTransport;
  let host: CloudHost;
  let sessions: CloudSessions;
  let off: () => void;
  let code: string;
  let snapshots = 0;

  beforeEach(async () => {
    t = new MemoryTransport();
    code = newCloudCode();
    sessions = new CloudSessions(() => store, () => 1);
    const company: CloudCompany = {
      name: () => store.ledger.state.info!.name,
      login: async (u, p, d, n) => sessions.login(u, p, d, n),
      snapshot: async (tok) => sessions.snapshot(tok),
      call: async (tok, m, a) => sessions.call(tok, m, a),
      logout: async (tok) => sessions.logout(tok),
      fullState: async () => sessions.fullState(),
      runQueued: async (u, pw, m, a) => sessions.runQueued(u, pw, m, a),
      backup: async (tok) => sessions.backup(tok, readCompanyFile),
      eventsAfter: async (tok, sq, h) => sessions.eventsAfter(tok, sq, h),
    };
    snapshots = 0;
    const snap0 = company.snapshot;
    company.snapshot = async (tok) => (snapshots++, snap0(tok));
    host = new CloudHost(t, await cloudRoom(code), company);
    off = store.onEvent((event, seq, hash) => host.push([{ event, seq, hash }]));
    await host.start();
  });
  afterEach(() => {
    off();
    host.stop();
  });

  const client = async (username = 'kasher', password = 'cashier1', deviceId = 'phone1') => new CloudClient(t, await cloudRoom(code), { username, password, deviceId, deviceName: 'جوال' });

  it('logs in, executes with the user permissions and streams events', async () => {
    const bad = await client('kasher', 'wrong');
    await expect(bad.login()).rejects.toThrow(/كلمة السر/);

    const c = await client();
    const r = await c.login();
    expect(r.companyName).toBe('محل السحابة');
    expect(r.user.id).toBe('u2');
    expect(r.state.items['i']!.name).toBe('مادة');
    expect(r.seq).toBe(store.lastSeq);
    const got: EventItem[] = [];
    c.listen((items) => got.push(...items), () => undefined, () => undefined);

    const res = await c.call('postInvoice', [sale]);
    expect(res.value).toMatchObject({ number: 1, createdBy: 'u2' });
    expect(res.seq).toBe(store.lastSeq);
    await until(() => c.snapshot().seq === store.lastSeq);
    expect(Object.keys(c.snapshot().state.invoices)).toHaveLength(1);
    expect(got.length).toBeGreaterThan(0);

    // عملية على الجهاز الرئيسي نفسه بتوصل للجوال
    execute(store, store.user, 'postInvoice', [sale]);
    await until(() => c.snapshot().seq === store.lastSeq);
    expect(Object.keys(c.snapshot().state.invoices)).toHaveLength(2);
    expect(store.ledger.actor).toBe(store.user.id);

    await expect(c.call('postInvoice', [{ ...sale, kind: 'purchase' }])).rejects.toThrow(/صلاحية/);
    await expect(c.call('closeYear', ['2025-12-31'])).rejects.toThrow(/صلاحية/);
    await c.close();
  });

  it('keeps everything encrypted in the cloud', async () => {
    const c = await client('admin', 'secret123');
    await c.login();
    await c.call('saveItem', [{ id: 'j', code: '2', name: 'زيت زيتون فاخر', kind: 'stock', unit: 'قطعة', price: 5, priceCurrency: 'SYP' }]);
    await host.flush();
    const dump = JSON.stringify([...(t as unknown as { docs: Map<string, unknown> }).docs]);
    expect(dump.length).toBeGreaterThan(100);
    expect(dump).not.toContain('زيت');
    expect(dump).not.toContain('cashier1');
    expect(dump).not.toContain('secret123');
    expect(dump).not.toContain('admin');
  });

  it('enforces the device limit and stops deactivated users', async () => {
    const a = await client('kasher', 'cashier1', 'p1');
    await a.login();
    const b = await client('admin', 'secret123', 'p2');
    await expect(b.login()).rejects.toThrow(/الأجهزة المسموحة/);
    execute(store, store.user, 'updateUser', [{ ...cashier, active: false }]);
    await expect(a.call('postInvoice', [sale])).rejects.toThrow(/موقوف/);
  });

  it('resyncs after a reset and re-logs in after the host restarts', async () => {
    const c = await client();
    await c.login();
    let resets = 0;
    c.listen(() => undefined, () => resets++, () => undefined);
    await c.call('postInvoice', [sale]);
    await host.reset();
    await until(() => resets === 1);

    // الجهاز الرئيسي انسكّر وانفتح: الجلسات راحت والجوال بيرجع يدخل لحالو
    host.stop();
    sessions.clear();
    const company: CloudCompany = {
      name: () => 'محل السحابة',
      login: async (u, p, d, n) => sessions.login(u, p, d, n),
      snapshot: async (tok) => sessions.snapshot(tok),
      call: async (tok, m, a) => sessions.call(tok, m, a),
      logout: async (tok) => sessions.logout(tok),
      fullState: async () => sessions.fullState(),
      runQueued: async (u, pw, m, a) => sessions.runQueued(u, pw, m, a),
      backup: async (tok) => sessions.backup(tok, readCompanyFile),
    };
    off();
    host = new CloudHost(t, await cloudRoom(code), company);
    off = store.onEvent((event, seq, hash) => host.push([{ event, seq, hash }]));
    await host.start();
    await until(() => resets === 2);
    const res = await c.call('postInvoice', [sale]);
    expect(res.value).toMatchObject({ number: 2 });
    await until(() => c.snapshot().seq === store.lastSeq);
  });

  it('reports an offline host and rejects foreign requests', async () => {
    host.stop();
    const c = await client();
    c.timeoutMs = 200;
    await expect(c.call('postInvoice', [sale])).rejects.toThrow(/غير متصل/);
    // جهاز معه رمز تاني ما بيقدر يحكي مع هالجهاز حتى لو عرف المكان
    const room = await cloudRoom(code);
    const fake = await cloudRoom(newCloudCode());
    await t.set(room.room, 'req', 'x', { ...(await seal(fake.key, 'req/x', { op: 'ping' })), at: Date.now() });
    await wait(50);
    expect(await t.get(room.room, 'res', 'x')).toBeNull();
  });

  it('main device lost: the latest copy in the cloud becomes a backup file that opens with a new password', async () => {
    execute(store, store.user, 'postInvoice', [sale]);
    execute(store, store.user, 'postInvoice', [sale]);
    await wait(30);
    await host.flush();
    host.stop(); // راح الجهاز الرئيسي (انحذف التطبيق)
    const { recoverFromCloud } = await import('../src/app/cloud-recover');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wazn-recover-'));
    // حساب موظف ما بيكفي، ولازم كلمة سر جديدة
    await expect(recoverFromCloud(await client('kasher', 'x', 'pc'), { username: 'kasher', password: 'newpass1', tmpDir: tmp })).rejects.toThrow(/المالك/);
    const { name, bytes } = await recoverFromCloud(await client('admin', '', 'pc'), { username: 'ADMIN', password: 'newpass1', tmpDir: tmp });
    expect(name).toBe('محل السحابة');
    // الملف بينفتح متل أي نسخة احتياطية، بكلمة السر الجديدة، وفيه كل الشغل
    const files = unpackBackup(bytes);
    const restored = fs.mkdtempSync(path.join(os.tmpdir(), 'wazn-restored-'));
    for (const [f, b] of Object.entries(files)) fs.writeFileSync(path.join(restored, f), b);
    const s2 = CompanyStore.open(restored, { username: 'admin', password: 'newpass1' });
    try {
      expect(s2.ledger.state.invoices.filter((i) => i.kind === 'sale')).toHaveLength(2);
      expect(s2.ledger.state.stock['i']!.totalQty).toBe(8);
      expect(s2.user.role).toBe('owner');
      expect(Object.values(s2.ledger.state.users).map((u) => u.username).sort()).toEqual(['admin', 'kasher']);
      execute(s2, s2.user, 'postInvoice', [sale]);
      expect(s2.ledger.state.invoices).toHaveLength(3);
    } finally {
      s2.close();
      fs.rmSync(restored, { recursive: true, force: true });
    }
    expect(() => CompanyStore.open(restored, { username: 'admin', password: 'secret123' })).toThrow();
  });

  it('a phone with a saved copy only downloads what changed (and a wrong copy falls back to everything)', async () => {
    const c1 = await client();
    await c1.login();
    let got = 0;
    c1.listen((items) => (got += items.length), () => undefined, () => undefined);
    execute(store, store.user, 'postInvoice', [sale]);
    await until(() => got > 0);
    const saved = c1.cache()!;
    expect(saved.seq).toBe(store.lastSeq);
    expect(saved.hash).toBe(store.headHash);
    await c1.close();
    // بالغياب انعملت فواتير
    execute(store, store.user, 'postInvoice', [sale]);
    execute(store, store.user, 'postInvoice', [sale]);
    const before = snapshots;
    const c2 = await client();
    c2.useCache(JSON.parse(JSON.stringify(saved)));
    await c2.login();
    expect(snapshots).toBe(before); // ما انبعتت نسخة كاملة
    expect(c2.snapshot().seq).toBe(store.lastSeq);
    expect(c2.snapshot().state.invoices).toHaveLength(store.ledger.state.invoices.length);
    expect(JSON.stringify(c2.snapshot().state.stock)).toBe(JSON.stringify(store.ledger.state.stock));
    await c2.close();
    // نسخة مش من نفس السجل (بصمة غلط): نسخة كاملة
    const c3 = await client();
    c3.useCache({ ...saved, hash: 'x'.repeat(64) });
    await c3.login();
    expect(snapshots).toBe(before + 1);
    expect(c3.snapshot().state.invoices).toHaveLength(store.ledger.state.invoices.length);
    await c3.close();
  });

  it('after the main device restarts the phone catches up with only the changes', async () => {
    const c = await client();
    await c.login();
    let resets = 0;
    c.listen(() => undefined, () => resets++, () => undefined);
    execute(store, store.user, 'postInvoice', [sale]);
    await until(() => c.snapshot().seq === store.lastSeq);
    const before = snapshots;
    // الجهاز الرئيسي بيعيد تشغيل (عصر جديد)، وبينعمل بيع
    off(); host.stop(); sessions.clear();
    host = new CloudHost(t, await cloudRoom(code), {
      name: () => 'محل السحابة',
      login: async (u, p, d, n) => sessions.login(u, p, d, n),
      snapshot: async (tok) => (snapshots++, sessions.snapshot(tok)),
      call: async (tok, m, a) => sessions.call(tok, m, a),
      logout: async (tok) => sessions.logout(tok),
      fullState: async () => sessions.fullState(),
      runQueued: async (u, pw, m, a) => sessions.runQueued(u, pw, m, a),
      backup: async (tok) => sessions.backup(tok, readCompanyFile),
      eventsAfter: async (tok, sq, h) => sessions.eventsAfter(tok, sq, h),
    });
    off = store.onEvent((event, seq, hash) => host.push([{ event, seq, hash }]));
    await host.start();
    execute(store, store.user, 'postInvoice', [sale]);
    await until(() => resets > 0 && c.snapshot().seq === store.lastSeq, 6000);
    expect(snapshots).toBe(before);
    expect(c.snapshot().state.invoices).toHaveLength(store.ledger.state.invoices.length);
    await c.close();
  });

  it('keeps working on the phone while the main device is off and syncs when it is back', async () => {
    // أول دخول والجهاز شغّال: منحفظ بصمة كلمة السر عالجوال
    const c1 = await client();
    await c1.login();
    const verifier = await c1.verifier();
    await c1.close();

    execute(store, store.user, 'postInvoice', [sale]); // فاتورة قبل ما ينطفي
    await wait(30);
    await host.flush();
    // قبل ما ينطفي: «شغّال» بيرد فوراً
    expect(await (await client()).hostOnline(true)).toBe(true);
    await host.markOff(); // سكّر البرنامج عادي: كتب «مطفي»
    host.stop(); // انطفى الجهاز الرئيسي
    // الجوال اللي بيقدر يفتح بدونه ما بيستنى أبداً
    const quick = await client();
    const t0 = Date.now();
    expect(await quick.hostMarkedOff()).toBe(true);
    expect(await quick.hostOnline(true)).toBe(false);
    expect(Date.now() - t0).toBeLessThan(1000);

    // بدون البصمة أو بكلمة سر غلط ما بيفتح
    const stranger = await client('kasher', 'wrong', 'phone9');
    await expect(stranger.openOffline(verifier)).rejects.toThrow(/مطفي/);
    await expect((await client()).openOffline(undefined)).rejects.toThrow(/مطفي/);

    const c = await client();
    const opened = await c.openOffline(verifier);
    expect(c.offline).toBe(true);
    expect(Object.keys(opened.state.invoices)).toHaveLength(1); // آخر نسخة مع العمليات اللي بعدها
    let resets = 0;
    const got: EventItem[] = [];
    const reports: unknown[] = [];
    c.onQueueReport = (r) => reports.push(r);
    c.listen((items) => got.push(...items), () => resets++, () => undefined);

    // عملية والجهاز مطفي: بتبيّن فوراً وبتستنى
    const r = await c.call('postInvoice', [sale]);
    expect(r.value).toMatchObject({ createdBy: 'u2' });
    expect(Object.keys(c.snapshot().state.invoices)).toHaveLength(2);
    expect(got.length).toBeGreaterThan(0);
    expect(c.pending).toHaveLength(1);
    // اللي ما بتصير (صلاحية، أو بدها الجهاز نفسه) ما بتتسجّل
    await expect(c.call('postInvoice', [{ ...sale, kind: 'purchase' }])).rejects.toThrow(/صلاحية/);
    await expect(c.call('changeMyPassword', ['cashier1', 'newpass1'])).rejects.toThrow(/الجهاز الرئيسي/);
    expect(c.pending).toHaveLength(1);
    expect(Object.keys(store.ledger.state.invoices)).toHaveLength(1);

    // رجع الجهاز الرئيسي: بينفّذ العملية المأجّلة والجوال بيرجع يتزامن
    sessions.clear();
    off();
    host = new CloudHost(t, await cloudRoom(code), {
      name: () => 'محل السحابة',
      login: async (u, p, d, n) => sessions.login(u, p, d, n),
      snapshot: async (tok) => sessions.snapshot(tok),
      call: async (tok, m, a) => sessions.call(tok, m, a),
      logout: async (tok) => sessions.logout(tok),
      fullState: async () => sessions.fullState(),
      runQueued: async (u, pw, m, a) => sessions.runQueued(u, pw, m, a),
      backup: async (tok) => sessions.backup(tok, readCompanyFile),
    });
    off = store.onEvent((event, seq, hash) => host.push([{ event, seq, hash }]));
    await host.start();
    await until(() => Object.keys(store.ledger.state.invoices).length === 2);
    expect(store.ledger.state.invoices[1]!.createdBy).toBe('u2');
    await until(() => !c.offline && c.pending.length === 0 && reports.length === 1);
    expect(reports[0]).toEqual({ done: 1, failed: [] });
    await until(() => c.snapshot().seq === store.lastSeq);
    expect(Object.keys(c.snapshot().state.invoices)).toHaveLength(2);
    expect(resets).toBeGreaterThan(0);
  });

  it('operations that build on each other while the main device is off all land on it (same ids)', async () => {
    const c1 = await client('admin', 'secret123');
    await c1.login();
    const verifier = await c1.verifier();
    await c1.close();
    await host.markOff();
    host.stop();

    const c = await client('admin', 'secret123');
    await c.openOffline(verifier);
    const reports: { done: number; failed: unknown[] }[] = [];
    c.onQueueReport = (r) => reports.push(r);
    c.listen(() => undefined, () => undefined, () => undefined);
    // زبون جديد، فاتورة إلو، وبعدين فاتورة تانية منلغيها: كلها والجهاز مطفي
    await c.call('saveParty', [{ id: 'p-new', name: 'زبون جديد', type: 'customer' }]);
    const inv = (await c.call('postInvoice', [{ ...sale, partyId: 'p-new' }])).value as { id: string };
    const inv2 = (await c.call('postInvoice', [sale])).value as { id: string };
    await c.call('voidInvoice', [inv2.id, '2026-01-02']);
    // بيع 9 من أصل 10 عالجوال، وبالنص المحل باع 5 (الرصيد ما بقى بيكفي): الفاتورة ما بتضيع
    await c.call('postInvoice', [{ ...sale, lines: [{ itemId: 'i', qty: 8, price: 1000 }] }]);
    execute(store, store.user, 'postInvoice', [{ ...sale, lines: [{ itemId: 'i', qty: 5, price: 1000 }] }]);
    expect(c.pending).toHaveLength(5);

    sessions.clear();
    off();
    host = new CloudHost(t, await cloudRoom(code), {
      name: () => 'محل السحابة',
      login: async (u, p, d, n) => sessions.login(u, p, d, n),
      snapshot: async (tok) => sessions.snapshot(tok),
      call: async (tok, m, a) => sessions.call(tok, m, a),
      logout: async (tok) => sessions.logout(tok),
      fullState: async () => sessions.fullState(),
      runQueued: async (u, pw, m, a, ids) => sessions.runQueued(u, pw, m, a, ids),
      backup: async (tok) => sessions.backup(tok, readCompanyFile),
    });
    off = store.onEvent((event, seq, hash) => host.push([{ event, seq, hash }]));
    await host.start();
    await until(() => reports.length === 1, 5000);
    expect(reports[0]).toEqual({ done: 5, failed: [] });
    expect(store.ledger.state.stock['i']!.totalQty).toBe(10 - 1 - 8 - 5);
    expect(store.ledger.state.info!.allowNegativeStock).toBeUndefined();
    // نفس المعرّفات اللي شافها الجوال
    const invs = store.ledger.state.invoices as unknown as Record<string, { id: string; partyId?: string }>;
    const byId = (id: string) => Object.values(invs).find((x) => x.id === id);
    expect(byId(inv.id)?.partyId).toBe('p-new');
    expect(byId(inv2.id)).toBeTruthy();
    expect(JSON.stringify(byId(inv2.id))).toMatch(/void/i);
  });

  it('while the main device is off for days, every remote device sees the others\' work and a restart keeps it', async () => {
    const c0 = await client('admin', 'secret123');
    await c0.login();
    const verifier = await c0.verifier();
    await c0.close();
    await host.markOff();
    host.stop();

    // جوالين (أو جوال وكمبيوتر بالبيت) والرئيسي مطفي
    const a = await client('admin', 'secret123', 'phoneA');
    await a.openOffline(verifier);
    a.listen(() => undefined, () => undefined, () => undefined);
    const b = await client('admin', 'secret123', 'phoneB');
    await b.openOffline(verifier);
    const seenB: unknown[] = [];
    b.listen((items) => seenB.push(...items), () => undefined, () => undefined);

    await a.call('saveParty', [{ id: 'p-cloud', name: 'زبون من البيت', type: 'customer' }]);
    // الجهاز التاني بيشوفها فوراً
    await until(() => !!b.snapshot().state.parties['p-cloud'], 3000);
    expect(seenB.length).toBeGreaterThan(0);
    await b.call('postInvoice', [{ ...sale, partyId: 'p-cloud' }]);
    await until(() => a.snapshot().state.invoices.some((x) => x.partyId === 'p-cloud'), 3000);

    // سكّرنا البرنامج وفتحناه من جديد (والرئيسي لسا مطفي): الشغل كلّو موجود
    await a.close();
    await b.close();
    const again = await client('admin', 'secret123', 'phoneA');
    const opened = await again.openOffline(verifier);
    expect(opened.state.parties['p-cloud']?.name).toBe('زبون من البيت');
    expect(opened.state.invoices.filter((x) => x.partyId === 'p-cloud')).toHaveLength(1);
    await again.close();
  });

  it('phones bought with IMEI from a remote device (main device on and off)', async () => {
    execute(store, store.user, 'saveItem', [{ id: 'ph', code: '2', name: 'جوال', kind: 'stock', unit: 'قطعة', price: 1000, priceCurrency: 'SYP', trackSerial: true }]);
    const c = await client('admin', 'secret123');
    await c.login();
    await c.call('postInvoice', [{ kind: 'purchase', date: '2026-01-02', lines: [{ itemId: 'ph', qty: 2, price: 500, serials: ['351111', '352222'] }] }]);
    expect(store.ledger.state.stock['ph']!.serials).toMatchObject({ '351111': expect.any(String), '352222': expect.any(String) });
    await c.call('postInvoice', [{ kind: 'sale', date: '2026-01-02', lines: [{ itemId: 'ph', qty: 1, price: 1000, serials: ['351111'] }] }]);
    expect(Object.keys(store.ledger.state.stock['ph']!.serials ?? {})).toEqual(['352222']);
    // والرئيسي مطفي
    const verifier = await c.verifier();
    await c.close();
    await host.markOff();
    host.stop();
    const off1 = await client('admin', 'secret123', 'phoneB');
    await off1.openOffline(verifier);
    await off1.call('postInvoice', [{ kind: 'purchase', date: '2026-01-03', lines: [{ itemId: 'ph', qty: 1, price: 500, serials: ['353333'] }] }]);
    expect(Object.keys(off1.snapshot().state.stock['ph']!.serials ?? {}).sort()).toEqual(['352222', '353333']);
    await off1.call('postInvoice', [{ kind: 'sale', date: '2026-01-03', lines: [{ itemId: 'ph', qty: 1, price: 1000, serials: ['353333'] }] }]);
    expect(Object.keys(off1.snapshot().state.stock['ph']!.serials ?? {})).toEqual(['352222']);
    await off1.close();
  });
  it('a single slow request does not leave the phone stuck on "main device off" while it is on', async () => {
    const c = await client();
    await c.login();
    c.probeMs = 40;
    c.listen(() => undefined, () => undefined, () => undefined);
    // طلب تأخّر (نت بطيء) فصار الجوال يعتبر الرئيسي مطفي، والرئيسي ضل شغّال بنفس الجلسة
    c.offline = true;
    const r = await c.call('postInvoice', [sale]);
    expect(r.value).toMatchObject({ createdBy: 'u2' });
    expect(c.pending).toHaveLength(1);
    // الجوال بيرجع متصل لحالو وبتتنفّذ العملية المأجّلة
    await until(() => !c.offline && c.pending.length === 0);
    await until(() => Object.keys(store.ledger.state.invoices).length === 1);
    await c.close();
  });

  it('a reply that comes too late does not record the invoice twice (the queued copy is skipped)', async () => {
    const c = await client();
    await c.login();
    c.probeMs = 40;
    c.listen(() => undefined, () => undefined, () => undefined);
    const reports: { done: number; failed: unknown[] }[] = [];
    c.onQueueReport = (r) => reports.push(r);
    // الجهاز الرئيسي بطيء: بينفّذ الفاتورة بس الرد بيوصل بعد ما الجوال يستسلم
    const realCall = sessions.call.bind(sessions);
    let slow = true;
    (sessions as unknown as { call: (tok: string, m: string, a: unknown[]) => Promise<unknown> }).call = (tok, m, a) => {
      const v = realCall(tok, m, a);
      return slow ? new Promise((r) => setTimeout(() => r(v), 150)) : Promise.resolve(v);
    };
    (c as unknown as { timeoutMs: number }).timeoutMs = 60;
    const r = await c.call('postInvoice', [sale]);
    expect(r.value).toMatchObject({ createdBy: 'u2' });
    expect(c.pending).toHaveLength(1); // انحسبت مأجّلة عالجوال
    slow = false;
    (c as unknown as { timeoutMs: number }).timeoutMs = 5000;
    await until(() => !c.offline && c.pending.length === 0, 3000);
    await wait(100);
    expect(Object.keys(store.ledger.state.invoices)).toHaveLength(1); // مرة وحدة بس
    expect(reports).toEqual([{ done: 1, failed: [] }]);
    // والجوال رجع على نسخة الجهاز الرئيسي (فاتورة وحدة)
    await until(() => Object.keys(c.snapshot().state.invoices).length === 1);
    await c.close();
  });

  it('sends a full backup file to the phone for users allowed to back up', async () => {
    const owner = await client('admin', 'secret123');
    await owner.login();
    const files = unpackBackup(await owner.backup());
    expect(Object.keys(files).sort()).toEqual(expect.arrayContaining(['company.json', 'journal.mzl']));
    expect(Buffer.from(files['journal.mzl']!).equals(fs.readFileSync(path.join(dir, 'journal.mzl')))).toBe(true);
    await owner.close();
    const c = await client();
    await c.login();
    await expect(c.backup()).rejects.toThrow(/صلاحية/);
  });

  it('splits large snapshots into parts', async () => {
    const items = Array.from({ length: 3000 }, (_, n) => ({ id: `x${n}`, code: `c${n}`, name: `مادة ${crypto.randomUUID()}`, description: Array.from({ length: 10 }, () => crypto.randomUUID()).join(' '), kind: 'stock', unit: 'قطعة', price: n, priceCurrency: 'SYP' }));
    execute(store, store.user, 'saveItems', [items]);
    const parts = new Set<string>();
    const set = t.set.bind(t);
    t.set = async (r, coll, id, d) => {
      if (coll === 'snap') parts.add(id);
      return set(r, coll, id, d);
    };
    const c = await client('admin', 'secret123');
    const r = await c.login();
    expect(Object.keys(r.state.items)).toHaveLength(3001);
    expect(parts.size).toBeGreaterThan(1);
    expect((await t.list((await cloudRoom(code)).room, 'snap')).filter((id) => !id.startsWith('L'))).toEqual([]); // بس النسخة الدائمة
  }, 60_000);
});
