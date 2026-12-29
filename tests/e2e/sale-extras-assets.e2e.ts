import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick, toast } from './helpers';

// طلب زبون: شراء عدد وآلات على الأصول الثابتة، شحن للمحافظات على فاتورة المبيع، وتعديل راتب مدفوع
test('purchase line on a fixed asset, shipping cost on a sale, edit a paid salary', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'معمل الحلو', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const st = async () => (await page.evaluate(() => (window as any).mizan.invoke('company:state'))).state;
    await call('saveParty', { id: 'sup', kind: 'supplier', name: 'المورد' });
    await call('saveParty', { id: 'c', kind: 'customer', name: 'زبون حلب' });
    await call('saveItem', { id: 'a', code: 'A', name: 'علبة حلو', kind: 'stock', unit: 'علبة', price: 500000, priceCurrency: 'SYP' });
    await call('adjustStock', { kind: 'opening', date: '2026-01-01', lines: [{ itemId: 'a', qty: 50, unitCost: 200000 }] });

    // شراء: «عدد وآلات للمعمل» على «أجهزة ومعدات»
    await nav(page, 'فاتورة شراء');
    await pick(page, page.locator('.field', { hasText: 'المورد' }).locator('.with-button input').first(), 'المورد');
    const row = page.locator('table.lines tbody tr').first();
    await row.locator('input.line-desc').fill('عدد وآلات للمعمل');
    await row.locator('[data-line-account]').selectOption('1202');
    await row.locator('.qty-cell input').first().fill('2');
    await row.locator('td[data-label="السعر"] input').fill('1000');
    await page.getByRole('button', { name: /حفظ الفاتورة/ }).click();
    await toast(page, 'تم حفظ');
    let s = await st();
    expect(s.invoices.at(-1).lines[0].accountId).toBe('1202');

    // مبيع مع شحن لحلب من الصندوق على «نقل ومواصلات»
    await nav(page, 'فاتورة مبيع');
    await pick(page, page.locator('.field', { hasText: /العميل|الزبون/ }).locator('.with-button input').first(), 'زبون حلب');
    const r0 = page.locator('table.lines tbody tr').first();
    await pick(page, r0.locator('.with-button input').first(), 'علبة حلو');
    await r0.locator('.qty-cell input').first().fill('2');
    await page.locator('[data-extra-add]').click();
    const box = page.locator('.extra-costs');
    await box.locator('.field', { hasText: 'المبلغ' }).locator('input').fill('700');
    await expect(box.locator('[data-extra-account]')).toHaveValue('5206');
    await page.getByRole('button', { name: /حفظ الفاتورة/ }).click();
    await toast(page, 'تم حفظ');
    s = await st();
    const sale = s.invoices.at(-1);
    expect(sale.extras[0]).toMatchObject({ accountId: '5206', pay: 'cash' });

    // تعديل راتب مدفوع
    await call('saveEmployee', { id: 'e', name: 'براء', salary: 2000000, payPeriod: 'monthly', active: true });
    await call('employeeMove', { employeeId: 'e', kind: 'payment', amount: 150000, date: '2026-12-24' });
    await nav(page, 'الشركاء والموظفين');
    await page.locator('.segmented button', { hasText: 'الموظفين والرواتب' }).click();
    await page.locator('tr', { hasText: 'براء' }).first().locator('td').first().click();
    await page.locator('[data-move-edit]').first().click();
    await page.locator('[data-move-amount]').fill('2500');
    await page.locator('[data-move-save]').click();
    await toast(page, 'تعدّلت الحركة');
    s = await st();
    const live = s.entries.filter((e: any) => e.source?.type === 'employee' && !e.voidOf && !s.entries.some((x: any) => x.voidOf === e.id));
    expect(live).toHaveLength(1);
    expect(live[0].lines.reduce((t: number, l: any) => t + l.baseDebit, 0)).toBe(250000);
  } finally {
    await close();
  }
});
