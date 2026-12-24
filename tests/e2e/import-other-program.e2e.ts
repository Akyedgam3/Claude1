import path from 'node:path';
import ExcelJS from 'exceljs';
import { expect, test } from '@playwright/test';
import { activate, createCompany, launch, nav, toast } from './helpers';

// زبون جاي من برنامج تاني: ملف «جرد المواد» بأعمدة (رقم المادة، اسم المادة، الرصيد الكلي، آخر سعر شراء، الواحدة) بلا عمود عملة
// OTHER_XLSX=<ملف> بيستورد ملف حقيقي وبيطبع العدد والقيمة
test('import a stock-count Excel from another program (USD cost, no currency column)', async () => {
  const { app, page, home, close } = await launch();
  try {
    let file = process.env.OTHER_XLSX;
    if (!file) {
      file = path.join(home, 'jard.xlsx');
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('جرد المواد ');
      ws.addRow(['رقم', 'رقم المادة', 'اسم المادة', 'الكمية الداخلة', 'الكمية الخارجة', 'رصيد الفترة', 'الرصيد الكلي', 'آخر سعر شراء', 'القيمة', 'الواحدة', 'الحد الأعلى', 'الحد الأدنى', 'حد الطلب']);
      ws.addRow([1, 10058, 'بطارية شحن AA', 8, 2, 6, 6, 2, 12, 'قطعة', 0, 0, 0]);
      ws.addRow([2, 1220, 'لابتوب i5', 37, 34, 3, 3, 475, 1425, 'قطعة', 0, 0, 0]);
      ws.addRow([3, 12072, 'لصاقات احرف', 248, 220, 28, 28, 0.75, 21, 'قطعة', 0, 0, 0]);
      ws.addRow([4, 999, 'مادة خالصة', 5, 5, 0, 0, 10, 0, 'قطعة', 0, 0, 0]);
      await wb.xlsx.writeFile(file);
    }
    await activate(page);
    await createCompany(page, { name: 'محل الكمبيوتر', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    const day = new Date().toISOString().slice(0, 10);
    await call('setRate', { date: day, currency: 'USD', kind: 'market', rate: 120 });
    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as never;
    }, file);
    await nav(page, 'المواد');
    await page.getByRole('button', { name: 'استيراد من Excel' }).click();
    await expect(page.locator('.modal')).toContainText('بأي عملة');
    await page.locator('.modal button', { hasText: 'دولار' }).click();
    await toast(page, /تم استيراد/);
    const st = await page.evaluate(() => (window as any).mizan.invoke('company:state'));
    const items = Object.values(st.state.items) as { id: string; code: string; name: string; unit: string; priceCurrency: string }[];
    if (process.env.OTHER_XLSX) {
      const qty = items.reduce((n, i) => n + (st.state.stock[i.id]?.totalQty ?? 0), 0);
      const value = items.reduce((n, i) => n + (st.state.stock[i.id]?.value ?? 0), 0);
      console.log('items', items.length, 'qty', qty, 'value', value);
      return;
    }
    const lap = items.find((i) => i.code === '1220')!;
    expect(lap.name).toBe('لابتوب i5');
    expect(lap.unit).toBe('قطعة');
    expect(lap.priceCurrency).toBe('USD');
    expect(st.state.stock[lap.id].totalQty).toBe(3);
    // 3 × 475$ × 120 = 171,000 ل.س (بالقروش)
    expect(st.state.stock[lap.id].value).toBe(3 * 475 * 120 * 100);
    expect(st.state.stock[items.find((i) => i.code === '12072')!.id].totalQty).toBe(28);
    expect(items.find((i) => i.code === '999')).toBeTruthy();
  } finally {
    await close();
  }
});

// ملف بأعمدة وزن نفسها وعمود «العملة» = USD: التكلفة كانت تنحسب سوري وهي دولار
test('the currency column applies to the cost too', async () => {
  const { app, page, home, close } = await launch();
  try {
    const file = path.join(home, 'usd-cost.xlsx');
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('ورقة1');
    ws.addRow(['الاسم', 'الرمز', 'الواحدة', 'سعر المبيع', 'العملة', 'الباركود', 'التصنيف', 'الماركة', 'التعبئة', 'الكمية', 'التكلفة']);
    ws.addRow(['اودي-طرمبة ماء فيكا', 'VIK 079121014D', 'قطعة', 15, 'USD', null, 'اودي', 'VIKA', null, 3, 11.45]);
    ws.addRow(['مصفاة زيت', 'BRS 079198405D', 'قطعة', 9000, 'SYP', null, 'اودي', 'ADLR', null, 2, 6000]);
    await wb.xlsx.writeFile(file);
    await activate(page);
    await createCompany(page, { name: 'قطع سيارات', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('setRate', { date: new Date().toISOString().slice(0, 10), currency: 'USD', kind: 'market', rate: 120 });
    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as never;
    }, file);
    await nav(page, 'المواد');
    await page.getByRole('button', { name: 'استيراد من Excel' }).click();
    await toast(page, /تم استيراد/);
    const st = await page.evaluate(() => (window as any).mizan.invoke('company:state'));
    const items = Object.values(st.state.items) as { id: string; code: string; priceCurrency: string }[];
    const pump = items.find((i) => i.code === 'VIK 079121014D')!;
    expect(pump.priceCurrency).toBe('USD');
    // 3 × 11.45$ × 120 = 4,122 ل.س
    expect(st.state.stock[pump.id].value).toBe(Math.round(3 * 11.45 * 120 * 100));
    expect(st.state.stock[items.find((i) => i.code === 'BRS 079198405D')!.id].value).toBe(2 * 6000 * 100);
  } finally {
    await close();
  }
});

// ملف بأعمدة وزن (سعر المبيع، التكلفة) بلا عمود «العملة»: كان يدخل سوري بلا سؤال وهو دولار (زبون 24/12/2026)
test('a file with our columns but no currency column asks the currency', async () => {
  const { app, page, home, close } = await launch();
  try {
    const file = path.join(home, 'no-cur.xlsx');
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('ورقة1');
    ws.addRow(['الاسم', 'الرمز', 'سعر المبيع', 'الكمية', 'التكلفة']);
    ws.addRow(['شاشة 24', 'M24', 90, 2, 70]);
    await wb.xlsx.writeFile(file);
    await activate(page);
    await createCompany(page, { name: 'كمبيوترات', activity: 'تجارة عامة' });
    const call = (method: string, ...args: unknown[]) => page.evaluate(([mm, a]) => (window as any).mizan.invoke('company:call', mm, a), [method, args] as const);
    await call('setRate', { date: new Date().toISOString().slice(0, 10), currency: 'USD', kind: 'market', rate: 120 });
    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as never;
    }, file);
    await nav(page, 'المواد');
    await page.getByRole('button', { name: 'استيراد من Excel' }).click();
    await expect(page.locator('.modal')).toContainText('بأي عملة');
    await page.locator('.modal button', { hasText: 'دولار' }).click();
    await toast(page, /تم استيراد/);
    const st = await page.evaluate(() => (window as any).mizan.invoke('company:state'));
    const it = (Object.values(st.state.items) as { id: string; code: string; priceCurrency: string; price: number }[]).find((i) => i.code === 'M24')!;
    expect(it.priceCurrency).toBe('USD');
    expect(st.state.stock[it.id].value).toBe(2 * 70 * 120 * 100);
  } finally {
    await close();
  }
});
