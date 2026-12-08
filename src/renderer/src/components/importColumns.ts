/**
 * أسماء أعمدة Excel من برامج تانية (جرد المواد، قوائم الأصناف...) ← أسماء أعمدة وزن.
 * العمود الأصلي بوزن إذا موجود بيغلب، وبعده الأسماء التانية بالترتيب المكتوب.
 */
const ALIASES: Record<string, string[]> = {
  الاسم: ['اسم المادة', 'اسم الصنف', 'الصنف', 'المادة', 'البيان', 'الوصف', 'اسم البضاعة', 'name', 'item name', 'product'],
  الرمز: ['رقم المادة', 'رمز المادة', 'كود المادة', 'الكود', 'كود', 'رقم الصنف', 'رمز الصنف', 'code', 'item code', 'sku'],
  الكمية: ['الرصيد', 'الرصيد الكلي', 'الرصيد الحالي', 'الكمية الحالية', 'الموجود', 'رصيد الفترة', 'qty', 'quantity', 'stock'],
  التكلفة: ['متوسط التكلفة', 'سعر الشراء', 'آخر سعر شراء', 'اخر سعر شراء', 'سعر الكلفة', 'الكلفة', 'التكلفة الوسطية', 'cost'],
  الوحدة: ['الواحدة', 'وحدة', 'الوحدة الأساسية', 'unit'],
  'سعر المبيع': ['سعر البيع', 'سعر المبيع مفرق', 'price', 'sale price'],
  الباركود: ['باركود', 'barcode'],
  التصنيف: ['المجموعة', 'الفئة', 'category'],
};

const key = (t: string) => t.trim().replace(/\s+/g, ' ').replace(/[أإآ]/g, 'ا').toLowerCase();

export function canonRow<T>(r: Record<string, T>): Record<string, T> {
  const byKey = new Map(Object.keys(r).map((k) => [key(k), k]));
  const out: Record<string, T> = { ...r };
  for (const [canon, names] of Object.entries(ALIASES)) {
    if (String(r[canon] ?? '').trim() !== '') continue;
    for (const n of names) {
      const k = byKey.get(key(n));
      if (k !== undefined && String(r[k] ?? '').trim() !== '') {
        out[canon] = r[k]!;
        break;
      }
    }
  }
  return out;
}
