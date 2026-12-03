// ترتيب المواد اللي بيختارو الزبون بشاشة المواد: بيمشي كمان على نقطة البيع وقائمة اختيار المادة بالفاتورة.
import type { CompanyState, Item } from '../../../core';

export const ITEM_SORTS = {
  default: 'الترتيب: التصنيف ثم الرمز',
  name: 'الترتيب: الاسم (أ ← ي)',
  category: 'الترتيب: التصنيف',
  code: 'الترتيب: الرمز',
  newest: 'الترتيب: الأحدث أول',
  qtyDesc: 'الترتيب: الكمية (الأكتر أول)',
  qtyAsc: 'الترتيب: الكمية (الأقل أول)',
  price: 'الترتيب: سعر البيع',
} as const;
export type ItemSort = keyof typeof ITEM_SORTS;

const KEY = 'wazn.items.sort';
export function getItemSort(): ItemSort {
  try {
    const v = localStorage.getItem(KEY) as ItemSort | null;
    return v && v in ITEM_SORTS ? v : 'default';
  } catch {
    return 'default';
  }
}
export function saveItemSort(v: ItemSort): void {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* التخزين مقفول */
  }
}

/** مقارنة حسب الاختيار؛ «الافتراضي» بيرجّع 0 (كل شاشة بتكمّل بترتيبها). */
export function compareItems(sort: ItemSort, state: CompanyState, a: Item, b: Item): number {
  const byName = () => a.name.trim().localeCompare(b.name.trim(), 'ar', { sensitivity: 'base', numeric: true });
  const qty = (i: Item) => state.stock[i.id]?.totalQty ?? 0;
  switch (sort) {
    case 'name':
      return byName();
    case 'category':
      return (a.category ?? '￿').localeCompare(b.category ?? '￿', 'ar') || byName();
    case 'code':
      return a.code.localeCompare(b.code, 'ar', { numeric: true });
    case 'newest':
      return b.code.localeCompare(a.code, 'ar', { numeric: true });
    case 'qtyDesc':
      return qty(b) - qty(a) || byName();
    case 'qtyAsc':
      return qty(a) - qty(b) || byName();
    case 'price':
      return (a.price ?? 0) - (b.price ?? 0) || byName();
    default:
      return 0;
  }
}
