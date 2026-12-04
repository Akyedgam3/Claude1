import { describe, expect, it } from 'vitest';
import { ACTIVITY_LIST, CURRENCY_CATALOG, Ledger, chartFor, defaultTaxes, startCurrencies, trialBalance } from '../src/core';

// شركة بأي عملة عربية أو تركية: التأسيس والبيانات التجريبية بيمشوا لكل الأنشطة
describe('any base currency', () => {
  for (const c of CURRENCY_CATALOG) {
    it(`${c.code}: company + demo data for every activity`, () => {
      for (const a of ACTIVITY_LIST) {
        const l = new Ledger(() => {});
        l.createCompany({ name: 'محل', activity: a.id, baseCurrency: c.code, fiscalYearStart: '01-01' }, startCurrencies(c.code), chartFor(a.id, c.code), defaultTaxes(c.code));
        try {
          l.loadDemoData();
        } catch (e) {
          throw new Error(`${c.code} ${a.id}: ${(e as Error).message}`);
        }
        const tb = trialBalance(l.state);
        expect(tb.totalDebit, `${c.code} ${a.id}`).toBe(tb.totalCredit);
      }
    });
  }
  it('names the cash box and VAT for the country', () => {
    expect(chartFor('general', 'SAR').find((x) => x.id === '1101')!.name).toBe('الصندوق (ريال سعودي)');
    expect(defaultTaxes('TRY')[0]).toMatchObject({ percent: 20, active: false });
    expect(startCurrencies('TRY').map((x) => x.code)).toEqual(['TRY', 'USD']);
    expect(startCurrencies('SYP').map((x) => x.code)).toEqual(['SYP', 'USD']);
  });
});
