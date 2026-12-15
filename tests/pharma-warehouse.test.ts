import { expect, it } from 'vitest';
import { ACTIVITIES, Ledger, alertsFor, chartFor, defaultTaxes, healthCheck, startCurrencies, trialBalance } from '../src/core';

// صاحب المشروع: «جهز قسم مستودع أدوية»
it('pharma warehouse activity with demo: batches, pharmacies on credit, consumer price', () => {
  expect(ACTIVITIES.pharmawarehouse.features).toEqual(expect.arrayContaining(['batches', 'salesmen', 'priceTiers', 'priceList']));
  for (const base of ['SYP', 'TRY', 'USD']) {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'مستودع', activity: 'pharmawarehouse', baseCurrency: base, fiscalYearStart: '01-01' }, startCurrencies(base), chartFor('pharmawarehouse', base), defaultTaxes(base));
    l.loadDemoData();
    const tb = trialBalance(l.state);
    expect(tb.totalDebit).toBe(tb.totalCredit);
    expect(healthCheck(l.state).issues.filter((i) => i.level === 'error')).toEqual([]);
    const sales = l.state.invoices.filter((i) => i.kind === 'sale');
    expect(sales.length).toBe(6);
    expect(sales.every((i) => i.partyId && i.salesman)).toBe(true);
    expect(sales.some((i) => i.dueDate)).toBe(true);
    expect(alertsFor(l.state, new Date().toISOString().slice(0, 10)).filter((a) => a.level === 'bad').map((a) => a.id)).toEqual([]);
    expect(l.state.items['w-para']!.consumerPrice).toBeGreaterThan(l.state.items['w-para']!.price);
    expect(l.state.info?.print?.showConsumerPrice).toBe(true);
  }
});
