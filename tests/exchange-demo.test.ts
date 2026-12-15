import { expect, it } from 'vitest';
import { Ledger, chartFor, defaultTaxes, healthCheck, startCurrencies, trialBalance } from '../src/core';

// زبون: «حددت بيانات تجريبية بشركة صرافة وطلعلي فواتير مبيع، ما حسيتو مخصص»
it('exchange demo has fx deals and remittances, no goods or sales invoices', () => {
  for (const base of ['SYP', 'TRY', 'SAR']) {
    const l = new Ledger(() => {});
    l.createCompany({ name: 'صرافة', activity: 'exchange', baseCurrency: base, fiscalYearStart: '01-01' }, startCurrencies(base), chartFor('exchange', base), defaultTaxes(base));
    l.loadDemoData();
    const tb = trialBalance(l.state);
    expect(tb.totalDebit).toBe(tb.totalCredit);
    expect(healthCheck(l.state).issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(l.state.invoices).toHaveLength(0);
    expect(Object.keys(l.state.items)).toHaveLength(0);
    expect(Object.keys(l.state.fxDeals ?? {}).length).toBeGreaterThanOrEqual(10);
    expect(l.state.fxBoard?.rates.length).toBeGreaterThanOrEqual(4);
    expect(Object.values(l.state.remittances ?? {}).map((r) => r.status).sort()).toEqual(['delivered', 'delivered', 'pending', 'pending']);
  }
});
