import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, pick, toast } from './helpers';

// تأكيد: نشاط «صيانة موبايلات» بيطلع فيه قسم «أوامر الصيانة» وبتقدر تبيع (تفوتر) صيانة جوال
test('phone repair shop: repairs section shows and a repair can be invoiced', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل تك فون', activity: 'صيانة موبايلات' });

    // قسم «أوامر الصيانة» موجود بالقائمة (الميزة مفعّلة من النشاط)
    await nav(page, 'أوامر الصيانة');
    await expect(page.locator('.page-header')).toContainText('الإصلاح');

    // قطعة (شاشة)
    await nav(page, 'المواد');
    await page.getByRole('button', { name: /قطعة جديد|مادة جديد/ }).click();
    const m = page.locator('.modal');
    await m.locator('.field', { hasText: 'الاسم' }).first().locator('input').fill('شاشة ايفون 11');
    await m.getByRole('button', { name: 'الأسعار والوحدات' }).click();
    await m.locator('.field:has-text("سعر المبيع") input, .tier-prices label:has-text("مفرق") input').first().fill('400000');
    await m.getByRole('button', { name: 'حفظ' }).click();
    await toast(page, 'تم الحفظ');

    // زبون ومورد
    await nav(page, 'العملاء والموردون');
    for (const [name, kind] of [['أبو حسن', 'customer'], ['مستودع القطع', 'supplier']] as const) {
      await page.getByRole('button', { name: 'إضافة', exact: true }).click();
      await m.locator('.field', { hasText: 'الاسم' }).locator('input').fill(name);
      await m.locator('select').first().selectOption(kind);
      await m.getByRole('button', { name: 'حفظ' }).click();
      await toast(page, 'تم الحفظ');
    }

    // شراء القطعة حتى يصير إلها رصيد بالمخزون (وإلا البيع بالسالب مرفوض افتراضياً)
    await nav(page, 'فاتورة شراء');
    await pick(page, page.locator('.field', { hasText: 'المورد' }).locator('input').first(), 'القطع');
    await pick(page, page.locator('table.lines .picker input').first(), 'شاشة');
    const prow = page.locator('table.lines tbody tr').first();
    await prow.locator('input.num-input').nth(0).fill('3');
    await prow.locator('input.num-input').nth(1).fill('300000');
    await page.getByRole('button', { name: /حفظ الفاتورة/ }).click();
    await toast(page, 'تم حفظ فاتورة شراء رقم 1');

    // جهاز (موبايل) وأمر صيانة
    await nav(page, 'السيارات والأجهزة');
    await page.getByRole('button', { name: /جهاز جديد|سيارة جديد/ }).click();
    await pick(page, m.locator('.picker input').first(), 'حسن');
    await m.locator('.field', { hasText: 'الماركة' }).locator('input').fill('ايفون');
    await m.locator('.field', { hasText: 'الطراز' }).locator('input').fill('11');
    await m.getByRole('button', { name: 'حفظ' }).click();
    await toast(page, 'تم الحفظ');

    await nav(page, 'أوامر الصيانة');
    await page.getByRole('button', { name: /أمر إصلاح جديد|أمر صيانة جديد/ }).click();
    await pick(page, page.locator('.field', { hasText: /الجهاز|السيارة/ }).locator('.picker input'), 'ايفون');
    await page.locator('.field', { hasText: 'شكوى الزبون' }).locator('textarea').fill('تبديل شاشة مكسورة');
    await pick(page, page.locator('section', { hasText: 'القطع المستخدمة' }).locator('.picker input'), 'شاشة');
    await page.getByRole('button', { name: '+ أضف عملاً' }).click();
    const labor = page.locator('section', { hasText: 'أجور اليد' }).locator('tbody tr').first();
    await labor.locator('input').nth(0).fill('أجور تركيب');
    await labor.locator('input').nth(2).fill('50000');
    // قطعة من برّا أخدناها من الموزع بالدين: رأس مالها على حسابو
    await page.getByRole('button', { name: '+ قطعة من برّا' }).click();
    const ext = page.locator('section', { hasText: 'أجور اليد' }).locator('tbody tr').nth(1);
    await ext.locator('input').nth(0).fill('قطعة: فليكس شحن');
    await ext.locator('input').nth(1).fill('20000');
    await ext.locator('[data-labor-from]').selectOption({ label: 'دين على: مستودع القطع' });
    await ext.locator('input').nth(2).fill('35000');
    await page.locator('.page-header').getByRole('button', { name: 'حفظ' }).click();
    await toast(page, 'تم حفظ أمر الإصلاح رقم 1');

    // البيع = تسليم وفوترة
    await page.getByRole('button', { name: 'تسليم وفوترة' }).click();
    await expect(m).toContainText('المطلوب');
    await m.locator('.field', { hasText: 'المقبوض' }).locator('input').fill('485000');
    await m.getByRole('button', { name: 'إصدار الفاتورة' }).click();
    await toast(page, 'تم إنشاء فاتورة رقم 1');
    await expect(page.locator('.invoice-doc')).toContainText('شاشة ايفون 11');
    // رأس مال الفليكس نزل على حساب الموزع
    const st = ((await page.evaluate(() => (window as any).mizan.invoke('company:state'))) as any).state;
    const sup = Object.values(st.parties as Record<string, { id: string; name: string }>).find((p) => p.name === 'مستودع القطع')!;
    const inv = st.invoices.at(-1);
    expect(inv.lines.find((l: { description: string }) => l.description.includes('فليكس'))).toMatchObject({ outParty: sup.id });
    const owed = st.entries.flatMap((e: { lines: { partyId?: string; credit?: number; debit?: number }[] }) => e.lines).filter((l: { partyId?: string }) => l.partyId === sup.id).reduce((a: number, l: { credit?: number; debit?: number }) => a + (l.credit ?? 0) - (l.debit ?? 0), 0);
    expect(owed).toBeGreaterThan(0);
  } finally {
    await close();
  }
});
