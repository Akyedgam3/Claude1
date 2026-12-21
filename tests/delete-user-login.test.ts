import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { execute } from '../src/app/executor';
import { DEFAULT_CURRENCIES, chartFor } from '../src/core';
import { CompanyStore, peekCompany } from '../src/storage/company-store';

// زبون: «عم يبينلي مستخدم بشاشة الدخول ومش موجود بالمستخدمين، بدي احذفو»: الحذف كان يخلّي اسمو بسلسلة المفاتيح
it('a deleted user disappears from the login screen, and old leftovers are cleaned on open', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wazn-deluser-'));
  const opts = { info: { name: 'محل', baseCurrency: 'SYP', fiscalYearStart: '01-01' }, currencies: DEFAULT_CURRENCIES, accounts: chartFor('general'), owner: { username: 'admin', displayName: 'المالك', password: 'secret123' } };
  const store = CompanyStore.create(dir, opts).store;
  const cashier = (id: string, username: string) => ({ id, username, displayName: username, role: 'cashier', active: true, permissions: [] });
  execute(store, store.user, 'createUser', [cashier('u1', 'Hashem'), 'pass1234']);
  execute(store, store.user, 'createUser', [cashier('u2', 'Sami'), 'pass1234']);
  expect(peekCompany(dir).usernames).toEqual(['admin', 'Hashem', 'Sami']);
  execute(store, store.user, 'deleteUser', ['u1']);
  expect(peekCompany(dir).usernames).toEqual(['admin', 'Sami']);

  // بقايا من نسخة قديمة: مستخدم انحذف من الدفتر وضل اسمو بالملف
  store.ledger.deleteUser('u2');
  store.close();
  expect(peekCompany(dir).usernames).toContain('Sami');
  const again = CompanyStore.open(dir, { username: 'admin', password: 'secret123' });
  expect(peekCompany(dir).usernames).toEqual(['admin']);
  again.close();
});
