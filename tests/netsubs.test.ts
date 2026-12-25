import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRENCIES, Ledger, applyEvent, emptyState, addMonthsIso, alertsFor, chartFor, defaultTaxes, healthCheck, netSubStatus, netSubsSummary, partyBalance, trialBalance } from '../src/core';

// «الاشتراكات» لمحلات الإنترنت: مشترك بباقة وسعر شهري، التجديد فاتورة بالأشهر وبيمدّد «مدفوع لحد»
function shop() {
  const l = new Ledger(() => {});
  l.createCompany({ name: 'محل إنترنت', activity: 'mobile', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('mobile'), defaultTaxes());
  l.saveParty({ id: 'p', kind: 'customer', name: 'أبو أحمد', phone: '0944000000' });
  return l;
}
const ok = (l: Ledger) => {
  const tb = trialBalance(l.state);
  expect(tb.totalDebit).toBe(tb.totalCredit);
  expect(healthCheck(l.state).issues.filter((i) => i.level === 'error')).toEqual([]);
};

describe('internet subscriptions (الاشتراكات)', () => {
  it('month math keeps the day and clamps short months', () => {
    expect(addMonthsIso('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsIso('2026-11-25', 1)).toBe('2026-12-25');
    expect(addMonthsIso('2026-11-25', 3)).toBe('2027-02-25');
  });

  it('subscriber status, renew = sale invoice + extend, partial pay = debt, alerts', () => {
    const l = shop();
    const s = l.saveNetSub({ id: 's', partyId: 'p', plan: '4 ميغا', price: 2500000, currency: 'SYP', months: 1, start: '2026-10-20', paidUntil: '2026-11-20', username: 'ahmad1', ip: '10.0.0.5' });
    expect(s.number).toBe(1);
    expect(netSubStatus(s, '2026-11-25')).toEqual({ state: 'expired', days: -5 });
    expect(netSubStatus(s, '2026-11-18').state).toBe('soon');
    expect(netSubStatus(s, '2026-11-01').state).toBe('active');
    expect(alertsFor(l.state, '2026-11-25').map((a) => a.id)).toContain('netsubs-expired');

    // خلص من 5 أيام: التجديد بيبلّش من يوم الدفع
    const { sub, invoice } = l.renewNetSub('s', { date: '2026-11-25', months: 1, paid: 2500000 });
    expect(invoice.total).toBe(2500000);
    expect(invoice.lines[0]!.description).toContain('4 ميغا');
    expect(sub.paidUntil).toBe('2026-12-25');
    expect(netSubStatus(sub, '2026-11-25').state).toBe('active');
    expect(alertsFor(l.state, '2026-11-25').map((a) => a.id)).not.toContain('netsubs-expired');

    // لسا ما خلص: التجديد بيكمّل من آخر يوم مدفوع، 3 أشهر ودفع نصها = دين
    const r2 = l.renewNetSub('s', { date: '2026-12-20', months: 3, paid: 3750000 });
    expect(r2.sub.paidUntil).toBe('2027-03-25');
    expect(r2.invoice.total).toBe(7500000);
    expect(partyBalance(l.state, 'p').base).toBe(3750000);
    expect(l.state.netSubs!['s']!.renewals).toHaveLength(2);

    expect(netSubsSummary(l.state, '2026-12-20')).toMatchObject({ total: 1, expired: 0, monthly: { SYP: 2500000 } });
    // موقوف: ما بيدخل بالملخص ولا بالتنبيهات
    l.saveNetSub({ ...l.state.netSubs!['s']!, stopped: true });
    expect(netSubsSummary(l.state, '2028-01-01').total).toBe(0);
    expect(alertsFor(l.state, '2028-01-01').map((a) => a.id)).not.toContain('netsubs-expired');
    ok(l);

    // الحذف ما بيمس الفواتير
    l.deleteNetSub('s');
    expect(l.state.netSubs!['s']).toBeUndefined();
    expect(l.state.invoices).toHaveLength(2);
    ok(l);
  });

  it('rebuilds the same from events', () => {
    const events: unknown[] = [];
    const l = new Ledger((e) => events.push(e));
    l.createCompany({ name: 'محل', activity: 'mobile', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('mobile'), defaultTaxes());
    l.saveParty({ id: 'p', kind: 'customer', name: 'أبو أحمد' });
    l.setRate({ date: '2026-01-01', currency: 'USD', kind: 'market', rate: 120 });
    l.saveNetSub({ id: 's', partyId: 'p', plan: 'فضائي 10 ميغا', price: 100, currency: 'USD', months: 1, start: '2026-11-01' });
    l.renewNetSub('s', { date: '2026-11-01', paid: 100 });
    const replay = emptyState();
    for (const e of events) applyEvent(replay, structuredClone(e) as never);
    expect(replay.netSubs).toEqual(l.state.netSubs);
  });
});

// استيراد المشتركين من Excel أو تصدير RADIUS (CSV)
import { parseNetSubRows, parseImportDate } from '../src/core';
import { readCsv } from '../src/app/csv-read';

describe('import subscribers (Excel / RADIUS)', () => {
  it('reads a RADIUS CSV export (MikroTik User Manager style) and Arabic Excel headers', () => {
    const csv = '﻿username;password;actual-profile;comment;phone;expiration;Framed-IP-Address;Calling-Station-Id;disabled\r\nahmad1;x;"4M";أبو أحمد;0944000000;Jan 31 2027 00:00:00;10.0.0.5;AA:BB:CC:DD:EE:01;false\r\nsamer;y;8M;;0933111222;2026/12/15;;;true\r\n';
    const rows = readCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]!['actual-profile']).toBe('4M');
    const p = parseNetSubRows(rows);
    expect(p.rows[0]).toMatchObject({ name: 'أبو أحمد', username: 'ahmad1', plan: '4M', phone: '0944000000', paidUntil: '2027-01-31', ip: '10.0.0.5', device: 'AA:BB:CC:DD:EE:01' });
    expect(p.rows[0]!.stopped).toBeUndefined();
    // بدون اسم: اسم المستخدم بيصير الاسم، و disabled=true = موقوف
    expect(p.rows[1]).toMatchObject({ name: 'samer', plan: '8M', paidUntil: '2026-12-15', stopped: true });
    const ar = parseNetSubRows([{ 'اسم المشترك': 'محمد', 'الباقة': '10 ميغا', 'السعر': '35,000', 'مدفوع لحد': '15/01/2027', 'الهاتف': '0955' }, { 'اسم المشترك': 'بلا باقة' }]);
    expect(ar.rows).toEqual([{ name: 'محمد', plan: '10 ميغا', price: '35000', paidUntil: '2027-01-15', phone: '0955' }]);
    expect(ar.problems[0]).toContain('بلا باقة');
    // ملف زبون: «الاسم الأول / الاسم الأخير / الباقة الحالية / سعر الشهر بالدولار / تاريخ انتهاء الاشتراك»
    const z = parseNetSubRows([{ 'الاسم الأول': 'مجموعة زرقش', 'الاسم الأخير': '', 'الباقة الحالية': '5M', 'سعر الشهر بالدولار': '10', 'تاريخ انتهاء الاشتراك': '2027-01-05' }, { 'الاسم الأول': 'عصوب', 'الاسم الأخير': 'النجار', 'الباقة الحالية': '10M' }]);
    expect(z.problems).toEqual([]);
    expect(z.rows).toEqual([
      { name: 'مجموعة زرقش', plan: '5M', price: '10', paidUntil: '2027-01-05' },
      { name: 'عصوب النجار', plan: '10M' },
    ]);
    expect(parseImportDate(46400)).toMatch(/^2027-0[1-2]-\d\d$/); // رقم Excel التسلسلي
  });

  it('imports: links customers by phone or name, creates the rest, updates by username, all or nothing', () => {
    const l = shop();
    const base = { plan: '4 ميغا', price: 2500000, currency: 'SYP', months: 1, start: '2026-11-01' };
    const r = l.importNetSubs([
      { ...base, name: 'اسم تاني', phone: '+963 944 000 000', username: 'ahmad1', paidUntil: '2026-12-01' }, // نفس رقم أبو أحمد
      { ...base, name: 'سامر', username: 'samer', plan: '8 ميغا', price: 4000000 },
    ]);
    expect(r).toEqual({ added: 2, updated: 0, newParties: 1 });
    const subs = Object.values(l.state.netSubs ?? {});
    expect(subs.find((s) => s.username === 'ahmad1')).toMatchObject({ partyId: 'p', paidUntil: '2026-12-01' });
    // إعادة الاستيراد بتاريخ جديد: تحديث مش تكرار
    const again = l.importNetSubs([{ ...base, name: 'أبو أحمد', username: 'AHMAD1', paidUntil: '2027-01-01' }]);
    expect(again).toEqual({ added: 0, updated: 1, newParties: 0 });
    expect(Object.values(l.state.netSubs ?? {})).toHaveLength(2);
    expect(Object.values(l.state.netSubs ?? {}).find((s) => s.username?.toLowerCase() === 'ahmad1')!.paidUntil).toBe('2027-01-01');
    // سطر غلط: ولا شي بينحفظ
    const before = Object.keys(l.state.parties).length;
    expect(() => l.importNetSubs([{ ...base, name: 'جديد' }, { ...base, name: 'غلط', currency: 'XXX' }])).toThrow(/السطر 2/);
    expect(Object.keys(l.state.parties).length).toBe(before);
    ok(l);
  });
});

describe('netsub import: SAS-style export', () => {
  it('takes «الباقة الحالية» not the temporary speed column, and reads «معطّل»', () => {
    const rows = [
      { 'إسم المستخدم': 'u1', 'سرعة مؤقتة حتى تاريخ': '', 'الباقة الاساسية': '2M', 'الباقة الحالية': '3M', 'تاريخ الانتهاء': '2027-01-01 11:00:00', 'سعر اشتراك ثابت': '', 'الإسم الأول': 'فارس', 'الاسم الأخير': 'فرهود', 'اخر عنوان ايبي': '10.0.0.9', 'الحالة': 'معطّل', 'عنوان IP ثابت': '10.0.0.5', 'الموبايل': '0999' },
      { 'إسم المستخدم': 'u2', 'سرعة مؤقتة حتى تاريخ': '', 'الباقة الاساسية': '5M', 'الباقة الحالية': '5M', 'تاريخ الانتهاء': '2027-02-01 11:00:00', 'سعر اشتراك ثابت': '', 'الإسم الأول': 'سامر', 'الاسم الأخير': '', 'اخر عنوان ايبي': '', 'الحالة': 'مفعّل', 'عنوان IP ثابت': '', 'الموبايل': '' },
    ];
    const p = parseNetSubRows(rows);
    expect(p.problems).toEqual([]);
    expect(p.rows.map((r) => [r.name, r.plan, r.paidUntil, !!r.stopped])).toEqual([
      ['فارس فرهود', '3M', '2027-01-01', true],
      ['سامر', '5M', '2027-02-01', false],
    ]);
    expect(p.rows[0]!.ip).toBe('10.0.0.5');
  });
});

describe('renewing a dollar plan paid in lira', () => {
  it('cash goes to the lira box at today\'s rate', () => {
    const l = shop();
    l.setRate({ date: '2026-12-25', currency: 'USD', kind: 'market', rate: 120 });
    l.saveAccount({ id: '1112', name: 'صندوق الليرة', type: 'asset', parentId: '11', currency: 'SYP', isGroup: false });
    l.saveNetSub({ id: 'u', partyId: 'p', plan: '4M', price: 1000, currency: 'USD', months: 1, start: '2026-11-25', paidUntil: '2026-12-25' }); // 10$
    const { invoice } = l.renewNetSub('u', { date: '2026-12-25', months: 1, paid: 1000, cashAccountId: '1112' });
    expect(invoice.currency).toBe('USD');
    const box = l.state.entries.flatMap((e) => e.lines).filter((x) => x.accountId === '1112').reduce((t, x) => t + x.debit - x.credit, 0);
    expect(box).toBe(120_000); // 1,200 ل.س
    expect(partyBalance(l.state, 'p').base).toBe(0);
    ok(l);
  });
});
