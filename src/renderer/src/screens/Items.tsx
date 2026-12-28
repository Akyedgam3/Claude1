import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { compareItems, getItemSort, ITEM_SORTS, saveItemSort, type ItemSort } from '../components/itemSort';
/** أصناف الاكسسوارات (تطلع بعد الجوالات) */
/** فلترة المواد (الزبون بيختار شو يشوف). */
const ITEM_SHOWS = {
  all: 'عرض: كل المواد',
  inStock: 'عرض: الموجودة بس',
  out: 'عرض: الخالصة (صفر)',
  negative: 'عرض: بالسالب',
  low: 'عرض: تحت الحد الأدنى',
  noPrice: 'عرض: بلا سعر بيع',
  noBarcode: 'عرض: بلا باركود',
  stock: 'عرض: بضاعة بس',
  service: 'عرض: خدمات بس',
} as const;
type ItemShow = keyof typeof ITEM_SHOWS;
function showMatches(show: ItemShow, i: Item, qty: number): boolean {
  const stock = i.kind === 'stock';
  switch (show) {
    case 'inStock':
      return stock && qty > 0;
    case 'out':
      return stock && qty === 0;
    case 'negative':
      return stock && qty < 0;
    case 'low':
      return stock && i.minStock !== undefined && i.minStock > 0 && qty <= i.minStock;
    case 'noPrice':
      return !(i.price > 0);
    case 'noBarcode':
      return !i.barcode?.trim();
    case 'stock':
      return stock;
    case 'service':
      return !stock;
    default:
      return true;
  }
}
import { useSticky } from '../components/sticky';
import { drawLabel } from '../components/labelRaster';
import { ImportFiles } from '../components/ImportFiles';
import { commitTyping } from '../components/commitTyping';
import { applyListPricing, attributesFor, ATTRIBUTE_SUGGESTIONS, niceUnitCost, buyDiscountOf, generateVariants, itemPlace, itemPlacesText, listPrices, withPlace, type Item, type ItemKind, type ItemUnit, type RecipeLine, type StockLevel, type TopupKind, TOPUP_KIND_LIST, TOPUP_KINDS, warehouseLabel, tsplJob, tsplTest, escposJob, escposTest, resolveScan, type TsplOptions, type CompanyState } from '../../../core';
import { api, IS_MOBILE, convertPrice, dateText, fxRates, major, money, unitMoney, parseAmount, parsePrice, qtyText, toInput, today, uid, useCompany } from '../api';
import { Barcode, ExportButtons, usePrinter } from '../components/print';
import { askChoice, askConfirm, CameraScanButton, ColorPicker, ConfirmButton, CurrencySelect, ItemName, Empty, Field, itemMatches, itemOptions, Modal, PageHeader, Picker, SearchBox, Tabs } from '../components/ui';
import { Icon } from '../components/icons';
import { ImageInput } from '../components/ImageInput';
import { PlaceInput } from '../components/PlaceInput';
import { DealerForm } from './Dealers';
import { PdfImport } from '../components/PdfImport';
import { canonRow } from '../components/importColumns';

/** التكلفة (بالعملة الأساسية) هي نفسها آخر سعر شراء؟ وقتها منعرض آخر سعر شراء بعملته الأصلية. */
function sameAsLast(lvl: StockLevel, baseMinor: number): boolean {
  return lvl.lastCost > 0 && Math.abs(baseMinor - lvl.lastCost) <= lvl.lastCost * 0.001 + 0.5;
}

