import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RegistryCore } from '../admin/registry-core';
import { publicKeyFromPrivate } from '../src/license/format';
import { LicenseManager } from '../src/license/manager';

const PEM = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const PUB = publicKeyFromPrivate(PEM);
const M1 = '1A2B-3C4D-5E6F-7A8B';
const M2 = 'AAAA-BBBB-CCCC-DDDD';
let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wazn-acct-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); vi.unstubAllGlobals(); });

describe('LicenseManager.activateAccount', () => {
  it('logs in with username + password on a new device and the license moves there', async () => {
    const reg = new RegistryCore({ customers: [], agents: [] }, PEM);
    const c = reg.add({ name: 'محل', machineId: M1, plan: 'annual' });
    reg.setAccount(c.id, 'shop', 'x', 'y');
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      const b = JSON.parse(init.body) as { username: string; password: string; machineIds: string[] };
      if (b.password !== 'good') return new Response(JSON.stringify({ error: 'اسم المستخدم أو كلمة السر غلط' }), { status: 400 });
      const out = reg.loginAccount(b.username, b.machineIds);
      return new Response(JSON.stringify({ key: out.key }), { status: 200 });
    });
    const mk = (machineId: string) => new LicenseManager({ dataDir: fs.mkdtempSync(path.join(dir, 'd-')), publicKey: PUB, feedUrls: [], machineId, redeemUrls: ['https://panel/api/redeem'] });
    const m = mk(M2);
    await expect(m.activateAccount('shop', 'bad')).rejects.toThrow(/غلط/);
    await expect(m.activateAccount('', '')).rejects.toThrow(/اكتب/);
    const s = await m.activateAccount('shop', 'good');
    expect(s.locked).toBe(false);
    expect(s.customer).toBe('محل');
    expect(reg.find(c.id).status).toBe('revoked'); // الجهاز القديم وقف
  });
});
