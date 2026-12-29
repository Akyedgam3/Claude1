import { openTraining, createCompany, nav } from './lib.mts';
const O = process.argv[2];
const { b, p } = await openTraining('a1d0e0000002');
await createCompany(p, { demo: true });
for (const l of ['المستخدمين', 'المواد', 'فاتورة مبيع', 'نقطة البيع', 'فاتورة شراء', 'العملاء', 'الديون', 'سندات القبض والدفع', 'الصندوق', 'يومية الصندوق', 'كشف الحساب', 'التقارير', 'سجل الفواتير', 'الإعدادات', 'المصاريف الثابتة', 'الموردين', 'الجرد وعمليات المخزون']) {
  try { await nav(p, l); await p.screenshot({ path: `${O}/n-${l}.png` }); console.log('ok', l); } catch (e) { console.log('FAIL', l); }
}
await b.close();
