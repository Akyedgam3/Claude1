import { describe, expect, it } from 'vitest';
import { CloudHost, MemoryDb } from '../cloud-svc/host';
import { accountBalance, trialBalance } from '../src/core';

const D = '2026-12-01';
function make(db = new MemoryDb()) {
  const h = new CloudHost(db);
  h.create({ name: 'محل سحابي', activity: 'general', baseCurrency: 'USD', owner: { username: 'owner', displayName: 'المالك', password: 'secret1' } });
  return { h, db };
}

describe('Wazn Cloud host (server is the main device)', () => {
  it('login, sell from one session, see it from another, state survives a restart', () => {
    const { h, db } = make();
    expect(() => h.login('owner', 'wrong')).toThrow();
    const a = h.login('owner', 'secret1');
    const b = h.login('owner', 'secret1');
    h.call(a.token, 'saveItem', [{ id: 'x', code: 'X', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 500, priceCurrency: 'USD' }]);
    h.call(a.token, 'adjustStock', [{ kind: 'opening', date: D, lines: [{ itemId: 'x', qty: 10, unitCost: 200 }] }]);
    const before = h.snapshot(b.token).seq;
    const inv = h.call(a.token, 'postInvoice', [{ kind: 'sale', date: D, paid: 500, lines: [{ itemId: 'x', qty: 1, price: 500 }] }]).value as { id: string };
    // الجلسة التانية بتشوف الفاتورة: بالفرق (eventsAfter) وبالنسخة الكاملة
    const diff = h.eventsAfter(b.token, before);
    expect(diff.items.length).toBeGreaterThan(0);
    expect(h.snapshot(b.token).state.invoices.some((i) => i.id === inv.id)).toBe(true);
    const tb = trialBalance(h.ledger.state);
    expect(tb.totalDebit).toBe(tb.totalCredit);
    // إعادة تشغيل السيرفر (DO بيصحى): نفس الحالة من السجل
    const h2 = new CloudHost(db);
    expect(h2.seq).toBe(h.seq);
    expect(h2.ledger.state.invoices.some((i) => i.id === inv.id)).toBe(true);
    expect(accountBalance(h2.ledger.state, '1101').balance).toBe(accountBalance(h.ledger.state, '1101').balance);
    expect(h2.login('owner', 'secret1').user.role).toBe('owner');
  });

  it('permissions are enforced on the server', () => {
    const { h } = make();
    const o = h.login('owner', 'secret1');
    h.call(o.token, 'createUser', [{ id: 'u1', username: 'cashier', displayName: 'كاشير', role: 'cashier', active: true }, 'pass123']);
    const c = h.login('cashier', 'pass123');
    expect(() => h.call(c.token, 'createUser', [{ id: 'u2', username: 'z', displayName: 'z', role: 'owner', active: true }, 'abcdef'])).toThrow();
    h.logout(c.token);
    expect(() => h.snapshot(c.token)).toThrow();
    // مستخدم موقوف ما بيدخل
    h.call(o.token, 'updateUser', [{ id: 'u1', username: 'cashier', displayName: 'كاشير', role: 'cashier', active: false }]);
    expect(() => h.login('cashier', 'pass123')).toThrow();
  });

  it('suspended subscription is read-only; backup restores into a fresh company', () => {
    const { h } = make();
    const o = h.login('owner', 'secret1');
    h.call(o.token, 'saveItem', [{ id: 'x', code: 'X', name: 'مادة', kind: 'stock', unit: 'قطعة', price: 500, priceCurrency: 'USD' }]);
    h.setSuspended(true);
    expect(h.snapshot(o.token).state.items['x']).toBeTruthy(); // القراءة شغّالة
    expect(() => h.call(o.token, 'saveItem', [{ id: 'y', code: 'Y', name: 'ثانية', kind: 'stock', unit: 'قطعة', price: 1, priceCurrency: 'USD' }])).toThrow(/منتهي/);
    h.setSuspended(false);
    h.call(o.token, 'saveItem', [{ id: 'y', code: 'Y', name: 'ثانية', kind: 'stock', unit: 'قطعة', price: 1, priceCurrency: 'USD' }]);
    const bk = h.exportBackup();
    const h2 = new CloudHost(new MemoryDb());
    h2.importBackup(bk);
    expect(h2.seq).toBe(h.seq);
    expect(Object.keys(h2.ledger.state.items).sort()).toEqual(['x', 'y']);
    expect(h2.login('owner', 'secret1').user.role).toBe('owner'); // كلمات السر رجعت
    expect(() => h2.importBackup(bk)).toThrow(); // مو على شركة مليانة
  });

  it('locks login after 5 bad attempts for 15 minutes and logs them', () => {
    const { h } = make();
    let now = 1_000_000;
    h.clock = () => now;
    for (let i = 0; i < 5; i++) expect(() => h.login('owner', 'wrong')).toThrow(/غير صحيحة/);
    expect(() => h.login('owner', 'secret1')).toThrow(/محاولات كتير/);
    now += 16 * 60 * 1000;
    expect(h.login('owner', 'secret1').user.role).toBe('owner');
    expect((h.auditLog() as { r: string }[]).map((e) => e.r)).toContain('locked');
  });
});
