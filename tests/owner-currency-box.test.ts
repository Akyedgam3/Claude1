import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { execute } from '../src/app/executor';
import { DEFAULT_CURRENCIES, chartFor } from '../src/core';
import { CompanyStore } from '../src/storage/company-store';

// المالك صندوقه «الصندوق»: البيع بالدولار لازم ينزل بصندوق الدولار، مش بالصندوق العام
it('owner sale in a currency with its own box goes to that box', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wazn-curbox-'));
  const opts = { info: { name: 'محل', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, currencies: DEFAULT_CURRENCIES, accounts: chartFor('general'), owner: { username: 'admin', displayName: 'المالك', password: 'secret123' } };
  const store = CompanyStore.create(dir, opts).store;
  const l = store.ledger;
  l.saveUser({ ...store.user, cashAccountId: '1101' } as never);
  const day = new Date().toISOString().slice(0, 10);
  l.setRate({ currency: 'USD', date: day, rate: 150, kind: 'market' });
  execute(store, store.user, 'saveItem', [{ id: 'a', code: '1', name: 'شاحن', kind: 'service', unit: 'قطعة', price: 700, priceCurrency: 'USD' }]);
  const boxOf = (): string | undefined => l.state.entries.filter((e) => e.source?.type === 'invoice').slice(-1).flatMap((e) => e.lines).find((x) => x.debit > 0 && x.accountId.startsWith('110'))?.accountId;
  execute(store, l.state.users[store.user.id]!, 'postInvoice', [{ kind: 'sale', date: day, partyId: null, currency: 'USD', lines: [{ itemId: 'a', qty: 1, price: 700 }], paid: 700 }]);
  expect(boxOf()).toBe('1108');
  execute(store, l.state.users[store.user.id]!, 'postInvoice', [{ kind: 'sale', date: day, partyId: null, lines: [{ itemId: 'a', qty: 1, price: 105000 }], paid: 105000 }]);
  expect(boxOf()).toBe('1101');
  store.close();
});
