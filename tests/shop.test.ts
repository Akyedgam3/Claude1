import { generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Registry } from '../admin/registry';
import { fulfillOrder, priceCart, shopCatalog } from '../admin/shop-core';

// متجر الموقع: السعر من اللوحة، والكروت بتنعمل بعد الدفع (كمبيوتر، جوال بس، اتصال عن بعد)
const { privateKey } = generateKeyPairSync('ed25519');
const PRIV = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const PC = '1A2B-3C4D-5E6F-7A8B';
const PHONE = '9A9B-9C9D-9E9F-9A9B';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wazn-shop-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('shop', () => {
  it('prices the cart on the server and refuses bad carts', () => {
    expect(priceCart([{ product: 'pc', plan: 'annual', qty: 2 }, { product: 'mobile', plan: 'monthly', qty: 1 }]).total).toBe(7500 * 2 + 899);
    expect(() => priceCart([])).toThrow(/فاضية/);
    expect(() => priceCart([{ product: 'pc', plan: 'forever', qty: 1 }])).toThrow(/مدة/);
    expect(() => priceCart([{ product: 'pc', plan: 'annual', qty: 0 }])).toThrow(/الكمية/);
    expect(() => priceCart([{ product: 'cloud', plan: 'annual', qty: 1 }])).toThrow(/رخصة كمبيوتر/);
    expect(() => priceCart([{ product: 'cloud', plan: 'annual', qty: 1, forCode: 'abc' }])).toThrow(/16/);
    expect(priceCart([{ product: 'pc', plan: 'lifetime', qty: 1 }, { product: 'cloud', plan: 'annual', qty: 1 }]).total).toBe(11500 + 3999);
    expect(shopCatalog().products.map((p) => p.id)).toEqual(['pc', 'mobile', 'cloud']);
  });

  it('PC license with remote access: the card activates and opens remote access', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const { lines } = priceCart([{ product: 'pc', plan: 'annual', qty: 1 }, { product: 'cloud', plan: 'quarterly', qty: 1 }]);
    const res = fulfillOrder(r, lines, { name: 'محل أبو خالد', phone: '0999' }, 'PAY-1');
    expect(res.codes).toHaveLength(1);
    expect(res.codes[0]!.cloud).toBe('quarterly');
    const c = r.redeem(res.codes[0]!.code, [PC]);
    expect(c.name).toBe('محل أبو خالد');
    expect(c.plan).toBe('annual');
    expect(c.cloudPlan).toBe('quarterly');
    expect(c.cloudUntil).toBeTruthy();
  });

  it('mobile-only code works on a phone only', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const res = fulfillOrder(r, priceCart([{ product: 'mobile', plan: 'monthly', qty: 1 }]).lines, { name: 'جوال' }, 'PAY-2');
    expect(() => r.redeem(res.codes[0]!.code, [PC])).toThrow(/الجوال بس/);
    const c = r.redeem(res.codes[0]!.code, [PHONE], 'mobile');
    expect(c.machineId).toBe(PHONE);
  });

  it('remote access on an existing license by its code, and on an unused card', () => {
    const r = new Registry(path.join(dir, 'registry.json'), PRIV);
    const old = r.add({ name: 'محل قديم', machineId: PC, plan: 'lifetime' });
    const res = fulfillOrder(r, priceCart([{ product: 'cloud', plan: 'annual', qty: 1, forCode: old.code }]).lines, { name: 'x' }, 'PAY-3');
    expect(res.cloud[0]!.error).toBeUndefined();
    expect(r.find(old.id).cloudPlan).toBe('annual');
    const card = r.createCard({ plan: 'annual' });
    const res2 = fulfillOrder(r, priceCart([{ product: 'cloud', plan: 'monthly', qty: 1, forCode: card.code }]).lines, { name: 'x' }, 'PAY-4');
    expect(res2.cloud[0]!.pending).toBe(true);
    const c = r.redeem(card.code, [PHONE]);
    expect(c.cloudPlan).toBe('monthly');
    // كود غلط: ما بيوقف الطلب، بينسجّل الخطأ
    const bad = fulfillOrder(r, priceCart([{ product: 'cloud', plan: 'monthly', qty: 1, forCode: 'AAAA-BBBB-CCCC-DDDD' }]).lines, { name: 'x' }, 'PAY-5');
    expect(bad.cloud[0]!.error).toMatch(/مش موجود/);
  });
});
