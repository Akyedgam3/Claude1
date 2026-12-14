import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { issueLicense } from '../../src/license/license';
import { refCodeOf } from '../../src/license/referral';
import { createCompany, launch } from './helpers';

// «جيب جارك»: الجديد بيكتب كود صاحبو وقت التفعيل، والمشترك بيلاقي كودو بالإعدادات ← الترخيص
const devKey = fs.readFileSync('dev-keys/license-private.dev.pem', 'utf8');

function fakePanel() {
  const got: { ref?: string }[] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/api/contacts') return res.end(JSON.stringify({ team: [], agents: [] }));
      if (req.url === '/api/redeem') {
        const j = JSON.parse(body) as { machineIds: string[]; ref?: string };
        got.push({ ...(j.ref ? { ref: j.ref } : {}) });
        const now = new Date();
        const key = issueLicense({ id: 'paid-ref-1', customer: 'محل الدهانات', machineId: j.machineIds[0]!, plan: 'annual', devices: 2, offlineDays: 7, issuedAt: now, expiresAt: new Date(now.getTime() + 365 * 86_400_000) }, devKey);
        return res.end(JSON.stringify({ key }));
      }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  return new Promise<{ url: string; got: typeof got; close: () => void }>((ok) => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, got, close: () => server.close() })));
}

test('friend code goes with the activation; the referral card shows my own code', async () => {
  const panel = await fakePanel();
  process.env['MIZAN_REDEEM_URL'] = `${panel.url}/api/redeem`;
  const a = await launch();
  try {
    const p = a.page;
    await p.getByLabel('كود صاحبك').first().fill('ab c23d');
    await p.locator('textarea').fill('ABCD-EFGH-JKMN-PQRS');
    await p.getByRole('button', { name: 'تفعيل', exact: true }).click();
    await expect(p.getByText('شركة جديدة')).toBeVisible({ timeout: 20000 });
    expect(panel.got).toEqual([{ ref: 'ABC23D' }]);
    await createCompany(p, { name: 'محل الدهانات', activity: 'تجارة عامة' });
    await p.locator('.sidebar, nav').getByText('الإعدادات').first().click();
    await p.getByRole('tab', { name: 'الترخيص' }).or(p.getByRole('button', { name: 'الترخيص' })).first().click();
    const card = p.locator('.referral-card');
    await expect(card).toContainText('جيب جارك');
    await expect(card.locator('.referral-code strong')).toHaveText(refCodeOf('paid-ref-1'));
    await expect(card.getByRole('button', { name: 'ابعتو عالواتساب' })).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    await p.screenshot({ path: 'test-results/screens/referral-card.png' });
  } finally {
    delete process.env['MIZAN_REDEEM_URL'];
    await a.close();
    panel.close();
  }
});
