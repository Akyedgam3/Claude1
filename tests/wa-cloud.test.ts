import { describe, expect, it } from 'vitest';
import { cleanWaConfig, publicWaConfig, waCloudSend, WA_GRAPH } from '../src/app/wa-cloud';
import { DEFAULT_CURRENCIES, Ledger, chartFor, collectDue, defaultTaxes, lastCollectSlot, scheduledCollectRows, validCollectPlan, whatsappGroupLink, type CollectPlan } from '../src/core';

// المطالبة التلقائية: الربط الرسمي مع ميتا، الجدولة، ومجموعات الواتساب

const cfg = cleanWaConfig({ phoneId: ' 1234567890 ', token: 'EAAG' + 'x'.repeat(40), template: 'debt_reminder', lang: 'ar' });

describe('WhatsApp Cloud API', () => {
  it('validates the settings and never shows the token', () => {
    expect(cfg.phoneId).toBe('1234567890');
    expect(publicWaConfig(cfg)).toEqual({ phoneId: '1234567890', template: 'debt_reminder', lang: 'ar', hasToken: true });
    expect(() => cleanWaConfig({ ...cfg, template: 'Debt Reminder' })).toThrow(/القالب/);
    expect(() => cleanWaConfig({ ...cfg, token: 'short' })).toThrow(/الرمز|رمز/);
    // فاضي = بيضل الرمز القديم
    expect(cleanWaConfig({ ...cfg, token: '' }, cfg).token).toBe(cfg.token);
  });

  it('sends a template with name, amount and shop', async () => {
    let got: { url: string; init: { headers: Record<string, string>; body: string } } | null = null;
    const ok = await waCloudSend(async (url, init) => ((got = { url, init }), { ok: true, status: 200, json: async () => ({ messages: [{ id: 'wamid.1' }] }) }), cfg, '963933111222', ['أبو خالد', '43 $', 'محل']);
    expect(ok).toEqual({ ok: true, id: 'wamid.1' });
    expect(got!.url).toBe(`${WA_GRAPH}/1234567890/messages`);
    expect(got!.init.headers['Authorization']).toBe(`Bearer ${cfg.token}`);
    const body = JSON.parse(got!.init.body);
    expect(body).toMatchObject({ messaging_product: 'whatsapp', to: '963933111222', type: 'template', template: { name: 'debt_reminder', language: { code: 'ar' } } });
    expect(body.template.components[0].parameters.map((p: { text: string }) => p.text)).toEqual(['أبو خالد', '43 $', 'محل']);
  });

  it('explains Meta errors', async () => {
    const fail = (code: number, status = 400) => waCloudSend(async () => ({ ok: false, status, json: async () => ({ error: { code, message: 'x' } }) }), cfg, '963933111222', ['a', 'b', 'c']);
    expect(await fail(190, 401)).toEqual({ ok: false, error: expect.stringMatching(/رمز الوصول/) });
    expect(await fail(132001)).toEqual({ ok: false, error: expect.stringMatching(/القالب/) });
    expect(await waCloudSend(async () => { throw new Error('offline'); }, cfg, '963933111222', [])).toEqual({ ok: false, error: expect.stringMatching(/إنترنت/) });
    expect(await waCloudSend(async () => ({ ok: true, status: 200, json: async () => ({}) }), cfg, '12', [])).toEqual({ ok: false, error: 'رقم غير صالح' });
  });
});

describe('schedule', () => {
  const plan: CollectPlan = { days: [1, 4], time: '10:00', filter: 'late', gapDays: 3 };
  // 2026-12-17 = خميس
  it('fires once per slot, not for slots missed long ago', () => {
    expect(lastCollectSlot(plan, new Date(2026, 11, 17, 9, 0))!.getDate()).toBe(14); // الإثنين قبل
    expect(lastCollectSlot(plan, new Date(2026, 11, 17, 10, 5))!.getDate()).toBe(17);
    expect(collectDue(plan, undefined, new Date(2026, 11, 17, 10, 5))).toBe(true);
    expect(collectDue(plan, new Date(2026, 11, 17, 10, 1).toISOString(), new Date(2026, 11, 17, 10, 5))).toBe(false);
    expect(collectDue(plan, new Date(2026, 11, 14, 10, 1).toISOString(), new Date(2026, 11, 17, 10, 5))).toBe(true);
    // الأربعاء: آخر موعد الإثنين من يومين، فات = ما منشغّله
    expect(collectDue(plan, undefined, new Date(2026, 11, 16, 12, 0))).toBe(false);
    expect(collectDue(undefined, undefined, new Date())).toBe(false);
    expect(validCollectPlan(plan)).toBe(true);
    expect(validCollectPlan({ ...plan, time: '25:00' })).toBe(false);
    expect(validCollectPlan({ ...plan, days: [7] })).toBe(false);
  });

  it('saves the plan only if valid, and records runs', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    l.updateCompany({ collectPlan: plan });
    expect(l.state.info?.collectPlan).toEqual(plan);
    expect(() => l.updateCompany({ collectPlan: { ...plan, gapDays: 0 } })).toThrow();
    l.markCollectRan('2026-12-17T08:00:00.000Z');
    expect(l.state.collectRanAt).toBe('2026-12-17T08:00:00.000Z');
  });

  it('includes WhatsApp groups and respects the gap', () => {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'محل', activity: 'general', baseCurrency: 'USD', fiscalYearStart: '01-01' }, DEFAULT_CURRENCIES, chartFor('general'), defaultTaxes());
    l.saveParty({ id: 'g', kind: 'customer', name: 'مجموعة', debtDue: '2026-12-01', waGroup: 'https://chat.whatsapp.com/AbCdEf1234567890' });
    l.saveParty({ id: 'n', kind: 'customer', name: 'بلا شي', debtDue: '2026-12-01' });
    l.saveItem({ id: 'a', code: 'A', name: 'مادة', kind: 'service', unit: 'قطعة', price: 1000, priceCurrency: 'USD' });
    for (const p of ['g', 'n']) l.postInvoice({ kind: 'sale', date: '2026-11-20', partyId: p, paid: 0, lines: [{ itemId: 'a', qty: 1, price: 1000 }] });
    expect(scheduledCollectRows(l.state, plan, '2026-12-17').map((r) => r.party.id)).toEqual(['g']);
    l.markReminded('g', '2026-12-15T08:00:00.000Z');
    expect(scheduledCollectRows(l.state, plan, '2026-12-17')).toEqual([]);
    expect(scheduledCollectRows(l.state, plan, '2026-12-18').map((r) => r.party.id)).toEqual(['g']);
    expect(() => l.saveParty({ id: 'x', kind: 'customer', name: 'غلط', waGroup: 'https://example.com/x' })).toThrow(/مجموعة/);
  });

  it('normalises group links', () => {
    expect(whatsappGroupLink('chat.whatsapp.com/AbCdEf1234567890')).toBe('https://chat.whatsapp.com/AbCdEf1234567890');
    expect(whatsappGroupLink(' https://chat.whatsapp.com/invite/AbCdEf1234567890?x=1 ')).toBe('https://chat.whatsapp.com/AbCdEf1234567890');
    expect(whatsappGroupLink('https://wa.me/963933')).toBeNull();
  });
});
