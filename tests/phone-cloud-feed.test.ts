import crypto from 'node:crypto';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RegistryCore } from '../admin/registry-core';
import { parseFeed } from '../src/license/format';


const key = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const pub = () => crypto.createPublicKey(key).export({ type: 'spki', format: 'pem' }).toString();

const entries = (reg: RegistryCore) => {
  return parseFeed(reg.buildFeed().text, pub())!.entries as Record<string, { cloud?: boolean }>;
};

describe('feed: phone key follows its computer license for remote access', () => {
  it('phone gets cloud while the computer license has it, and loses it when it stops', () => {
    const reg = new RegistryCore({ customers: [], agents: [] }, key);
    const pc = reg.add({ name: 'محل', machineId: '1A2B-3C4D-5E6F-7A8B', plan: 'lifetime', mobile: true });
    const phone = reg.addPhone(pc.id, 'AAAA-BBBB-CCCC-DDDD');
    expect(entries(reg)[phone.id]?.cloud).toBeUndefined();
    reg.setCloudPlan(pc.id, 'lifetime');
    expect(entries(reg)[pc.id]?.cloud).toBe(true);
    expect(entries(reg)[phone.id]?.cloud).toBe(true);
    reg.setCloudPlan(pc.id, 'off');
    expect(entries(reg)[phone.id]?.cloud).toBeUndefined();
  });
});
