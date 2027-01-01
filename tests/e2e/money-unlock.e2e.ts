import { expect, test } from '@playwright/test';
import { activate, createCompany, launch } from './helpers';

// صاحب المشروع: «زر اخفاء الارقام حطله كلمة مرور»: الإخفاء كبسة، والإظهار بكلمة سر الحساب
test('showing hidden numbers asks for the account password', async () => {
  const { page, close } = await launch();
  try {
    await activate(page);
    await createCompany(page, { name: 'محل', activity: 'تجارة عامة', password: 'secret123' });
    const btn = page.locator('[data-money-toggle]');
    await btn.click();
    await expect(btn).toContainText('إظهار الأرقام');
    await btn.click();
    const form = page.locator('[data-money-unlock]');
    await expect(form).toBeVisible();
    await form.locator('input').fill('wrongpass');
    await form.getByRole('button', { name: 'إظهار' }).click();
    await expect(form).toContainText('كلمة السر غلط');
    await expect(btn).toContainText('إظهار الأرقام');
    await form.locator('input').fill('secret123');
    await form.getByRole('button', { name: 'إظهار' }).click();
    await expect(form).toBeHidden();
    await expect(btn).toContainText('إخفاء الأرقام');
  } finally {
    await close();
  }
});
