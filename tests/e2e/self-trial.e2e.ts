import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { issueLicense } from '../../src/license/license';
import { SELF_TRIAL_NAME } from '../../src/license/format';
import { createCompany, launch } from './helpers';

// «جرّب 7 أيام»: الزبون بيفعّل لحالو من أول شاشة، بيشوف كم يوم باقي، ولما تخلص بتطلعلو أرقامنا والوكلاء
const devKey = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');
const CONTACTS = { team: [{ name: 'فريق وزن', phone: '+963 900 000 001' }], agents: [{ name: 'وكيل زاجل', phone: '0999 111 222', city: 'إدلب' }] };

function fakePanel(expiredDaysAgo: number | null) {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/api/contacts') return res.end(JSON.stringify(CONTACTS));
      if (req.url === '/api/trial') {
        const { machineIds, name } = JSON.parse(body) as { machineIds: string[]; name?: string };
        if (name !== 'محل التجربة') { res.statusCode = 400; return res.end(JSON.stringify({ error: 'الاسم ما وصل' })); }
        const now = Date.now();
        const issued = expiredDaysAgo === null ? new Date(now) : new Date(now - (7 + expiredDaysAgo) * 86_400_000);
        const key = issueLicense({ id: 't1', customer: SELF_TRIAL_NAME, machineId: machineIds[0]!, plan: 'monthly', devices: 1, offlineDays: 7, issuedAt: issued, expiresAt: new Date(issued.getTime() + 7 * 86_400_000) }, devKey);
        return res.end(JSON.stringify({ key }));
      }
      if (req.url === '/api/redeem') {
        const { machineIds } = JSON.parse(body) as { machineIds: string[] };
        const now = new Date();
        const key = issueLicense({ id: 'paid1', customer: 'محل الشوكولا', machineId: machineIds[0]!, plan: 'annual', devices: 2, offlineDays: 7, issuedAt: now, expiresAt: new Date(now.getTime() + 365 * 86_400_000) }, devKey);
        return res.end(JSON.stringify({ key }));
      }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  return new Promise<{ url: string; close: () => void }>((ok) => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => server.close() })));
}

test('try Wazn for 7 days from the first screen; the trial bar shows the days and the agents', async () => {
  const panel = await fakePanel(null);
  process.env['MIZAN_REDEEM_URL'] = `${panel.url}/api/redeem`;
  const a = await launch();
  try {
    const p = a.page;
    await p.getByLabel('اسم المحل').fill('محل التجربة');
    await p.getByLabel('رقم الموبايل').fill('0999 000 111');
    await p.getByRole('button', { name: 'ابدأ التجربة المجانية' }).click();
    await expect(p.getByText('شركة جديدة')).toBeVisible({ timeout: 20000 });
    await expect(p.getByText(/مرخّص لـ نسخة تجريبية/)).toBeVisible();
    await createCompany(p, { name: 'محل تجربة', activity: 'تجارة عامة' });
    const bar = p.locator('.trial-bar');
    await expect(bar).toContainText('باقي 7 أيام');
    await bar.getByRole('button', { name: 'اشترك هلق' }).click();
    await expect(p.locator('.modal .sales-contact', { hasText: 'وكيل زاجل' })).toBeVisible();
    await p.screenshot({ path: 'test-results/screens/trial-bar.png' });
    // اشترى قبل ما تخلص التجربة: الكود من نافذة «اشترك هلق»
    await p.getByLabel('كود التفعيل').fill('ABCD-EFGH-JKMN-PQRS');
    await p.locator('.modal').getByRole('button', { name: 'تفعيل' }).click();
    await expect(p.locator('.toast').last()).toContainText('صرت مشترك');
    await expect(p.locator('.trial-bar')).toHaveCount(0);
  } finally {
    delete process.env['MIZAN_REDEEM_URL'];
    await a.close();
    panel.close();
  }
});

test('when the trial is over the app shows our numbers and the agents', async () => {
  const panel = await fakePanel(1);
  process.env['MIZAN_REDEEM_URL'] = `${panel.url}/api/redeem`;
  const a = await launch();
  try {
    const p = a.page;
    await p.getByLabel('اسم المحل').fill('محل التجربة');
    await p.getByLabel('رقم الموبايل').fill('0999 000 111');
    await p.getByRole('button', { name: 'ابدأ التجربة المجانية' }).click();
    await expect(p.getByRole('heading', { name: 'خلصت فترة التجربة' })).toBeVisible({ timeout: 20000 });
    await expect(p.locator('.sales-contact', { hasText: 'وكيل زاجل' })).toContainText('إدلب');
    await expect(p.locator('.sales-contact', { hasText: 'فريق وزن' })).toContainText('+963 900 000 001');
    await p.screenshot({ path: 'test-results/screens/trial-over.png' });
  } finally {
    delete process.env['MIZAN_REDEEM_URL'];
    await a.close();
    panel.close();
  }
});