export function Items({ initialQuery }: { initialQuery?: string } = {}) {
  const { state, profile, feature, can, call, notify, navigate } = useCompany();
  const [query, setQuery] = useSticky('items.query', '', initialQuery, false, true);
  const [category, setCategory] = useSticky('items.category', '', undefined, false, true);
  // «المحذوفة»: المواد اللي انحذفت (بترجع بكبسة، مع رصيدها وفواتيرها)
  const [showDeleted, setShowDeleted] = useState(false);
  const deletedCount = useMemo(() => Object.values(state.items).filter((i) => i.archived && !i.hidden).length, [state.items]);
  const [editing, setEditing] = useState<Item | 'new' | null>(null);
  const [variants, setVariants] = useState(false);
  const [labels, setLabels] = useState<Item[] | null>(null);
  const [placing, setPlacing] = useState(false);
  const [adding, setAdding] = useState<Item | null>(null);
  const showCost = can('costs.view');
  // عمود التكلفة: متوسط التكلفة (اللي بينحسب منه الربح) أو آخر سعر شراء — اختيار عرض بس، محفوظ على هالجهاز
  const [lastCostView, setLastCostView] = useState(() => {
    try {
      return localStorage.getItem('wazn.items.costView') === 'last';
    } catch {
      return false;
    }
  });
  const toggleCostView = () => {
    const next = !lastCostView;
    setLastCostView(next);
    try {
      localStorage.setItem('wazn.items.costView', next ? 'last' : 'avg');
    } catch {
      /* ما في تخزين */
    }
  };
  const canEdit = can('items.manage');

  const categories = useMemo(() => [...new Set([...profile.categories, ...Object.values(state.items).map((i) => i.category).filter(Boolean)])] as string[], [state.items, profile]);
  // آلاف المواد (ملف منتجات كامل): منرسم أول 300 بس، والباقي بـ«عرض المزيد» أو بالبحث
  const PAGE = 300;
  const [shown, setShown] = useState(PAGE);
  // البحث المؤجّل: الكتابة بتبقى سريعة على الجوال حتى مع آلاف المواد
  const deferredQuery = useDeferredValue(query);
  // إخفاء المواد اللي رصيدها صفر (ما إلها موجود): بيرجعوا لما تطفي الزر
  const [hideEmpty, setHideEmpty] = useSticky('items.hideEmpty', false);
  // ترتيب المواد: الزبون بيختار وبيضل محفوظ على هالجهاز
  const [sortBy, setSortByState] = useState<ItemSort>(getItemSort);
  const [show, setShowState] = useState<ItemShow>(() => {
    try {
      const v = localStorage.getItem('wazn.items.show') as ItemShow | null;
      return v && v in ITEM_SHOWS ? v : 'all';
    } catch {
      return 'all';
    }
  });
  const setShow = (v: ItemShow) => {
    setShowState(v);
    try {
      localStorage.setItem('wazn.items.show', v);
    } catch {
      /* التخزين مقفول */
    }
  };
  const [brand, setBrand] = useSticky('items.brand', '');
  const brands = useMemo(() => [...new Set(Object.values(state.items).filter((i) => !i.archived && i.brand?.trim()).map((i) => i.brand!.trim()))].sort((a, b) => a.localeCompare(b, 'ar')), [state.items]);
  const catRank = useMemo(() => {
    const rank = new Map(categories.map((c, i) => [c, i]));
    return (i: Item) => rank.get(i.category ?? '') ?? categories.length;
  }, [categories]);
  const setSortBy = (v: ItemSort) => {
    setSortByState(v);
    saveItemSort(v);
  };
  useEffect(() => setShown(PAGE), [deferredQuery, category, showDeleted, hideEmpty, show, brand]);
  // البحث بقارئ الباركود (حتى لو الكيبورد عربي/تركي/فرنسي): المادة اللي رمزها انقرا
  const scanHit = useMemo(() => (deferredQuery.trim().length >= 3 ? resolveScan(state, deferredQuery)?.item.id : undefined), [state, deferredQuery]);
  const items = useMemo(
    () =>
      Object.values(state.items)
        .filter(
          (i) =>
            !i.used &&
            (showDeleted ? i.archived && !i.hidden : !i.archived) &&
            (itemMatches(i, deferredQuery) || i.id === scanHit) &&
            (!category || i.category === category) &&
            (!hideEmpty || i.kind !== 'stock' || (state.stock[i.id]?.totalQty ?? 0) > 0) &&
            (!brand || i.brand?.trim() === brand) &&
            showMatches(show, i, state.stock[i.id]?.totalQty ?? 0),
        )
        .sort((a, b) => {
          if (sortBy !== 'default') return compareItems(sortBy, state, a, b);
          // الافتراضي: حسب التصنيف (بترتيب قائمة التصنيفات، واللي بلا تصنيف بالآخر) وجوّا كل تصنيف حسب الرمز
          const ca = catRank(a);
          const cb = catRank(b);
          if (ca !== cb) return ca - cb;
          return a.code.localeCompare(b.code, 'ar', { numeric: true });
        }),
    [state.items, state.stock, deferredQuery, scanHit, category, showDeleted, hideEmpty, catRank, sortBy, show, brand],
  );

  // التكلفة بعملة سعر المادة (مادة بالدولار بتبيّن تكلفتها بالدولار بسعر الصرف اليوم)، متل بطاقة المادة
  const rateNow = useMemo(() => fxRates(state, today()), [state]);
  const costText = (baseMinor: number, cur: string, lvl?: StockLevel) => {
    const b = state.info!.baseCurrency;
    if (cur === b) return unitMoney(state, baseMinor);
    // السعر اللي انكتب بالدولار بيضل متل ما هو (ما بيتغيّر مع سعر الصرف)
    const kept = lvl && sameAsLast(lvl, baseMinor) && lvl.lastPrice?.currency === cur ? lvl.lastPrice.amount : null;
    if (kept !== null) return unitMoney(state, kept, cur);
    const v = convertPrice(state, baseMinor, b, cur, rateNow);
    return v === null ? unitMoney(state, baseMinor) : unitMoney(state, v, cur);
  };

  const importExcel = async () => {
    try {
      const rows = await api.importExcel();
      if (rows) await importRows(rows, await api.importLastName());
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };
  // «استيراد من PDF»: نفس الاستيراد بعد ما الزبون يراجع الأسطر
  const [pdfImport, setPdfImport] = useState(false);
  const [importFiles, setImportFiles] = useState(false);

  const importRows = async (rawRows: Record<string, string | number>[], fileName = 'ملف PDF'): Promise<boolean> => {
    try {
      // أعمدة برامج تانية («اسم المادة»، «رقم المادة»، «الرصيد الكلي»، «آخر سعر شراء»، «الواحدة»...) ← أعمدة وزن
      const rows = rawRows.map(canonRow);
      const live = Object.values(state.items).filter((i) => !i.archived);
      const byCode = new Map(live.map((i) => [i.code, i]));
      const byBarcode = new Map(live.filter((i) => i.barcode).map((i) => [String(i.barcode).trim(), i]));
      const norm = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase();
      const byName = new Map(live.map((i) => [norm(i.name), i]));
      const existingCodes = new Set(Object.values(state.items).map((i) => i.code));
      const base = state.info!.baseCurrency;
      const parsed: Item[] = [];
      // مواد موجودة بالملف بسعر أو بيانات جديدة: منحدّثها (إعادة الاستيراد بأسعار جديدة)
      const updated: Item[] = [];
      // الكمية والتكلفة (اختياريين): بينسجّلوا بضاعة أول المدة
      const stock: { itemId: string; qty: number; unitCost: number }[] = [];
      let skippedStock = 0;
      const seen = new Set<string>();
      let maxCode: number | undefined;
      const num = (v: unknown) => Number(String(v ?? '').replace(/[,،\s]/g, '').replace('٫', '.')) || 0;
      const has = (r: Record<string, unknown>, k: string) => String(r[k] ?? '').trim() !== '';
      const currencyOf = (r: Record<string, unknown>, fallback: string) => {
        if (!has(r, 'العملة')) return fallback;
        const curText = String(r['العملة']).trim();
        // العملات المضافة أولاً بالرمز أو الاسم الكامل («ليرة تركية» قبل «ليرة»)
        const custom = Object.values(state.currencies).find((c) => [c.code, c.nameAr, c.symbol].some((x) => x.toLowerCase() === curText.toLowerCase()));
        return custom?.code ?? (/^(usd|\$|دولار)/i.test(curText) ? 'USD' : /^(syp|ل\.?س|ليرة)/i.test(curText) ? 'SYP' : fallback);
      };
      // ملف بلا عمود «العملة» (متل جرد برنامج تاني): منسأل الأسعار والتكلفة بأي عملة
      // (بس لما الأسعار جاية من أعمدة برنامج تاني: ملفات وزن والملفات اللي بأسماء أعمدتنا بتضل متل قبل)
      const moneyCols = ['التكلفة', 'متوسط التكلفة', 'سعر الشراء', 'سعر المبيع', 'سعر المفرق', 'سعر النشرة'];
      // أي ملف فيه أسعار وما فيه عمود «العملة» (حتى لو أعمدتو بأسماء وزن): منسأل، وإلا كانت الأسعار تفوت بالعملة الأساسية بالغلط
      // (زبون 24/12/2026: «عم يدخلو بسوري ونحنا بدنا دولار»). ملف Excel من وزن فيه «العملة» دايماً فما بيسأل.
      const anyMoney = rows.some((r) => moneyCols.some((k) => has(r, k)));
      let fileCur = base;
      if (anyMoney && !rows.some((r) => has(r, 'العملة')) && base !== 'USD' && state.currencies.USD) {
        const picked = await askChoice('الأسعار والتكلفة بالملف بأي عملة؟', [
          { value: base, label: state.currencies[base]?.nameAr ?? base },
          { value: 'USD', label: state.currencies.USD.nameAr },
        ]);
        if (!picked) return false;
        fileCur = picked;
      }
      const rateNow = fxRates(state, today());
      if (fileCur !== base && !rateNow[fileCur]) {
        notify(`ما في سعر صرف مسجّل لـ${state.currencies[fileCur]?.nameAr ?? fileCur}. سجّله من «العملات وسعر الصرف» وعيد الاستيراد`, 'error');
        return false;
      }
      const price = (r: Record<string, unknown>, k: string, cur: string) => parsePrice(state, String(r[k]).replace(/[,،\s]/g, ''), cur);
      for (const r of rows) {
        const name = String(r['الاسم'] ?? '').trim();
        if (!name) continue;
        // «الرصيد» و«متوسط التكلفة» = أعمدة ملف «Excel» اللي بيطلع من المواد: النقل من شركة لشركة بيمشي بدون تعديل
        const qty = num(r['الكمية'] ?? r['الرصيد']);
        const costText = String(r['التكلفة'] ?? r['متوسط التكلفة'] ?? r['سعر الشراء'] ?? '').trim();
        // «التكلفة»/«سعر الشراء» بعملة السطر (عمود «العملة») متل سعر المبيع؛ «متوسط التكلفة» (ملف Excel من وزن) بالعملة الأساسية
        const costCur = has(r, 'التكلفة') || has(r, 'سعر الشراء') ? currencyOf(r, fileCur) : fileCur;
        if (costText && costCur !== base && !rateNow[costCur]) {
          notify(`ما في سعر صرف مسجّل لـ${state.currencies[costCur]?.nameAr ?? costCur}. سجّله من «العملات وسعر الصرف» وعيد الاستيراد`, 'error');
          return false;
        }
        const cost = costText ? (convertPrice(state, parsePrice(state, costText.replace(/[,،\s]/g, ''), costCur), costCur, base, rateNow) ?? 0) : 0;
        const codeText = String(r['الرمز'] ?? '').trim();
        const barcodeText = String(r['الباركود'] ?? '').trim();
        // المادة موجودة؟ بالرمز، وإلا بالباركود، وإلا بنفس الاسم
        // بالاسم بس إذا ما في تضارب بالباركود: نفس الاسم بباركود تاني = مادة تانية (حجم أو تغليف تاني)
        const sameName = !codeText ? byName.get(norm(name)) : undefined;
        const nameMatch = sameName && (!barcodeText || !sameName.barcode || sameName.barcode === barcodeText) ? sameName : undefined;
        const old = (codeText && byCode.get(codeText)) || (barcodeText && byBarcode.get(barcodeText)) || nameMatch || undefined;
        if (old) {
          if (seen.has(old.id)) continue;
          seen.add(old.id);
          // الأسعار والبيانات الجديدة من الملف (اللي مكتوبة بس) بتحلّ محل القديمة
          const priced = ['سعر المبيع', 'سعر المفرق', 'سعر النشرة'].some((k) => has(r, k));
          const cur = currencyOf(r, priced ? fileCur === base ? old.priceCurrency : fileCur : old.priceCurrency);
          const next: Item = { ...old, priceCurrency: cur };
          const sameCur = cur === old.priceCurrency;
          if (has(r, 'سعر النشرة')) Object.assign(next, applyListPricing(state.info ?? undefined, { ...next, listPrice: price(r, 'سعر النشرة', cur) }));
          else if (has(r, 'سعر المبيع') || has(r, 'سعر المفرق')) next.price = price(r, has(r, 'سعر المبيع') ? 'سعر المبيع' : 'سعر المفرق', cur);
          else if (!sameCur) continue; // عملة جديدة بدون سعر: ما منغيّر شي
          for (const [col, key] of [['سعر الجملة', 'wholesalePrice'], ['سعر جملة الجملة', 'bulkPrice'], ['سعر الوكيل', 'agentPrice'], ['سعر المستهلك', 'consumerPrice']] as const) {
            if (has(r, col)) next[key] = price(r, col, cur);
            else if (!sameCur) delete next[key];
          }
          if (barcodeText) next.barcode = barcodeText;
          if (has(r, 'التصنيف')) next.category = String(r['التصنيف']).trim();
          if (has(r, 'الماركة')) next.brand = String(r['الماركة']).trim();
          if (has(r, 'رقم القطعة')) next.partNumber = String(r['رقم القطعة']).trim();
          if (JSON.stringify(next) !== JSON.stringify(old)) updated.push(next);
          // الكمية: بس إذا رصيدها لسا صفر (حتى ما تتضاعف لو انعاد الاستيراد)
          if (qty > 0) {
            if (old.kind === 'stock' && !old.trackSerial && !(state.stock[old.id]?.totalQty ?? 0)) stock.push({ itemId: old.id, qty, unitCost: cost });
            else skippedStock++;
          }
          continue;
        }
        // الرمز الجاي محسوب مرة وحدة (كان بيمرّ على كل الرموز لكل سطر: آلاف المواد كانت تاخد دقايق)
        let code = codeText && !existingCodes.has(codeText) ? codeText : '';
        if (!code) {
          maxCode ??= [...existingCodes].map(Number).filter(Number.isFinite).reduce((m, n) => Math.max(m, n), 0);
          do code = String(++maxCode).padStart(4, '0');
          while (existingCodes.has(code));
        }
        existingCodes.add(code); // يمنع تكرار الرمز داخل نفس الملف
        const currency = currencyOf(r, fileCur);
        const id = uid();
        if (qty > 0) stock.push({ itemId: id, qty, unitCost: cost });
        // سعر النشرة (كهربائيات): أسعار البيع والجملة بتنحسب منه بنسب الشركة، والتعبئة بتصير وحدة كرتونة
        const listText = String(r['سعر النشرة'] ?? '').trim();
        const pack = Math.round(num(r['التعبئة'] ?? r['العدد بالكرتونة']));
        const brandName = r['الماركة'] ? String(r['الماركة']).trim() : '';
        let item: Item;
        if (listText) {
          item = applyListPricing(state.info ?? undefined, {
            id,
            code,
            name,
            kind: 'stock',
            unit: String(r['الوحدة'] ?? profile.units[0] ?? 'قطعة'),
            priceCurrency: currency,
            price: 0,
            listPrice: parsePrice(state, listText.replace(/[,،\s]/g, ''), currency),
            ...(pack > 1 ? { units: [{ name: `كرتونة ${pack}`, factor: pack }] } : {}),
            ...(barcodeText ? { barcode: barcodeText } : {}),
            ...(r['التصنيف'] ? { category: String(r['التصنيف']) } : {}),
            ...(brandName ? { brand: brandName } : {}),
          });
        } else {
          item = {
            id,
            code,
            name,
            // عمود «النوع»: «خدمة» = بدون مخزون (اشتراكات، أجور، صيانة)
            kind: /خدم|service/i.test(String(r['النوع'] ?? '')) ? 'service' : 'stock',
            unit: String(r['الوحدة'] ?? profile.units[0] ?? 'قطعة'),
            priceCurrency: currency,
            price: parsePrice(state, String(r['سعر المبيع'] ?? r['سعر المفرق'] ?? '0'), currency),
            ...(r['سعر الجملة'] ? { wholesalePrice: parsePrice(state, String(r['سعر الجملة']), currency) } : {}),
            ...(r['سعر جملة الجملة'] ? { bulkPrice: parsePrice(state, String(r['سعر جملة الجملة']), currency) } : {}),
            ...(r['سعر الوكيل'] ? { agentPrice: parsePrice(state, String(r['سعر الوكيل']), currency) } : {}),
            ...(r['سعر المستهلك'] ? { consumerPrice: parsePrice(state, String(r['سعر المستهلك']), currency) } : {}),
            ...(barcodeText ? { barcode: barcodeText } : {}),
            ...(r['التصنيف'] ? { category: String(r['التصنيف']) } : {}),
            ...(r['الماركة'] ? { brand: String(r['الماركة']) } : {}),
            ...(r['رقم القطعة'] ? { partNumber: String(r['رقم القطعة']) } : {}),
          };
        }
        parsed.push(item);
        // نفس المادة مكررة بالملف: المرة التانية بتحدّثها بدل ما تنعمل مادة تانية
        byName.set(norm(name), item);
        if (barcodeText) byBarcode.set(barcodeText, item);
        byCode.set(code, item);
        seen.add(id);
      }
      if (!parsed.length && !stock.length && !updated.length) {
        if (skippedStock) {
          notify(`ما انضاف شي: ${skippedStock} مادة إلها رصيد من قبل، فما انضافت كميتها مرة تانية`, 'error');
          return false;
        }
        notify('لا توجد مواد جديدة ولا كميات بالملف (الأعمدة: الاسم، الرمز، الوحدة، سعر المبيع أو سعر النشرة، العملة، الباركود، التصنيف، الماركة، التعبئة، الكمية، التكلفة)', 'error');
        return false;
      }
      // كل الملف بعملية وحدة بتنحفظ باسمو، حتى ينحذف لحالو بعدين إذا كان غلط («ملفات الاستيراد»)
      if (!(await call('importItems', { name: fileName || 'ملف Excel', date: today(), items: parsed, updated, stock }))) return false;
      notify(
        [
          parsed.length ? `تم استيراد ${parsed.length} مادة` : '',
          updated.length ? `تحدّثت أسعار وبيانات ${updated.length} مادة موجودة` : '',
          stock.length ? `وتسجيل كميات ${stock.length} مادة كبضاعة أول المدة` : '',
          skippedStock ? `(${skippedStock} مادة إلها رصيد من قبل، ما انضافت كميتها)` : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
      return true;
    } catch (e) {
      notify((e as Error).message, 'error');
      return false;
    }
  };

  // المجموع تحت الجدول: قيمة البضاعة (بالتكلفة) لكل المواد بالقائمة (بعد البحث والتصنيف)
  const totals = items.reduce((t, i) => {
    const st = state.stock[i.id];
    if (i.kind !== 'stock' || !st) return t;
    return { count: t.count + 1, value: t.value + st.value };
  }, { count: 0, value: 0 });
  return (
    <div className="page">
      <PageHeader title={profile.itemsLabel}>
        {canEdit && (
          <>
            <button className="primary" onClick={() => setEditing('new')}>
              <Icon name="plus" size={16} /> {profile.itemLabel} {newWord(profile.itemLabel)}
            </button>
            {feature('variants') && <button onClick={() => setVariants(true)}>+ موديل بمقاسات وألوان</button>}
            <button onClick={importExcel}>استيراد من Excel</button>
            <button onClick={() => setImportFiles(true)}>ملفات الاستيراد</button>
            <button onClick={() => setPdfImport(true)}>استيراد من PDF</button>
            <button onClick={() => setPlacing(true)}>تحديد الأماكن</button>
          </>
        )}
        {can('stock.adjust') &&
          (Object.keys(state.warehouses).length > 1 ? (
            Object.values(state.warehouses).map((w) => (
              <button key={w.id} onClick={() => navigate('stock', `count:${w.id}`)}>
                <Icon name="check" size={16} /> جرد {w.name}
              </button>
            ))
          ) : (
            <button onClick={() => navigate('stock', 'count')}>
              <Icon name="check" size={16} /> جرد المواد
            </button>
          ))}
        <button onClick={() => setLabels(items.filter((i) => i.barcode || i.code).slice(0, 500))}>طباعة ملصقات</button>
        <ExportButtons
          name={profile.itemsLabel}
          sheets={() => [
            {
              name: profile.itemsLabel,
              columns: [
                { header: 'الرمز', key: 'code' },
                { header: 'الاسم', key: 'name' },
                { header: 'الوحدة', key: 'unit' },
                { header: 'التصنيف', key: 'category' },
                { header: 'الماركة', key: 'brand' },
                { header: 'رقم القطعة', key: 'partNumber' },
                { header: 'الباركود', key: 'barcode' },
                { header: 'الرصيد', key: 'qty', type: 'number' },
                { header: 'سعر المبيع', key: 'price', type: 'money' },
                ...(feature('priceTiers')
                  ? [
                      { header: 'سعر الجملة', key: 'wholesale', type: 'money' as const },
                      { header: 'سعر جملة الجملة', key: 'bulk', type: 'money' as const },
                      { header: 'سعر الوكيل', key: 'agent', type: 'money' as const },
                    ]
                  : []),
                ...(state.info?.print?.showConsumerPrice || items.some((i) => i.consumerPrice !== undefined) ? [{ header: 'سعر المستهلك', key: 'consumer', type: 'money' as const }] : []),
                { header: 'العملة', key: 'currency' },
                ...(showCost ? [{ header: 'متوسط التكلفة', key: 'cost', type: 'money' as const }, { header: 'إجمالي التكلفة', key: 'costTotal', type: 'money' as const }] : []),
              ],
              rows: items.map((i) => {
                const s = state.stock[i.id];
                return {
                  code: i.code,
                  name: i.name,
                  unit: i.unit,
                  category: i.category,
                  brand: i.brand,
                  partNumber: i.partNumber,
                  barcode: i.barcode,
                  qty: i.kind === 'stock' ? (s?.totalQty ?? 0) : null,
                  price: major(state, i.price, i.priceCurrency),
                  wholesale: i.wholesalePrice !== undefined ? major(state, i.wholesalePrice, i.priceCurrency) : null,
                  bulk: i.bulkPrice !== undefined ? major(state, i.bulkPrice, i.priceCurrency) : null,
                  agent: i.agentPrice !== undefined ? major(state, i.agentPrice, i.priceCurrency) : null,
                  consumer: i.consumerPrice !== undefined ? major(state, i.consumerPrice, i.priceCurrency) : null,
                  currency: i.priceCurrency,
                  cost: s && s.totalQty > 0 ? major(state, niceUnitCost(s.value / s.totalQty, state.currencies[state.info!.baseCurrency]!.decimals)) : null,
                  costTotal: i.kind === 'stock' && s?.value ? major(state, s.value) : null,
                };
              }),
            },
          ]}
        />
      </PageHeader>
      <div className="toolbar">
        <div className="scan-wrap">
          <SearchBox value={query} onChange={setQuery} placeholder="ابحث بالاسم، الرمز، الباركود، رقم القطعة، المقاس، اللون..." />
          <CameraScanButton onCode={setQuery} />
        </div>
        {categories.length > 0 && (
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">كل التصنيفات</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
        <select value={show} onChange={(e) => setShow(e.target.value as ItemShow)} aria-label="فلترة المواد" title="فلترة المواد" className={show !== 'all' ? 'active-filter' : ''}>
          {(Object.keys(ITEM_SHOWS) as ItemShow[]).map((k) => (
            <option key={k} value={k}>
              {ITEM_SHOWS[k]}
            </option>
          ))}
        </select>
        {brands.length > 0 && (
          <select value={brand} onChange={(e) => setBrand(e.target.value)} aria-label="الماركة">
            <option value="">كل الماركات</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        )}
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as ItemSort)} aria-label="ترتيب المواد" title="ترتيب المواد">
          {(Object.keys(ITEM_SORTS) as ItemSort[]).map((k) => (
            <option key={k} value={k}>
              {ITEM_SORTS[k]}
            </option>
          ))}
        </select>
        <button type="button" className={hideEmpty ? 'primary' : 'ghost'} onClick={() => setHideEmpty(!hideEmpty)} title="اخفي المواد اللي رصيدها صفر. اكبسه تاني لترجع">
          {hideEmpty ? 'عرض المواد اللي ما إلها موجود' : 'إخفاء المواد اللي مو موجودة'}
        </button>
        {(deletedCount > 0 || showDeleted) && (
          <button type="button" className={showDeleted ? 'primary' : 'ghost'} onClick={() => setShowDeleted(!showDeleted)}>
            {showDeleted ? '← رجوع للمواد' : `المحذوفة (${deletedCount})`}
          </button>
        )}
      </div>
      {showDeleted && (
        <div className="button-row purge-row">
          <p className="muted">المواد المحذوفة ما بتطلع بالبيع ولا بالقوائم. رصيدها (إذا إلها) وفواتيرها القديمة محفوظين، وبترجع متل ما كانت بكبسة «ترجيع».</p>
          {canEdit && deletedCount > 0 && (
            <button
              type="button"
              className="danger"
              onClick={async () => {
                const ids = Object.values(state.items).filter((i) => i.archived && !i.hidden).map((i) => i.id);
                if (!(await askConfirm('حذف نهائي للمواد المحذوفة اللي ما إلها ولا فاتورة ولا حركة مخزون؟ بتنمسح كلياً وما بترجع، والحسابات ما بتتأثر. اللي إلها حركات بتضل هون.'))) return;
                const r = (await call<{ deleted: number; kept: number }>('purgeUnusedItems', ids))?.value;
                if (r) notify(r.kept ? `انحذف نهائياً ${r.deleted}، وضل ${r.kept} لأن إلها فواتير أو حركات` : `انحذف نهائياً ${r.deleted}`);
              }}
            >
              حذف نهائي للي ما إلها حركات
            </button>
          )}
        </div>
      )}
      {items.length === 0 ? (
        <Empty>{query ? 'لا توجد نتائج' : showDeleted ? 'ما في مواد محذوفة' : 'لم تُضف أي مادة بعد'}</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}><table className="table">
          <thead>
            <tr>
              <th>الرمز</th>
              <th>الاسم</th>
              {feature('partNumbers') && <th>رقم القطعة</th>}
              {feature('partNumbers') && <th>تناسب</th>}
              <th>التصنيف</th>
              <th>المكان</th>
              <th className="num">الرصيد</th>
              {showCost && (
                <th className="num">
                  <button type="button" className="link cost-toggle" onClick={toggleCostView} title="اكبس لتبدّل بين متوسط التكلفة وآخر سعر شراء. الربح بينحسب دايماً من المتوسط.">
                    {lastCostView ? 'آخر سعر شراء' : 'متوسط التكلفة'} ⇄
                  </button>
                </th>
              )}
              {showCost && <th className="num">إجمالي التكلفة</th>}
              <th className="num">سعر المبيع</th>
            </tr>
          </thead>
          <tbody>
            {items.slice(0, shown).map((i) => {
              const s = state.stock[i.id];
              const qty = s?.totalQty ?? 0;
              const low = i.kind === 'stock' && i.minStock !== undefined && qty <= i.minStock;
              return (
                <tr key={i.id} className={canEdit && !i.archived ? 'clickable' : ''} onClick={() => canEdit && !i.archived && setEditing(i)}>
                  <td className="mono">{i.code}</td>
                  <td>
                    {state.info?.itemImages && i.image && <img className="item-thumb" src={i.image} alt="" />}
                    <ItemName item={i} />
                    {i.kind === 'service' && <span className="tag">خدمة</span>}
                    {i.kind === 'composite' && <span className="tag">مركّب</span>}
                    {i.trackExpiry && <span className="tag">صلاحية</span>}
                    {i.trackSerial && <span className="tag">S/N</span>}
                    {i.weighed && <span className="tag">بالوزن</span>}
                    {i.hidden && <span className="tag">مخفية</span>}
                    {i.noSale && <span className="tag">مش للبيع</span>}
                    {i.archived && (
                      <>
                        <span className="tag bad">محذوفة</span>
                        {canEdit && (
                          <button
                            type="button"
                            className="ghost small"
                            onClick={async (e) => {
                              e.stopPropagation();
                              if (await call('restoreItem', i.id)) notify(`رجعت «${i.name}»`);
                            }}
                          >
                            ترجيع
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            className="ghost small"
                            onClick={async (e) => {
                              e.stopPropagation();
                              if (!(await askConfirm(`حذف «${i.name}» نهائياً؟ بتنمسح كلياً وما بترجع.`))) return;
                              const r = (await call<{ deleted: number }>('purgeUnusedItems', [i.id]))?.value;
                              if (r) notify(r.deleted ? `انحذفت «${i.name}» نهائياً` : `«${i.name}» إلها فواتير أو حركات، فما بتنحذف نهائياً (بتضل محذوفة ومخفية)`, r.deleted ? undefined : 'error');
                            }}
                          >
                            حذف نهائي
                          </button>
                        )}
                      </>
                    )}
                  </td>
                  {feature('partNumbers') && <td className="mono">{i.partNumber}</td>}
                  {feature('partNumbers') && <td>{i.compat}</td>}
                  <td>{i.category}</td>
                  <td>{itemPlacesText(state, i)}</td>
                  <td className={`num ${low ? 'bad' : ''}`}>
                    {i.kind === 'stock' ? (can('stock.qty') ? `${qtyText(qty)} ${i.unit}` : '••') : '—'}
                    {i.kind === 'stock' && !i.archived && !i.trackSerial && !i.trackExpiry && can('stock.adjust') && (
                      <button
                        className="ghost small add-qty"
                        title="إضافة كمية بدون فاتورة شراء"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAdding(i);
                        }}
                      >
                        + كمية
                      </button>
                    )}
                  </td>
                  {showCost && (
                    <td className="num" title={s ? `المتوسط: ${qty > 0 ? costText(s.value / qty, i.priceCurrency, s) : '—'} · آخر سعر شراء: ${s.lastCost ? costText(s.lastCost, i.priceCurrency, s) : '—'}` : undefined}>
                      {lastCostView ? (s?.lastCost ? costText(s.lastCost, i.priceCurrency, s) : '—') : s && qty > 0 ? costText(s.value / qty, i.priceCurrency, s) : '—'}
                    </td>
                  )}
                  {showCost && <td className="num">{i.kind === 'stock' && s?.value ? money(state, s.value) : '—'}</td>}
                  <td className="num">{money(state, i.price, i.priceCurrency)}</td>
                </tr>
              );
            })}
          </tbody>
          {showCost && (
            <tfoot>
              <tr className="total-row">
                <td colSpan={(feature('partNumbers') ? 7 : 5) + 1}>
                  المجموع ({totals.count} مادة{items.length > shown ? '، كل المواد بالقائمة مش بس الظاهرة' : ''})
                </td>
                <td className="num">
                  <b>{money(state, totals.value)}</b>
                </td>
                <td className="muted">قيمة المستودع</td>
              </tr>
            </tfoot>
          )}
        </table></div>
      )}
      {items.length > shown && (
        <div className="button-row" style={{ justifyContent: 'center', margin: '12px 0' }}>
          <button type="button" onClick={() => setShown((n) => n + PAGE)}>
            عرض المزيد ({items.length - shown} مادة كمان)
          </button>
          <span className="muted">أو ابحث بالاسم أو الباركود</span>
        </div>
      )}
      {editing && <ItemForm item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {variants && <VariantsForm onClose={() => setVariants(false)} />}
      {labels && <LabelSheet items={labels} onClose={() => setLabels(null)} />}
      {importFiles && <ImportFiles onClose={() => setImportFiles(false)} />}
      {pdfImport && <PdfImport onClose={() => setPdfImport(false)} onImport={importRows} />}
      {adding && <QuickAddStock item={adding} onClose={() => setAdding(null)} />}
      {placing && <PlacesBulk items={items.filter((i) => i.kind === 'stock')} onClose={() => setPlacing(false)} />}
    </div>
  );
}

/** زيادة رصيد مادة بسرعة من قائمة المواد، بدون فاتورة شراء (قيد «إضافة بضاعة» بالمخزون). */
function QuickAddStock({ item, onClose }: { item: Item; onClose: () => void }) {
  const { state, call, notify, can } = useCompany();
  // بدون صلاحية سعر الشراء: ما منعرض التكلفة الحالية (بتنضاف بآخر تكلفة لحالها)
  const showCost = can('costs.view');
  const base = state.info!.baseCurrency;
  const s = state.stock[item.id];
  const avg = s && s.totalQty > 0 ? Math.round(s.value / s.totalQty) : (s?.lastCost ?? 0);
  const whs = Object.values(state.warehouses);
  const [warehouseId, setWarehouseId] = useState(whs[0]?.id ?? 'main');
  const [qty, setQty] = useState('');
  const [cost, setCost] = useState(avg && showCost ? toInput(state, avg, base) : '');
  // الإضافة بأي وحدة (3 كراتين مثلاً) وبتنحفظ بالوحدة الأساسية
  const units = (item.units ?? []).filter((u) => u.factor > 0);
  const [unit, setUnit] = useState('');
  const factor = units.find((u) => u.name === unit)?.factor ?? 1;
  const changeUnit = (name: string) => {
    const f = units.find((u) => u.name === name)?.factor ?? 1;
    setUnit(name);
    if (avg && showCost) setCost(toInput(state, Math.round(avg * f), base));
  };
  const save = async () => {
    const entered = Number(qty.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
    if (!(entered > 0)) return notify('اكتب الكمية', 'error');
    const q = entered * factor;
    const unitCost = cost.trim() ? Math.round(parsePrice(state, cost, base) / factor) : avg;
    const res = await call('adjustStock', {
      kind: 'opening',
      date: today(),
      warehouseId,
      memo: 'إضافة بضاعة',
      lines: [{ itemId: item.id, qty: q, unitCost }],
    });
    if (res) {
      notify(`تمت إضافة ${qtyText(q)} ${item.unit} لـ ${item.name}`);
      onClose();
    }
  };
  return (
    <Modal title={`إضافة كمية: ${item.name}`} onClose={onClose} width={420}>
      <p className="muted">
        الرصيد الحالي: {qtyText(s?.totalQty ?? 0)} {item.unit}
      </p>
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label={`الكمية المضافة (${unit || item.unit})`}>
          <input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="decimal" autoFocus />
        </Field>
        {units.length > 0 && (
          <Field label="الوحدة">
            <select value={unit} onChange={(e) => changeUnit(e.target.value)}>
              <option value="">{item.unit}</option>
              {units.map((u) => (
                <option key={u.name} value={u.name}>
                  {u.name} ({qtyText(u.factor)} {item.unit})
                </option>
              ))}
            </select>
          </Field>
        )}
        {showCost && (
          <Field label={`تكلفة ${unit || 'الوحدة'} (${state.currencies[base]?.symbol ?? base}) — اختياري`}>
            <input value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal" />
          </Field>
        )}
        {whs.length > 1 && (
          <Field label="المستودع">
            <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
              {whs.map((w) => (
                <option key={w.id} value={w.id}>
                  {warehouseLabel(w)}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="form-actions wide">
          <button className="primary big">إضافة</button>
        </div>
      </form>
      <ItemStockAdds item={item} />
    </Modal>
  );
}

/**
 * آخر إضافات الكمية لهالمادة (رصيد افتتاحي / «إضافة بضاعة») مع «تعديل» و«حذف»:
 * إذا حدا ضاف كمية غلط بيصلّحها من هون بدون ما يدوّر بسجل المخزون. العملية بتنلغى وبتنعمل من جديد بنفس تاريخها.
 */
function ItemStockAdds({ item }: { item: Item }) {
  const { state, call, notify, can } = useCompany();
  const base = state.info!.baseCurrency;
  const showCost = can('costs.view');
  const [editing, setEditing] = useState<{ id: string; qty: string; cost: string } | null>(null);
  if (!can('stock.adjust')) return null;
  const voided = new Set(state.adjustments.filter((a) => a.voidOf).map((a) => a.voidOf!));
  const adds = state.adjustments
    .filter((a) => a.kind === 'opening' && !a.voidOf && !voided.has(a.id) && a.lines.some((l) => l.itemId === item.id && !l.serials?.length))
    .slice(-6)
    .reverse();
  if (!adds.length) return null;
  const draftOf = (a: (typeof adds)[number], change: { qty: number; unitCost: number } | null) => ({
    kind: 'opening' as const,
    date: a.date,
    warehouseId: a.warehouseId,
    memo: a.memo,
    lines: a.lines
      .filter((l) => l.itemId !== item.id || change)
      .map((l) => (l.itemId === item.id && change ? { itemId: l.itemId, qty: change.qty, unitCost: change.unitCost, ...(l.batch ? { batch: l.batch } : {}), ...(l.expiry ? { expiry: l.expiry } : {}) } : { itemId: l.itemId, qty: l.qty, unitCost: l.qty ? l.cost / l.qty : 0, ...(l.batch ? { batch: l.batch } : {}), ...(l.expiry ? { expiry: l.expiry } : {}) })),
  });
  return (
    <div className="item-stock-adds wide">
      <h4>آخر الكميات المضافة</h4>
      <p className="muted small">ضفت كمية غلط؟ عدّلها أو احذفها من هون، والرصيد والحسابات بيتصلّحوا لحالهن.</p>
      {adds.map((a) => {
        const line = a.lines.find((l) => l.itemId === item.id)!;
        const unitCost = line.qty ? line.cost / line.qty : 0;
        const isEditing = editing?.id === a.id;
        return (
          <div key={a.id} className="item-stock-add">
            <span className="muted">
              {dateText(a.date)} · رقم {a.number}
            </span>
            {isEditing ? (
              <>
                <input className="num-input" inputMode="decimal" value={editing.qty} onChange={(e) => setEditing({ ...editing, qty: e.target.value })} aria-label="الكمية" autoFocus />
                {showCost && <input className="num-input" inputMode="decimal" value={editing.cost} onChange={(e) => setEditing({ ...editing, cost: e.target.value })} aria-label="تكلفة الوحدة" />}
                <button
                  type="button"
                  className="primary small"
                  onClick={async () => {
                    const q = Number(editing.qty.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/,/g, ''));
                    if (!(q > 0)) return notify('اكتب الكمية الصحيحة (أو احذف الإضافة)', 'error');
                    let uc = unitCost;
                    try {
                      if (showCost && editing.cost.trim()) uc = parsePrice(state, editing.cost, base);
                    } catch (err) {
                      return notify((err as Error).message, 'error');
                    }
                    if ((await call('editAdjustment', a.id, draftOf(a, { qty: q, unitCost: uc }))) !== null) {
                      notify(`انعدّلت الإضافة: ${qtyText(q)} ${item.unit}`);
                      setEditing(null);
                    }
                  }}
                >
                  حفظ
                </button>
                <button type="button" className="ghost small" onClick={() => setEditing(null)}>
                  إلغاء
                </button>
              </>
            ) : (
              <>
                <b>
                  +{qtyText(line.qty)} {item.unit}
                </b>
                {showCost && <span className="muted">{unitMoney(state, unitCost, base)} للوحدة</span>}
                <button type="button" className="ghost small" onClick={() => setEditing({ id: a.id, qty: String(line.qty), cost: showCost ? toInput(state, Math.round(unitCost), base) : '' })}>
                  تعديل
                </button>
                <button
                  type="button"
                  className="ghost small danger"
                  onClick={async () => {
                    if (!(await askConfirm(`حذف إضافة ${qtyText(line.qty)} ${item.unit} من ${item.name}؟ الرصيد بينقص بقدّها.`))) return;
                    const others = a.lines.some((l) => l.itemId !== item.id);
                    const ok = others ? await call('editAdjustment', a.id, draftOf(a, null)) : await call('voidAdjustment', a.id, a.date);
                    if (ok !== null) notify('انحذفت الإضافة');
                  }}
                >
                  حذف
                </button>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

function nextCode(codes: string[]): string {
  const max = codes.map((c) => Number(c)).filter(Number.isFinite).reduce((m, n) => Math.max(m, n), 0);
  return String(max + 1).padStart(4, '0');
}

type FormTab = 'basic' | 'prices' | 'tracking' | 'recipe';

export function ItemForm({ item, onClose, onSaved }: { item: Item | null; onClose: () => void; onSaved?: (item: Item) => void }) {
  const { state, call, notify, feature, profile, can } = useCompany();
  const [newDealer, setNewDealer] = useState(false);
  const [label, setLabel] = useState(false);
  const base = state.info!.baseCurrency;
  const [tab, setTab] = useState<FormTab>('basic');
  const [f, setF] = useState(() => ({
    code: item?.code ?? nextCode(Object.values(state.items).map((i) => i.code)),
    name: item?.name ?? '',
    kind: (item?.kind ?? (profile.id === 'clinic' ? 'service' : 'stock')) as ItemKind,
    unit: item?.unit ?? profile.units[0] ?? 'قطعة',
    barcode: item?.barcode ?? '',
    category: item?.category ?? '',
    brand: item?.brand ?? '',
    partNumber: item?.partNumber ?? '',
    compat: item?.compat ?? '',
    priceCurrency: item?.priceCurrency ?? base,
    price: item ? toInput(state, item.price, item.priceCurrency) : '',
    wholesalePrice: item?.wholesalePrice !== undefined ? toInput(state, item.wholesalePrice, item.priceCurrency) : '',
    listPrice: item?.listPrice !== undefined ? toInput(state, item.listPrice, item.priceCurrency) : '',
    buyDiscount: item?.buyDiscount !== undefined ? String(item.buyDiscount) : '',
    specialPrice: item?.specialPrice !== undefined ? toInput(state, item.specialPrice, item.priceCurrency) : '',
    bulkPrice: item?.bulkPrice !== undefined ? toInput(state, item.bulkPrice, item.priceCurrency) : '',
    agentPrice: item?.agentPrice !== undefined ? toInput(state, item.agentPrice, item.priceCurrency) : '',
    dealerPrice: item?.dealerPrice !== undefined ? toInput(state, item.dealerPrice, item.priceCurrency) : '',
    consumerPrice: item?.consumerPrice !== undefined ? toInput(state, item.consumerPrice, item.priceCurrency) : '',
    printExtra: item?.printExtra ? String(item.printExtra) : '',
    dealerId: item?.dealerId ?? '',
    hidden: !!item?.hidden,
    noSale: !!item?.noSale,
    topup: (item?.topup ?? '') as TopupKind | '',
    image: item?.image as string | undefined,
    minStock: item?.minStock !== undefined ? String(item.minStock) : '',
    trackExpiry: item?.trackExpiry ?? (feature('batches') && (profile.id === 'pharmacy' || profile.id === 'pharmacydealers' || profile.id === 'pharmawarehouse')),
    trackSerial: item?.trackSerial ?? false,
    weighed: item?.weighed ?? false,
    warrantyMonths: item?.warrantyMonths ? String(item.warrantyMonths) : '',
  }));
  const warehouseList = Object.values(state.warehouses);
  const [places, setPlaces] = useState<Record<string, string>>(() => Object.fromEntries(warehouseList.map((w) => [w.id, item ? itemPlace(item, w.id) : ''])));
  const [units, setUnits] = useState<{ name: string; factor: string; price: string; barcode: string }[]>(
    () => item?.units?.map((u) => ({ name: u.name, factor: String(u.factor), price: u.price !== undefined ? toInput(state, u.price, item.priceCurrency) : '', barcode: u.barcode ?? '' })) ?? [],
  );
  // الوصفة مكتوبة لكمية (recipeYield، من شاشة الخلطات): منعرضها ومنحفظها لنفس الكمية حتى ما ترجع لوحدة وحدة
  const [recipeYield, setRecipeYield] = useState(String(item?.recipeYield && item.recipeYield > 0 ? item.recipeYield : 1));
  const [recipe, setRecipe] = useState<{ itemId: string; qty: string }[]>(
    () => item?.recipe?.map((r) => ({ itemId: r.itemId, qty: String(Math.round(r.qty * (item.recipeYield && item.recipeYield > 0 ? item.recipeYield : 1) * 1e6) / 1e6) })) ?? [],
  );
  const [attrs, setAttrs] = useState<Record<string, string>>(item?.attributes ?? {});
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const stockItems = useMemo(() => itemOptions(state, (i) => i.kind === 'stock' && i.id !== item?.id), [state, item]);
  const hasStock = !!item && (state.stock[item.id]?.totalQty ?? 0) !== 0;
  // سعر الشراء (متل دفترة): آخر سعر شراء بعملة المادة؛ تعديله بيعمل «تعديل سعر شراء» (وتكلفة الرصيد إذا بدك)
  const canBuyPrice = can('costs.view') && can('items.manage');
  const stockLvl = item ? state.stock[item.id] : undefined;
  const buyInitial = (() => {
    const last = stockLvl?.lastCost ?? 0;
    if (!last) return '';
    const cur = item?.priceCurrency ?? base;
    if (stockLvl?.lastPrice?.currency === cur) return toInput(state, Math.round(stockLvl.lastPrice.amount * 1e6) / 1e6, cur);
    const v = convertPrice(state, last, base, item?.priceCurrency ?? base, fxRates(state, today()));
    return v === null ? '' : toInput(state, Math.round(v * 1e6) / 1e6, item?.priceCurrency ?? base);
  })();
  const [buy, setBuy] = useState(buyInitial);
  // «سعر المبيع = سعر الشراء + نسبة»: النسبة الافتراضية من آخر مرة (بهالجهاز) أو 50%
  const [markup, setMarkup] = useState(() => {
    try {
      return localStorage.getItem('wazn.markup') ?? '50';
    } catch {
      return '50';
    }
  });
  const applyMarkup = () => {
    const pct = Number(markup.replace(',', '.'));
    if (!buy.trim() || !(pct >= 0)) return notify('اكتب سعر الشراء والنسبة', 'error');
    try {
      const cost = parsePrice(state, buy, f.priceCurrency);
      const dec = state.currencies[f.priceCurrency]?.decimals ?? 2;
      // تقريب لأقرب وحدة صغيرة مفهومة: الليرة لأقرب 1، والدولار لأقرب سنت
      const step = dec >= 2 ? 1 : 10 ** dec;
      const price = Math.round((cost * (1 + pct / 100)) / step) * step;
      setF({ ...f, price: toInput(state, price, f.priceCurrency) });
      try {
        localStorage.setItem('wazn.markup', markup);
      } catch {
        /* ما في تخزين */
      }
      notify(`سعر المبيع صار ${toInput(state, price, f.priceCurrency)} (الشراء + ${pct}%)`);
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };
  const [buyApply, setBuyApply] = useState(true);
  const [extraAttr, setExtraAttr] = useState('');
  const attributeNames = [...new Set([...attributesFor(profile, f.category), ...Object.keys(attrs)])];

  /** تغيير عملة السعر بيحوّل كل الأسعار بسعر الصرف (10$ ← 10 × سعر الدولار ل.س)، مش بس بيغيّر الرمز. */
  const changeCurrency = (to: string) => {
    const from = f.priceCurrency;
    if (to === from) return;
    const rates = fxRates(state, today());
    let missing = false;
    const conv = (t: string) => {
      if (!t.trim()) return t;
      const v = convertPrice(state, parseAmount(state, t, from), from, to, rates);
      if (v === null) {
        missing = true;
        return t;
      }
      return toInput(state, v, to);
    };
    const keys = ['price', 'wholesalePrice', 'listPrice', 'specialPrice', 'bulkPrice', 'agentPrice', 'dealerPrice', 'consumerPrice'] as const;
    const next = { ...f, priceCurrency: to };
    for (const k of keys) next[k] = conv(f[k]);
    const nextUnits = units.map((u) => ({ ...u, price: conv(u.price) }));
    if (missing) {
      notify(`ما في سعر صرف مسجّل بين ${state.currencies[from]?.nameAr ?? from} و${state.currencies[to]?.nameAr ?? to}. سجّله من «العملات وسعر الصرف» أو اكتب الأسعار بإيدك.`, 'error');
      setF({ ...f, priceCurrency: to });
      return;
    }
    setF(next);
    setUnits(nextUnits);
    if (buy.trim()) setBuy(conv(buy));
    if (f.price.trim()) notify(`انحوّلت الأسعار لـ${state.currencies[to]?.nameAr ?? to} بسعر الصرف`);
  };

  const saveRef = useRef<() => Promise<void>>(async () => {});
  const nameRef = useRef<HTMLInputElement>(null);
  const save = async () => {
    let data: Item;
    try {
      const cur = f.priceCurrency;
      const unitList: ItemUnit[] = units
        .filter((u) => u.name.trim())
        .map((u) => ({
          name: u.name.trim(),
          factor: Number(u.factor),
          ...(u.price ? { price: parsePrice(state, u.price, cur) } : {}),
          ...(u.barcode.trim() ? { barcode: u.barcode.trim() } : {}),
        }));
      const ry = f.kind !== 'composite' && Number(recipeYield) > 0 ? Number(recipeYield) : 1;
      const recipeList: RecipeLine[] = recipe.filter((r) => r.itemId && Number(r.qty) > 0).map((r) => ({ itemId: r.itemId, qty: Number(r.qty) / ry }));
      const attributes = Object.fromEntries(Object.entries(attrs).filter(([, v]) => v.trim()));
      data = {
        id: item?.id ?? uid(),
        code: f.code.trim(),
        // الاسم من الخانة نفسها: آخر كلمة من الكيبورد ممكن ما تكون وصلت للحالة
        name: (nameRef.current?.value ?? f.name).trim(),
        kind: f.kind,
        unit: f.unit.trim() || 'قطعة',
        priceCurrency: cur,
        price: parsePrice(state, f.price, cur),
        ...(f.wholesalePrice ? { wholesalePrice: parsePrice(state, f.wholesalePrice, cur) } : {}),
        ...(f.listPrice ? { listPrice: parseAmount(state, f.listPrice, cur) } : {}),
        ...(f.buyDiscount.trim() !== '' && Number.isFinite(Number(f.buyDiscount)) ? { buyDiscount: Number(f.buyDiscount) } : {}),
        ...(f.specialPrice ? { specialPrice: parsePrice(state, f.specialPrice, cur) } : {}),
        ...(f.bulkPrice ? { bulkPrice: parsePrice(state, f.bulkPrice, cur) } : {}),
        ...(f.agentPrice ? { agentPrice: parsePrice(state, f.agentPrice, cur) } : {}),
        ...(f.dealerPrice ? { dealerPrice: parsePrice(state, f.dealerPrice, cur) } : {}),
        ...(f.consumerPrice ? { consumerPrice: parsePrice(state, f.consumerPrice, cur) } : {}),
        ...(Number(f.printExtra) > 0 ? { printExtra: Number(f.printExtra) } : {}),
        ...(f.dealerId ? { dealerId: f.dealerId } : {}),
        ...(f.hidden ? { hidden: true } : {}),
        ...(f.noSale ? { noSale: true } : {}),
        ...(f.topup ? { topup: f.topup } : {}),
        ...(f.image ? { image: f.image } : {}),
        ...(f.minStock ? { minStock: Number(f.minStock) } : {}),
        ...(unitList.length ? { units: unitList } : {}),
        ...(recipeList.length ? { recipe: recipeList, ...(ry !== 1 ? { recipeYield: ry } : {}) } : {}),
        ...(Object.keys(attributes).length ? { attributes } : {}),
        ...(f.kind === 'stock' && f.trackExpiry ? { trackExpiry: true } : {}),
        ...(f.kind === 'stock' && f.trackSerial ? { trackSerial: true } : {}),
        ...(f.weighed ? { weighed: true } : {}),
        ...(f.warrantyMonths ? { warrantyMonths: Number(f.warrantyMonths) } : {}),
        ...(item?.group ? { group: item.group } : {}),
        ...(Object.values(places).some((p) => p.trim()) ? { locations: Object.fromEntries(Object.entries(places).filter(([, p]) => p.trim()).map(([w, p]) => [w, p.trim()])) } : {}),
        ...Object.fromEntries((['barcode', 'category', 'brand', 'partNumber', 'compat'] as const).filter((k) => f[k].trim()).map((k) => [k, f[k].trim()])),
      };
    } catch (e) {
      return notify((e as Error).message, 'error');
    }
    // سعر الشراء: بيتحوّل للعملة الأساسية بسعر اليوم
    let buyBase: number | null = null;
    let buyPrice: { amount: number; currency: string } | null = null;
    if (canBuyPrice && data.kind === 'stock' && buy.trim() && buy.trim() !== buyInitial.trim()) {
      try {
        const amount = parsePrice(state, buy, data.priceCurrency);
        buyPrice = { amount, currency: data.priceCurrency };
        buyBase = convertPrice(state, amount, data.priceCurrency, base, fxRates(state, today()));
      } catch (e) {
        return notify((e as Error).message, 'error');
      }
      if (buyBase === null) return notify('ما في سعر صرف اليوم لعملة سعر الشراء. سجّله أول', 'error');
    }
    // مادة تانية بنفس الاسم أو الباركود: منسأل (كان ينحفظ «خبز» مرتين بدون كلمة)
    const norm = (t: string) => t.trim().replace(/\s+/g, ' ');
    const twin = Object.values(state.items).find((x) => x.id !== data.id && !x.archived && (norm(x.name) === norm(data.name) || (!!data.barcode && x.barcode === data.barcode)));
    if (twin && !(await askConfirm(twin.barcode && twin.barcode === data.barcode ? `الباركود ${data.barcode} موجود عند «${twin.name}». تحفظ مادة تانية بنفس الباركود؟` : `في مادة اسمها «${twin.name}» من قبل. تحفظ مادة تانية بنفس الاسم؟`))) return;
    if (await call('saveItem', data)) {
      if (buyBase !== null) {
        const qty = state.stock[data.id]?.totalQty ?? 0;
        const ok = await call('revalueItem', { date: today(), itemId: data.id, unitCost: Math.round(buyBase * 1e6) / 1e6, ...(buyPrice ? { unitPrice: buyPrice } : {}), applyToStock: buyApply && qty > 0 });
        if (!ok) return;
      }
      notify('تم الحفظ');
      onSaved?.(data);
      onClose();
    }
  };

  saveRef.current = save;
  return (
    <Modal title={item ? `تعديل: ${item.name}` : `${profile.itemLabel} ${newWord(profile.itemLabel)}`} onClose={onClose} width={780}>
      <Tabs<FormTab>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'basic', label: 'الأساسي' },
          { key: 'prices', label: 'الأسعار والوحدات' },
          { key: 'tracking', label: 'التتبع', hidden: f.kind !== 'stock' },
          { key: 'recipe', label: f.kind === 'composite' ? 'المكوّنات' : 'وصفة الإنتاج', hidden: f.kind === 'service' },
        ]}
      />
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          await commitTyping();
          void saveRef.current();
        }}
      >
        {tab === 'basic' && (
          <>
            <Field label="الاسم" wide>
              <input ref={nameRef} value={f.name} onChange={set('name')} autoFocus />
            </Field>
            {state.info?.itemImages && (
              <Field label="صورة المادة" wide>
                <ImageInput value={f.image} onChange={(image) => setF({ ...f, image })} onError={(m) => notify(m, 'error')} />
              </Field>
            )}
            <Field label="الرمز">
              <input value={f.code} onChange={set('code')} className="mono" />
            </Field>
            <Field label="النوع">
              <select value={f.kind} onChange={set('kind')} disabled={hasStock}>
                <option value="stock">مادة مخزنية</option>
                <option value="service">خدمة (بدون مخزون)</option>
                <option value="composite">صنف مركّب (يتكون من مواد أخرى)</option>
              </select>
            </Field>
            <Field label="التصنيف">
              <input value={f.category} onChange={set('category')} list="cats" />
              <datalist id="cats">
                {[...new Set([...profile.categories, ...Object.values(state.items).map((i) => i.category ?? '')])].filter(Boolean).map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="الماركة / المنشأ">
              <input value={f.brand} onChange={set('brand')} list="brands" />
              {/* الماركات اللي انكتبت قبل بتطلع اقتراحات (سامسونغ، شاومي…) */}
              <datalist id="brands">
                {[...new Set(Object.values(state.items).map((i) => i.brand ?? ''))].filter(Boolean).map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            {feature('partNumbers') && (
              <>
                <Field label="رقم القطعة (OEM)">
                  <input value={f.partNumber} onChange={set('partNumber')} className="mono" dir="ltr" />
                </Field>
                <Field label="تناسب السيارات">
                  <input value={f.compat} onChange={set('compat')} placeholder="كيا ريو 2012-2016" />
                </Field>
              </>
            )}
            {feature('devices') && (
              <Field label="تناسب الأجهزة">
                <input value={f.compat} onChange={set('compat')} placeholder="Galaxy A54، A34" />
              </Field>
            )}
            <Field label="الباركود">
              <div className="scan-wrap">
                <input value={f.barcode} onChange={set('barcode')} className="mono" dir="ltr" />
                <CameraScanButton onCode={(code) => setF({ ...f, barcode: code })} />
              </div>
            </Field>
            {warehouseList.map((w) => (
              <Field key={w.id} label={warehouseList.length > 1 ? `المكان بمستودع ${w.name}` : 'المكان (رف / ركن)'}>
                <PlaceInput warehouseId={w.id} selfId={item?.id} value={places[w.id] ?? ''} onChange={(v) => setPlaces((p) => ({ ...p, [w.id]: v }))} />
              </Field>
            ))}
            {attributeNames.map((a) => (
              <Field key={a} label={a} wide={a === 'اللون'}>
                {a === 'اللون' ? (
                  <ColorPicker value={attrs[a] ?? ''} onChange={(v) => setAttrs({ ...attrs, [a]: v })} />
                ) : ATTRIBUTE_SUGGESTIONS[a] ? (
                  <>
                    <input value={attrs[a] ?? ''} onChange={(e) => setAttrs({ ...attrs, [a]: e.target.value })} list={`item-attr-${a}`} placeholder={ATTRIBUTE_SUGGESTIONS[a]!.slice(0, 3).join('، ') + '…'} />
                    <datalist id={`item-attr-${a}`}>
                      {ATTRIBUTE_SUGGESTIONS[a]!.map((v) => (
                        <option key={v} value={v} />
                      ))}
                    </datalist>
                  </>
                ) : (
                  <input value={attrs[a] ?? ''} onChange={(e) => setAttrs({ ...attrs, [a]: e.target.value })} />
                )}
              </Field>
            ))}
            <Field label="حقل إضافي خاص بهذه المادة">
              <div className="with-button">
                <input value={extraAttr} onChange={(e) => setExtraAttr(e.target.value)} placeholder="مثلاً: اللون، بلد المنشأ، الوزن" />
                <button
                  type="button"
                  className="icon"
                  title="إضافة الحقل"
                  disabled={!extraAttr.trim() || attributeNames.includes(extraAttr.trim())}
                  onClick={() => {
                    setAttrs({ ...attrs, [extraAttr.trim()]: attrs[extraAttr.trim()] ?? ' ' });
                    setExtraAttr('');
                  }}
                >
                  <Icon name="plus" size={16} />
                </button>
              </div>
            </Field>
            {feature('topups') && (
              <Field label="نوع الشحن (قسم «الشحن»)">
                <select value={f.topup} onChange={(e) => setF({ ...f, topup: e.target.value as TopupKind | '' })}>
                  <option value="">مش مادة شحن</option>
                  {TOPUP_KIND_LIST.map((k) => (
                    <option key={k} value={k}>
                      {TOPUP_KINDS[k].name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <label className="check wide">
              <input type="checkbox" checked={f.noSale} onChange={(e) => setF({ ...f, noSale: e.target.checked })} />
              مش للبيع (مواد أولية): ما بتطلع بفاتورة المبيع ونقطة البيع. بتنشرى وبتدخل بالإنتاج عادي، وفيك تلغي الإشارة أي وقت
            </label>
            {can('items.hidden') && (
              <label className="check wide">
                <input type="checkbox" checked={f.hidden} onChange={(e) => setF({ ...f, hidden: e.target.checked })} />
                مادة مخفية: ما بتبين إلا إلك (والمدير). حساب الصيدلية أو الكاشير ما بيشوفها ولا بيبيعها
              </label>
            )}
          </>
        )}

        {tab === 'prices' && (
          <>
            <Field label="الوحدة الأساسية">
              <input value={f.unit} onChange={set('unit')} list="units" />
              <datalist id="units">
                {[...new Set([...profile.units, ...Object.values(state.items).map((i) => i.unit)])].filter(Boolean).map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </Field>
            <Field label="عملة السعر">
              <CurrencySelect value={f.priceCurrency} onChange={changeCurrency} />
            </Field>
            {canBuyPrice && f.kind === 'stock' && (
              <div className="buy-price wide">
                <Field label={`سعر الشراء (${state.currencies[f.priceCurrency]?.symbol ?? f.priceCurrency})`}>
                  <input value={buy} onChange={(e) => setBuy(e.target.value)} inputMode="decimal" placeholder="آخر سعر شراء" />
                </Field>
                <div className="buy-price-info">
                  {stockLvl && stockLvl.totalQty > 0 ? (
                    <small className="muted">
                      الرصيد هلق {qtyText(stockLvl.totalQty)} {item?.unit} · متوسط التكلفة {unitMoney(state, stockLvl.value / stockLvl.totalQty, base)}
                    </small>
                  ) : (
                    <small className="muted">بيطلع تلقائياً بفواتير الشراء الجاية</small>
                  )}
                  <div className="markup-row">
                    <span>سعر المبيع = الشراء +</span>
                    <input value={markup} onChange={(e) => setMarkup(e.target.value)} inputMode="decimal" aria-label="نسبة الربح" />
                    <span>%</span>
                    <button type="button" className="ghost small" disabled={!buy.trim()} onClick={applyMarkup}>
                      احسب السعر
                    </button>
                  </div>
                  {buy.trim() !== buyInitial.trim() && buy.trim() && stockLvl && stockLvl.totalQty > 0 && (
                    <label className="check">
                      <input type="checkbox" checked={buyApply} onChange={(e) => setBuyApply(e.target.checked)} />
                      صحّح تكلفة الكمية الموجودة ({qtyText(stockLvl.totalQty)}) على هالسعر — الكمية ما بتتغيّر
                    </label>
                  )}
                </div>
              </div>
            )}
            {feature('listPricing') && (
              <>
                <Field label="سعر النشرة">
                  <input
                    value={f.listPrice}
                    inputMode="decimal"
                    onChange={(e) => {
                      // سعر الزبون والمعلم بيتحسبوا من النشرة لحالهن (وبتقدر تعدّلهن)
                      const v = e.target.value;
                      let p: ReturnType<typeof listPrices> | null = null;
                      try {
                        p = v ? listPrices(state.info ?? undefined, { listPrice: parseAmount(state, v, f.priceCurrency), brand: f.brand, ...(f.buyDiscount ? { buyDiscount: Number(f.buyDiscount) } : {}) }) : null;
                      } catch {
                        p = null;
                      }
                      setF({ ...f, listPrice: v, ...(p ? { price: toInput(state, p.retail, f.priceCurrency), wholesalePrice: toInput(state, p.master, f.priceCurrency) } : {}) });
                    }}
                  />
                </Field>
                <Field label={`حسم الشراء % (فارغ = حسم النشرة ${buyDiscountOf(state.info ?? undefined, { brand: f.brand })}%)`}>
                  <input value={f.buyDiscount} onChange={set('buyDiscount')} inputMode="decimal" />
                </Field>
              </>
            )}
            {!(feature('dealers') && f.dealerId) && !(feature('priceTiers') && !feature('dealers')) && (
              <Field label={feature('dealers') ? 'سعر الصيدلية (للزبون، وبيتحاسب فيه المورّد)' : 'سعر المبيع (مفرق)'}>
                <input value={f.price} onChange={set('price')} inputMode="decimal" />
              </Field>
            )}
            {feature('dealers') && (
              <>
                <Field label={f.dealerId ? 'سعر البيع (بضاعة المورّد، بيبيع فيه)' : 'سعر المورّد (بيبيع فيه المورّد، أغلى من سعر الصيدلية)'}>
                  <input value={f.dealerPrice} onChange={set('dealerPrice')} inputMode="decimal" />
                </Field>
                <Field label="بضاعة مين؟">
                  <div className="with-button">
                    <select value={f.dealerId} onChange={(e) => setF({ ...f, dealerId: e.target.value })} disabled={!!item && (state.stock[item.id]?.totalQty ?? 0) !== 0}>
                      <option value="">بضاعة الصيدلية</option>
                      {Object.values(state.dealers ?? {}).map((d) => (
                        <option key={d.id} value={d.id}>
                          بضاعة خاصة بالمورّد {d.name}
                        </option>
                      ))}
                    </select>
                    {can('dealers.manage') && !(item && (state.stock[item.id]?.totalQty ?? 0) !== 0) && (
                      <button type="button" className="icon" title="مورّد جديد" onClick={() => setNewDealer(true)}>
                        <Icon name="plus" size={16} />
                      </button>
                    )}
                  </div>
                  {Object.keys(state.dealers ?? {}).length === 0 && <small className="muted">ما في موردين بهالشركة لسا. اكبس + وضيفه هون، أو من قسم «الموردين» (مش «العملاء والموردون»).</small>}
                  {!!item && (state.stock[item.id]?.totalQty ?? 0) !== 0 && <small className="muted">ما بيتغيّر وعليها رصيد ({state.stock[item.id]!.totalQty}). صفّر رصيدها (إلغاء فاتورة الشراء أو جرد) أو اعمل مادة جديدة للمورّد.</small>}
                </Field>
              </>
            )}
            {feature('priceTiers') && (
              <div className="tier-prices wide">
                <div className="tier-prices-head">
                  <strong>سعر كل نوع زبون</strong>
                  <small className="muted">الفاضي بياخد سعر اللي قبله</small>
                </div>
                <div className="tier-prices-row">
                  <label>
                    <span>مفرق</span>
                    <input value={f.price} onChange={set('price')} inputMode="decimal" />
                  </label>
                  <label>
                    <span>جملة</span>
                    <input value={f.wholesalePrice} onChange={set('wholesalePrice')} inputMode="decimal" placeholder={f.price} />
                  </label>
                  <label>
                    <span>جملة الجملة</span>
                    <input value={f.bulkPrice} onChange={set('bulkPrice')} inputMode="decimal" placeholder={f.wholesalePrice || f.price} />
                  </label>
                  <label>
                    <span>وكيل</span>
                    <input value={f.agentPrice} onChange={set('agentPrice')} inputMode="decimal" placeholder={f.bulkPrice || f.wholesalePrice || f.price} />
                  </label>
                </div>
                {(item?.specialPrice !== undefined || f.specialPrice) && (
                  <label className="tier-legacy">
                    <span>سعر خاص (قديم)</span>
                    <input value={f.specialPrice} onChange={set('specialPrice')} inputMode="decimal" />
                  </label>
                )}
              </div>
            )}
            {(state.info?.print?.showConsumerPrice || f.consumerPrice) && f.kind !== 'service' && (
              <Field label="سعر المستهلك (اختياري)">
                <input value={f.consumerPrice} onChange={set('consumerPrice')} inputMode="decimal" placeholder={f.price || 'نفس سعر المفرق'} />
              </Field>
            )}
            {f.kind === 'stock' && (feature('printjobs') || f.printExtra) && (
              <Field label="زيادة الطباعة بالطول (سم)">
                <input value={f.printExtra} onChange={set('printExtra')} inputMode="decimal" placeholder="0" title="الزوائد اللي بتنطبع مع كل قطعة فلكس (متل 5 سم): بتنخصم من المخزون مع طلب الطباعة، والزبون بيدفع عالقياس الصافي" />
              </Field>
            )}
            {f.kind === 'stock' && (
              <Field label="الحد الأدنى للتنبيه">
                <input type="number" min={0} value={f.minStock} onChange={set('minStock')} />
              </Field>
            )}
            <div className="field wide">
              <span>وحدات إضافية (كرتونة = 12 قطعة مثلاً)</span>
              <table className="table compact">
                <thead>
                  <tr>
                    <th>الوحدة</th>
                    <th>كم {f.unit} فيها</th>
                    <th>سعرها (اختياري)</th>
                    <th>باركودها</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {units.map((u, i) => (
                    <tr key={i}>
                      <td>
                        <input value={u.name} onChange={(e) => setUnits(units.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                      </td>
                      <td>
                        <input value={u.factor} onChange={(e) => setUnits(units.map((x, j) => (j === i ? { ...x, factor: e.target.value } : x)))} inputMode="decimal" />
                      </td>
                      <td>
                        <input value={u.price} onChange={(e) => setUnits(units.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} inputMode="decimal" />
                      </td>
                      <td>
                        <input className="mono" value={u.barcode} onChange={(e) => setUnits(units.map((x, j) => (j === i ? { ...x, barcode: e.target.value } : x)))} />
                      </td>
                      <td>
                        <button type="button" className="icon" onClick={() => setUnits(units.filter((_, j) => j !== i))}>
                          <Icon name="close" size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button type="button" onClick={() => setUnits([...units, { name: '', factor: '', price: '', barcode: '' }])}>
                + وحدة
              </button>
            </div>
          </>
        )}

        {tab === 'tracking' && (
          <>
            <label className="check wide">
              <input type="checkbox" checked={f.trackExpiry} disabled={hasStock} onChange={(e) => setF({ ...f, trackExpiry: e.target.checked })} />
              تتبع الدفعات وتواريخ الصلاحية (يُباع الأقرب انتهاءً أولاً)
            </label>
            {/* الأرقام التسلسلية بس للأنشطة اللي إلها (موبايلات، ذهب، أجهزة)، أو إذا المادة مفعّلة عليها من قبل */}
            {(feature('serials') || f.trackSerial) && (
              <label className="check wide">
                <input type="checkbox" checked={f.trackSerial} disabled={hasStock} onChange={(e) => setF({ ...f, trackSerial: e.target.checked })} />
                تتبع الأرقام التسلسلية / IMEI لكل قطعة
              </label>
            )}
            {f.trackSerial && (
              <Field label="الكفالة (أشهر)">
                <input type="number" min={0} value={f.warrantyMonths} onChange={set('warrantyMonths')} />
              </Field>
            )}
            {feature('scale') && (
              <label className="check wide">
                <input type="checkbox" checked={f.weighed} onChange={(e) => setF({ ...f, weighed: e.target.checked })} />
                يُباع بالوزن (يُقرأ من باركود الميزان — رمز المادة يجب أن يكون رقماً من 5 خانات مثل 00123)
              </label>
            )}
            {hasStock && <p className="muted wide">لا يمكن تغيير التتبع لمادة لها رصيد.</p>}
          </>
        )}

        {tab === 'recipe' && (
          <div className="field wide">
            {f.kind === 'composite' ? (
              <span>المكوّنات التي تُنقص من المخزون عند بيع وحدة واحدة</span>
            ) : (
              <span>
                المواد الأولية اللازمة لإنتاج{' '}
                <input className="num-input" style={{ width: 80 }} value={recipeYield} onChange={(e) => setRecipeYield(e.target.value)} inputMode="decimal" aria-label="الوصفة بتعطي" /> {f.unit}
              </span>
            )}
            <table className="table compact">
              <thead>
                <tr>
                  <th>المادة</th>
                  <th>الكمية</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {recipe.map((r, i) => (
                  <tr key={i}>
                    <td>{state.items[r.itemId]?.name}</td>
                    <td>
                      <input value={r.qty} onChange={(e) => setRecipe(recipe.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} inputMode="decimal" />{' '}
                      {state.items[r.itemId]?.unit}
                    </td>
                    <td>
                      <button type="button" className="icon" onClick={() => setRecipe(recipe.filter((_, j) => j !== i))}>
                        <Icon name="close" size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Picker options={stockItems} value={null} placeholder="+ أضف مادة" onChange={(id) => id && setRecipe([...recipe, { itemId: id, qty: '1' }])} />
          </div>
        )}

        {item && tab === 'basic' && <ItemStockAdds item={item} />}
        <div className="form-actions wide">
          {item && !item.archived && (
            <ConfirmButton
              className="push-start"
              label={`حذف ${profile.itemLabel}`}
              confirmLabel={hasStock ? `متأكد؟ رصيدها (${qtyText(state.stock[item.id]!.totalQty)}) بيضل بالحسابات` : 'متأكد؟ احذفها'}
              onConfirm={async () => {
                if (await call('deleteItem', item.id)) {
                  notify(hasStock ? `انحذفت «${item.name}» من القوائم. كميتها وقيمتها بيضلّوا بالحسابات، وبترجعها من «المحذوفة»` : `انحذفت «${item.name}». فواتيرها القديمة بتضل متل ما هي`);
                  onClose();
                }
              }}
            />
          )}
          {item && (item.barcode || item.code) && (
            <button type="button" onClick={() => setLabel(true)}>
              <Icon name="printer" size={16} /> ملصق
            </button>
          )}
          <button type="button" onClick={onClose}>
            إلغاء
          </button>
          <button className="primary">حفظ</button>
        </div>
      </form>
      {label && item && <LabelSheet items={[item]} onClose={() => setLabel(false)} />}
      {newDealer && <DealerForm dealer={null} onClose={() => setNewDealer(false)} onSaved={(d) => (setF((x) => ({ ...x, dealerId: d.id })), setNewDealer(false))} />}
    </Modal>
  );
}

function VariantsForm({ onClose }: { onClose: () => void }) {
  const { state, call, notify, profile } = useCompany();
  const base = state.info!.baseCurrency;
  const [f, setF] = useState({ name: '', prefix: '', category: '', brand: '', sizes: 'S, M, L, XL', colors: '', price: '', currency: base });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const split = (s: string) => s.split(/[,،]/).map((x) => x.trim()).filter(Boolean);
  const count = Math.max(1, split(f.sizes).length) * Math.max(1, split(f.colors).length);
  return (
    <Modal title="موديل جديد بمقاسات وألوان" onClose={onClose} width={680}>
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            if (!f.name.trim()) return notify('اسم الموديل مطلوب', 'error');
            const items = generateVariants(
              {
                name: f.name.trim(),
                kind: 'stock',
                unit: profile.units[0] ?? 'قطعة',
                price: parsePrice(state, f.price, f.currency),
                priceCurrency: f.currency,
                ...(f.category ? { category: f.category } : {}),
                ...(f.brand ? { brand: f.brand } : {}),
              },
              f.prefix.trim() || nextCode(Object.values(state.items).map((i) => i.code)),
              split(f.sizes),
              split(f.colors),
            );
            const res = await call<number>('saveItems', items);
            if (res) {
              notify(`تم إنشاء ${res.value} قطعة`);
              onClose();
            }
          } catch (err) {
            notify((err as Error).message, 'error');
          }
        }}
      >
        <Field label="اسم الموديل" wide>
          <input value={f.name} onChange={set('name')} placeholder="قميص كتان" autoFocus />
        </Field>
        <Field label="بادئة الرمز">
          <input value={f.prefix} onChange={set('prefix')} className="mono" placeholder="SH101" />
        </Field>
        <Field label="التصنيف">
          <input value={f.category} onChange={set('category')} />
        </Field>
        <Field label="المقاسات (مفصولة بفاصلة)" wide>
          <input value={f.sizes} onChange={set('sizes')} />
        </Field>
        <Field label="الألوان (مفصولة بفاصلة)" wide>
          <input value={f.colors} onChange={set('colors')} placeholder="أبيض، أسود، كحلي" />
        </Field>
        <Field label="العملة">
          <CurrencySelect value={f.currency} onChange={(c) => setF({ ...f, currency: c })} />
        </Field>
        <Field label="سعر المبيع">
          <input value={f.price} onChange={set('price')} inputMode="decimal" />
        </Field>
        <p className="wide muted">سيتم إنشاء {count} قطعة (كل مقاس × كل لون) بباركود ورصيد مستقل.</p>
        <div className="form-actions wide">
          <button type="button" onClick={onClose}>
            إلغاء
          </button>
          <button className="primary">إنشاء</button>
        </div>
      </form>
    </Modal>
  );
}

/** مقاسات ورق الملصقات الشائعة (عرض × ارتفاع بالمليمتر). */
const LABEL_SIZES: [number, number][] = [[40, 30], [50, 30], [50, 25], [38, 25], [30, 20], [60, 40], [58, 40], [100, 50]];
/** mode: 'driver' = عن طريق تعريف ويندوز، 'tspl' = مباشر للطابعة (المقاس والفراغ بالأوامر). */
type LabelPrefs = { w: number; h: number; name: boolean; price: boolean; code: boolean; mode: 'driver' | 'tspl' | 'escpos'; gap: number; flip: boolean; dx: number; dy: number; density: number; printer: string };
const LABEL_DIRECT = { mode: 'driver' as const, gap: 2, flip: false, dx: 0, dy: 0, density: 8, printer: '' };
const LABEL_KEY = 'wazn.labels';
function readLabelPrefs(): LabelPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(LABEL_KEY) ?? '') as Partial<LabelPrefs>;
    if (v && v.w! >= 10 && v.h! >= 10)
      return {
        ...LABEL_DIRECT,
        ...v,
        w: v.w!,
        h: v.h!,
        name: v.name !== false,
        price: v.price !== false,
        code: v.code !== false,
        mode: v.mode === 'tspl' || v.mode === 'escpos' ? v.mode : 'driver',
      };
  } catch {
    // أول مرة
  }
  return { w: 40, h: 30, name: true, price: true, code: true, ...LABEL_DIRECT };
}

/**
 * ملصقات الباركود: كل مادة بعدد النسخ اللي بدك ياه (0 = ما بتنطبع). على طابعة الملصقات كل ملصق صفحة لحالها
 * بمقاس الورقة الحقيقي (40×30، 50×25...) فما بتزحط، أو على ورق A4 جدول.
 */
/** `qty`: عدد الملصقات لكل مادة من البداية (من فاتورة الشراء: الكمية اللي دخلت) */
export function LabelSheet({ items, onClose, qty }: { items: Item[]; onClose: () => void; qty?: Record<string, number> }) {
  const { state, notify } = useCompany();
  const printer = usePrinter();
  const [prefs, setPrefsState] = useState<LabelPrefs>(readLabelPrefs);
  const setPrefs = (p: Partial<LabelPrefs>) =>
    setPrefsState((old) => {
      const next = { ...old, ...p };
      try {
        localStorage.setItem(LABEL_KEY, JSON.stringify(next));
      } catch {
        // مش مهم
      }
      return next;
    });
  const [q, setQ] = useState('');
  const [counts, setCounts] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.id, qty?.[i.id] ? String(Math.min(500, Math.ceil(qty[i.id]!))) : items.length === 1 ? '1' : ''])));
  const toNum = (t: string) => Math.min(500, Math.max(0, Number(t.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))) || 0));
  const list = items.flatMap((i) => Array.from({ length: toNum(counts[i.id] ?? '0') }, () => i));
  const shown = q.trim() ? items.filter((i) => i.name.includes(q.trim()) || (i.barcode ?? '').includes(q.trim()) || i.code.includes(q.trim())) : items;
  const custom = !LABEL_SIZES.some(([w, h]) => w === prefs.w && h === prefs.h);
  const setAll = (n: string) => setCounts(Object.fromEntries(items.map((i) => [i.id, n])));
  const style = { ['--lw' as string]: `${prefs.w}mm`, ['--lh' as string]: `${prefs.h}mm` } as React.CSSProperties;
  const [printers, setPrinters] = useState<{ name: string; label: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const direct = !IS_MOBILE && prefs.mode !== 'driver';
  const receipt = direct && prefs.mode === 'escpos';
  const directPrinter = prefs.printer || state.info?.print?.printers?.label || '';
  useEffect(() => {
    if (!IS_MOBILE) void api.printers().then(setPrinters, () => setPrinters([]));
  }, []);
  const tsplOpts = (): TsplOptions => ({ w: prefs.w, h: prefs.h, gap: prefs.gap, flip: prefs.flip, dx: prefs.dx, dy: prefs.dy, density: prefs.density });
  const sendRaw = async (data: Uint8Array) => {
    if (!directPrinter) return notify('اختار طابعة الملصقات أول', 'error');
    setBusy(true);
    try {
      await api.printRaw(directPrinter, data);
      notify('انبعتت للطابعة');
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const printDirect = () =>
    sendRaw(
      (receipt ? escposJob : tsplJob)(
        items
          .map((i) => ({ i, copies: toNum(counts[i.id] ?? '0') }))
          .filter((x) => x.copies > 0)
          .map(({ i, copies }) => ({
            copies,
            bitmap: drawLabel({ name: prefs.name ? i.name : undefined, code: i.barcode || i.code, showCode: prefs.code, price: prefs.price ? money(state, i.price, i.priceCurrency) : undefined }, prefs.w, prefs.h),
          })),
        tsplOpts(),
      ),
    );
  return (
    <Modal title={items.length === 1 ? `ملصق «${items[0]!.name}»` : `ملصقات الباركود (${items.length} مادة)`} onClose={onClose} width={860}>
      <div className="label-setup">
        <Field label="مقاس الملصق (عرض × ارتفاع مم)">
          <select
            value={custom ? 'custom' : `${prefs.w}x${prefs.h}`}
            onChange={(e) => {
              if (e.target.value === 'custom') return setPrefs({ w: prefs.w + 1 });
              const [w, h] = e.target.value.split('x').map(Number);
              setPrefs({ w: w!, h: h! });
            }}
          >
            {LABEL_SIZES.map(([w, h]) => (
              <option key={`${w}x${h}`} value={`${w}x${h}`}>
                {w} × {h} مم
              </option>
            ))}
            <option value="custom">مقاس تاني...</option>
          </select>
        </Field>
        {custom && (
          <Field label="المقاس">
            <span className="inline-unit">
              <input inputMode="numeric" value={prefs.w} onChange={(e) => setPrefs({ w: toNum(e.target.value) || 10 })} /> ×
              <input inputMode="numeric" value={prefs.h} onChange={(e) => setPrefs({ h: toNum(e.target.value) || 10 })} /> مم
            </span>
          </Field>
        )}
        <div className="label-show">
          <label className="check">
            <input type="checkbox" checked={prefs.name} onChange={(e) => setPrefs({ name: e.target.checked })} /> الاسم
          </label>
          <label className="check">
            <input type="checkbox" checked={prefs.price} onChange={(e) => setPrefs({ price: e.target.checked })} /> السعر
          </label>
          <label className="check">
            <input type="checkbox" checked={prefs.code} onChange={(e) => setPrefs({ code: e.target.checked })} /> رقم الباركود
          </label>
        </div>
      </div>

      {items.length > 1 && (
        <>
          <div className="toolbar">
            <SearchBox value={q} onChange={setQ} placeholder="ابحث عن مادة..." />
            <button type="button" onClick={() => setAll('1')}>
              الكل 1
            </button>
            <button type="button" onClick={() => setAll('0')}>
              ولا وحدة
            </button>
            {!qty && (
              <button type="button" data-label-stock title="عدد ملصقات كل مادة = رصيدها (لحد 500)" onClick={() => setCounts(Object.fromEntries(items.map((i) => [i.id, String(Math.min(500, Math.max(0, Math.ceil(state.stock[i.id]?.totalQty ?? 0))))])))}>
                حسب الرصيد
              </button>
            )}
          </div>
          <div className="label-pick">
            {shown.map((i) => (
              <label key={i.id} className={`label-pick-row ${toNum(counts[i.id] ?? '0') > 0 ? 'on' : ''}`}>
                <span>
                  {i.name} <small className="muted mono">{i.barcode || i.code}</small>
                </span>
                <input inputMode="numeric" placeholder="0" value={counts[i.id] ?? ''} onFocus={(e) => e.target.select()} onChange={(e) => setCounts({ ...counts, [i.id]: e.target.value })} aria-label="عدد الملصقات" />
              </label>
            ))}
          </div>
        </>
      )}
      {items.length === 1 && (
        <Field label="كم ملصق">
          <input inputMode="numeric" value={counts[items[0]!.id] ?? ''} onChange={(e) => setCounts({ [items[0]!.id]: e.target.value })} style={{ maxWidth: 120 }} autoFocus />
        </Field>
      )}

      {!IS_MOBILE && (
        <div className="label-setup">
          <Field label="طريقة الطباعة">
            <select value={prefs.mode} onChange={(e) => setPrefs({ mode: e.target.value as LabelPrefs['mode'] })}>
              <option value="driver">عن طريق تعريف ويندوز</option>
              <option value="tspl">مباشر للطابعة (Xprinter وأمثالها)</option>
              <option value="escpos">مباشر لطابعة إيصالات (كاشير) فيها ملصقات</option>
            </select>
          </Field>
          {direct && (
            <>
              <Field label="الطابعة">
                <select value={directPrinter} onChange={(e) => setPrefs({ printer: e.target.value })}>
                  <option value="">اختار...</option>
                  {directPrinter && !printers.some((x) => x.name === directPrinter) && <option value={directPrinter}>{directPrinter}</option>}
                  {printers.map((x) => (
                    <option key={x.name} value={x.name}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="الفراغ بين الملصقات (مم)">
                <input inputMode="decimal" value={prefs.gap} onChange={(e) => setPrefs({ gap: Math.min(20, Math.max(0, Number(e.target.value) || 0)) })} style={{ maxWidth: 80 }} />
              </Field>
              <Field label={receipt ? 'إزاحة (مم): لليمين، فوق/تحت' : 'إزاحة (مم): يمين/يسار، فوق/تحت'}>
                <span className="inline-unit">
                  <input inputMode="decimal" value={prefs.dx} onChange={(e) => setPrefs({ dx: receipt ? Math.min(70, Math.max(0, Number(e.target.value) || 0)) : Math.min(10, Math.max(-10, Number(e.target.value) || 0)) })} style={{ maxWidth: 64 }} aria-label="إزاحة أفقية" />
                  <input inputMode="decimal" value={prefs.dy} onChange={(e) => setPrefs({ dy: receipt ? Math.min(400, Math.max(-400, Number(e.target.value) || 0)) : Math.min(10, Math.max(-10, Number(e.target.value) || 0)) })} style={{ maxWidth: 64 }} aria-label="إزاحة عمودية" />
                </span>
              </Field>
              {!receipt && (
                <Field label="الغمق (0 - 15)">
                  <input inputMode="numeric" value={prefs.density} onChange={(e) => setPrefs({ density: Math.min(15, Math.max(0, Number(e.target.value) || 0)) })} style={{ maxWidth: 64 }} />
                </Field>
              )}
              <label className="check">
                <input type="checkbox" checked={prefs.flip} onChange={(e) => setPrefs({ flip: e.target.checked })} /> اقلب الطباعة (طالعة بالمقلوب)
              </label>
            </>
          )}
        </div>
      )}

      <div className="button-row" style={{ margin: '10px 0' }}>
        {direct && (
          <button disabled={busy} onClick={() => void sendRaw(receipt ? escposTest(tsplOpts()) : tsplTest(tsplOpts()))}>
            ملصق تجريبي
          </button>
        )}
        <button className="primary" disabled={!list.length || busy} onClick={() => void (direct ? printDirect() : printer.printLabels({ w: prefs.w, h: prefs.h }))}>
          <Icon name="printer" size={16} /> طباعة {list.length} ملصق ({prefs.w}×{prefs.h})
        </button>
        <button disabled={!list.length} onClick={() => printer.print('label', 'a4')}>
          على ورق A4
        </button>
      </div>
      <p className="muted" style={{ fontSize: 13 }}>
        {receipt
          ? '💡 لطابعة الكاشير (اللي بتطبع إيصالات) وفيها رول ملصقات: اكتب مقاس الملصق والفراغ، واطبع «ملصق تجريبي». رأس الطابعة أعرض من الملصق، فإذا الإطار طالع مقصوص أو مش فوق الملصق زيد «الإزاحة لليمين» (مثلاً 10، 20، 30 مم) لحد ما يجي فوقه بالظبط. وإذا الإطار طالع على ملصقين (نصو فوق الفراغ) اكتب بخانة فوق/تحت كم مم لازم ينزل لتحت (بتقبل أي رقم، حتى أكبر من 10).'
          : direct
          ? '💡 الطباعة المباشرة ما بتحتاج ضبط بويندوز: قيس الملصق والفراغ بينهن بالمسطرة واكتبهن هون، واطبع «ملصق تجريبي»: لازم يطلع الإطار على حدود الملصق بالظبط. إذا مزحوط شوي عدّل الإزاحة.'
          : '💡 بطابعة الملصقات: اختار نفس مقاس الورقة اللي فيها، وبإعدادات الطابعة بويندوز حط نفس المقاس. إذا الملصقات عم تزحط أو تطلع بالعرض جرّب «مباشر للطابعة»، وإذا طابعتك طابعة إيصالات (كاشير) اختار «مباشر لطابعة إيصالات».'}
      </p>
      <div className="print-area labels" style={style}>
        {list.map((i, n) => (
          <div key={`${i.id}-${n}`} className="label">
            {prefs.name && <div className="label-name">{i.name}</div>}
            <Barcode value={i.barcode || i.code} />
            {prefs.code && <div className="label-code mono">{i.barcode || i.code}</div>}
            {prefs.price && <div className="label-price">{money(state, i.price, i.priceCurrency)}</div>}
          </div>
        ))}
      </div>
    </Modal>
  );
}

/** "جديد" أو "جديدة" حسب الاسم (مادة جديدة، صنف جديد). */
export function newWord(label: string): string {
  return /[ةه]$/.test(label.trim()) ? 'جديدة' : 'جديد';
}

/** تحديد أماكن المواد القديمة دفعة وحدة: مكان لكل مادة، أو مكان واحد لكل المواد المعروضة (حسب البحث والتصنيف). */
function PlacesBulk({ items, onClose }: { items: Item[]; onClose: () => void }) {
  const { state, call, notify } = useCompany();
  const warehouses = Object.values(state.warehouses);
  const [wid, setWid] = useState(warehouses[0]?.id ?? 'main');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [all, setAll] = useState('');
  const [onlyEmpty, setOnlyEmpty] = useState(true);
  const shown = useMemo(() => items.filter((i) => !onlyEmpty || !itemPlace(i, wid) || edits[i.id] !== undefined), [items, onlyEmpty, wid, edits]);
  const changed = items.filter((i) => edits[i.id] !== undefined && edits[i.id]!.trim() !== itemPlace(i, wid));
  const fillAll = () => setEdits((e) => ({ ...e, ...Object.fromEntries(shown.map((i) => [i.id, all])) }));
  const save = async () => {
    if (!changed.length) return onClose();
    if (await call('saveItems', changed.map((i) => withPlace(i, wid, edits[i.id]!)))) {
      notify(`انحفظ مكان ${changed.length} مادة`);
      onClose();
    }
  };
  return (
    <Modal title="تحديد أماكن المواد" onClose={onClose} width={720}>
      <p className="muted">اكتب مكان كل مادة (رف / ركن) أو حط مكان واحد لكل المواد المعروضة. القائمة حسب البحث والتصنيف اللي اخترتهم.</p>
      <div className="toolbar">
        {warehouses.length > 1 && (
          <select value={wid} onChange={(e) => { setWid(e.target.value); setEdits({}); }}>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {warehouseLabel(w)}
              </option>
            ))}
          </select>
        )}
        <label className="check">
          <input type="checkbox" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} /> بدون مكان بس
        </label>
      </div>
      <div className="with-button">
        <PlaceInput warehouseId={wid} value={all} onChange={setAll} placeholder="مكان لكل المواد المعروضة" />
        <button type="button" disabled={!all.trim() || !shown.length} onClick={fillAll}>
          حطّه لـ {shown.length} مادة
        </button>
      </div>
      <div style={{ maxHeight: '45vh', overflow: 'auto', marginTop: 8 }}>
        <table className="table compact">
          <tbody>
            {shown.map((i) => (
              <tr key={i.id}>
                <td className="mono">{i.code}</td>
                <td>{i.name}</td>
                <td style={{ width: '40%' }}>
                  <PlaceInput warehouseId={wid} selfId={i.id} value={edits[i.id] ?? itemPlace(i, wid)} onChange={(v) => setEdits((e) => ({ ...e, [i.id]: v }))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <Empty>كل المواد المعروضة إلها مكان</Empty>}
      </div>
      <div className="form-actions">
        <button className="primary" onClick={save}>
          حفظ ({changed.length})
        </button>
      </div>
    </Modal>
  );
}

/** الملصقات من الفاتورة: كل مادة مخزون وعدد ملصقاتها = كميتها بالوحدة الأساسية (طلب صاحب المشروع، «طباعة اللصاقات من قلب فاتورة الشراء») */
export function invoiceLabelItems(state: CompanyState, lines: { itemId?: string | null; qty: number; factor?: number }[]): { items: Item[]; qty: Record<string, number> } {
  const qty: Record<string, number> = {};
  for (const l of lines) {
    const it = l.itemId ? state.items[l.itemId] : undefined;
    if (!it || !(l.qty > 0)) continue;
    qty[it.id] = (qty[it.id] ?? 0) + l.qty * (l.factor ?? 1);
  }
  return { items: Object.keys(qty).map((id) => state.items[id]!), qty };
}
