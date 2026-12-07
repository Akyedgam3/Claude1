#!/usr/bin/env python3
"""تحويل جدول أسعار PDF لملف Excel بيقبله «استيراد من Excel» بالمواد بوزن.

الاستعمال:
  python3 pdf_to_wazn.py ملف.pdf [ملف2.pdf ...] [-o الناتج.xlsx] [--currency دولار] [--unit طرد]

الطريقة:
  1. الجدول وخلاياه من خطوط الـPDF (pdfplumber).
  2. النص من الـPDF نفسه (الأرقام دايماً سليمة). ملفات «Microsoft Print to PDF» بتضيّع
     بعض الحروف العربية المركّبة (الذهبي ← الذه)، فالخلية اللي فيها نقص منقراها كصورة
     بـ tesseract (ara) ومنعبّي الفراغات بس من القراءة، والباقي بيضل من نص الملف.
  3. الأعمدة بتتعرّف من العناوين: الصنف/المادة ← الاسم، السعر ← سعر المبيع ($ ← دولار)،
     عمود فيه خلايا مدموجة ← التصنيف. الأعمدة التانية (سعة الطرد، العروض، ملاحظات) بتنحط
     جنب للمعلومة، والبرنامج بيتجاهلها بالاستيراد.

المتطلبات: pip install pdfplumber openpyxl ، و tesseract مع اللغة العربية (اختياري).
"""
from __future__ import annotations

import argparse
import difflib
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata

import pdfplumber
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.table import Table, TableStyleInfo

HOLE = '�'
CID = re.compile(r'\(cid:\d+\)')
LTR = re.compile(r'[0-9A-Za-z][0-9A-Za-z.,/%:+\-*×x]*[0-9A-Za-z%]|[0-9A-Za-z]')
ARABIC_DIGITS = str.maketrans('٠١٢٣٤٥٦٧٨٩', '0123456789')
TESSERACT = shutil.which('tesseract')


# ───────────── النص من الـPDF ─────────────

def visual_to_logical(line: str) -> str:
    """الـPDF بيعطي السطر بترتيب العرض (من الشمال لليمين): منقلبه ومنرجّع الأرقام والإنكليزي متل ما هنن."""
    rev = line[::-1]
    return LTR.sub(lambda m: m.group(0)[::-1], rev)


def bracket_fix(s: str) -> str:
    # الأقواس بتنقلب مع القلب
    return s.translate(str.maketrans('()[]{}', ')(][}{'))


def cell_lines(page, bbox) -> list[str]:
    """أسطر الخلية بترتيب القراءة، والحرف الناقص = HOLE. النقاط المنفصلة (حرف ناقص لحالو بسطر) منضمّها لسطرها."""
    chars = [c for c in page.crop(bbox, strict=False).chars if c['text'].strip() or c['text'] == ' ']
    if not chars:
        return []
    # أسطر حسب النص الحقيقي (مش الرموز الناقصة اللي بتطلع فوق/تحت شوي)
    real = sorted((c for c in chars if not CID.fullmatch(c['text'])), key=lambda c: c['top'])
    rows: list[list[dict]] = []
    for c in real:
        mid = (c['top'] + c['bottom']) / 2
        for r in rows:
            if abs(r[0]['_mid'] - mid) < max(3.0, (c['bottom'] - c['top']) * 0.45):
                r.append(c)
                break
        else:
            c = dict(c)
            rows.append([c])
        c['_mid'] = mid
    for c in chars:
        if CID.fullmatch(c['text']):
            mid = (c['top'] + c['bottom']) / 2
            best = min(rows, key=lambda r: abs(r[0]['_mid'] - mid)) if rows else None
            if best is None:
                rows.append([dict(c, _mid=mid)])
            else:
                best.append(c)
    out = []
    for r in sorted(rows, key=lambda r: r[0]['_mid']):
        r.sort(key=lambda c: c['x0'])
        s = ''
        prev = None
        for c in r:
            gap = prev is not None and c['x0'] - prev['x1'] > max(1.5, (prev['size'] or 10) * 0.2)
            # الحروف الناقصة (نقاط وحروف مركّبة) بتنرسم فوق/جنب حرفها: ما منحط مسافة جنبها
            if gap and not CID.fullmatch(c['text']) and not CID.fullmatch(prev['text']):
                s += ' '
            s += HOLE if CID.fullmatch(c['text']) else c['text']
            prev = c
        s = re.sub(r' +', ' ', s).strip()
        out.append(bracket_fix(visual_to_logical(s)))
    return out


def norm(s: str) -> str:
    s = unicodedata.normalize('NFKC', s).translate(ARABIC_DIGITS)
    s = s.replace('ـ', '')  # تطويل
    return re.sub(r'\s+', ' ', s).strip()


# ───────────── القراءة كصورة للخلايا الناقصة ─────────────

def ocr_candidates(page, bbox, multiline: bool) -> list[str]:
    """القراءة كصورة بكذا دقة (tesseract أحياناً ما بيقرأ شي بدقة معيّنة)."""
    if not TESSERACT:
        return []
    from PIL import ImageOps
    b = (bbox[0] + 2, bbox[1] + 2, bbox[2] - 2, bbox[3] - 2)
    chars = page.crop(b, strict=False).chars
    if chars:
        # بس منطقة النص (الخلايا الطويلة المدموجة بتلخبط القراءة)
        b = (max(b[0], min(c['x0'] for c in chars) - 4), max(b[1], min(c['top'] for c in chars) - 4),
             min(b[2], max(c['x1'] for c in chars) + 4), min(b[3], max(c['bottom'] for c in chars) + 4))
    out = []
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, 'c.png')
        for res in (300, 220, 400):
            if len(out) == 2 and out[0] == out[1]:
                break  # دقتين اتفقوا: كفاية
            im = page.crop(b, strict=False).to_image(resolution=res).original.convert('L')
            ImageOps.expand(im, border=30, fill=255).save(p)
            r = subprocess.run([TESSERACT, p, '-', '-l', 'ara', '--psm', '6' if multiline else '7'], capture_output=True, text=True)
            t = norm(' '.join(r.stdout.replace('\u200e', '').replace('\u200f', '').split()))
            if t:
                out.append(t)
    return out


def agreement(layer: str, ocr: str) -> float:
    """قديش القراءة متفقة مع الحروف المعروفة بالملف (والأرقام لازم تكون نفسها)."""
    known = layer.replace(HOLE, '').replace(' ', '')
    o = ocr.replace(' ', '')
    if not known:
        return 0.0
    m = difflib.SequenceMatcher(None, known, o, autojunk=False)
    score = sum(b.size for b in m.get_matching_blocks()) / len(known)
    if re.findall(r'\d+', layer) == re.findall(r'\d+', ocr):
        score += 0.2
    return score


def ocr_cell(page, bbox, layer: str = '', multiline: bool = False) -> str:
    cands = ocr_candidates(page, bbox, multiline)
    if not cands:
        return ''
    # اللي طلع نفسه بأكتر من دقة أوثق، وبعدين الأكتر اتفاقاً مع الملف
    return max(cands, key=lambda c: (cands.count(c), agreement(layer, c)))


def _sim(lw: str, ow: str) -> float:
    """تشابه كلمة من الملف (فيها فراغات) مع كلمة من القراءة."""
    known = lw.replace(HOLE, '')
    if not known:
        return 0.35 if not re.search(r'\d', ow) else 0.1
    r = difflib.SequenceMatcher(None, known, ow, autojunk=False).ratio()
    if HOLE in lw:
        # الكلمة الناقصة: الحروف المعروفة لازم تكون جوّا كلمة القراءة بالترتيب
        m = difflib.SequenceMatcher(None, known, ow, autojunk=False)
        r = max(r, sum(b.size for b in m.get_matching_blocks()) / max(1, len(known)) * 0.9)
    return r


def fill_holes(layer: str, ocr: str) -> str:
    """النص من الملف هو الأساس (كلماته دقيقة)، والكلمات الناقصة بس بتنآخد من القراءة كصورة."""
    if HOLE not in layer:
        return layer
    L = layer.split()
    if not ocr:
        return ' '.join(w.replace(HOLE, '') for w in L if w.replace(HOLE, ''))
    O = ocr.split()
    n, m = len(L), len(O)
    GAP = -0.15
    S = [[0.0] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        S[i][0] = S[i - 1][0] + GAP
    for j in range(1, m + 1):
        S[0][j] = S[0][j - 1] + GAP
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            s = _sim(L[i - 1], O[j - 1])
            S[i][j] = max(S[i - 1][j - 1] + (s if s >= 0.3 else -0.5), S[i - 1][j] + GAP, S[i][j - 1] + GAP)
    out: list[str] = []
    i, j = n, m
    any_hole_only = any(not w.replace(HOLE, '') for w in L)
    while i > 0 or j > 0:
        if i > 0 and j > 0:
            s = _sim(L[i - 1], O[j - 1])
            if abs(S[i][j] - (S[i - 1][j - 1] + (s if s >= 0.3 else -0.5))) < 1e-9:
                lw, ow = L[i - 1], O[j - 1]
                if HOLE not in lw:
                    out.append(lw)
                elif re.search(r'\d', lw.replace(HOLE, '')):
                    # الأرقام من الملف، والحروف من القراءة
                    digits = re.findall(r'[\d.]+', lw)
                    out.append(re.sub(r'[\d.]+', lambda _m: digits.pop(0) if digits else _m.group(0), ow) if len(re.findall(r'[\d.]+', ow)) == len(re.findall(r'[\d.]+', lw)) else ow)
                else:
                    out.append(ow)
                i, j = i - 1, j - 1
                continue
        if i > 0 and abs(S[i][j] - (S[i - 1][j] + GAP)) < 1e-9:
            lw = L[i - 1]
            # كلمة ناقصة ما لقيلها مقابل: القراءة غطّتها (إلا إذا فيها أرقام مش موجودة بالقراءة)
            if HOLE not in lw or any(d not in ocr for d in re.findall(r'\d+', lw)):
                if lw.replace(HOLE, ''):
                    out.append(lw.replace(HOLE, ''))
            i -= 1
        else:
            ow = O[j - 1]
            # كلمة بالقراءة مش موجودة بالملف: بس إذا الملف فيه كلمة كلها ناقصة (حروف ما انطبعت كنص)
            if any_hole_only and not re.search(r'\d', ow):
                out.append(ow)
            j -= 1
    return ' '.join(reversed(out))


# ───────────── الجدول ─────────────

NAME_KEYS = ('الصنف', 'المادة', 'اسم', 'البيان', 'المنتج', 'الاسم')
PRICE_KEYS = ('سعر', 'السعر')
PACK_KEYS = ('سعة', 'تعبئة', 'التعبئة', 'العدد')
CODE_KEYS = ('الرمز', 'كود', 'رقم المادة')
BARCODE_KEYS = ('باركود', 'الباركود')


def fill_regions(page, x0: float, x1: float) -> list[tuple[float, float]]:
    """مناطق ملوّنة بعمود (خلية مدموجة على كذا سطر): المستطيلات المتلاصقة بنفس اللون = منطقة وحدة."""
    w = x1 - x0
    rs = [r for r in page.rects if r.get('fill') and r['bottom'] - r['top'] > 3
          and min(r['x1'], x1) - max(r['x0'], x0) > w * 0.6]
    rs.sort(key=lambda r: r['top'])
    out: list[list] = []
    for r in rs:
        col = tuple(round(v, 2) for v in (r.get('non_stroking_color') or ())) if isinstance(r.get('non_stroking_color'), (list, tuple)) else r.get('non_stroking_color')
        if out and out[-1][2] == col and r['top'] - out[-1][1] < 2:
            out[-1][1] = max(out[-1][1], r['bottom'])
        else:
            out.append([r['top'], r['bottom'], col])
    return [(a, b) for a, b, _ in out]


def read_tables(path: str):
    """كل أسطر الجداول بكل الصفحات: [(page, cells_bbox, row_index)] مع عناوين أول جدول."""
    pdf = pdfplumber.open(path)
    rows = []
    for page in pdf.pages:
        for t in page.find_tables():
            for r in t.rows:
                rows.append((page, r.cells))
    return pdf, rows


def text_of(page, bbox, use_ocr=True) -> str:
    if bbox is None:
        return ''
    lines = cell_lines(page, bbox)
    s = norm(' '.join(lines))
    if HOLE in s and use_ocr:
        s = fill_holes(s, ocr_cell(page, bbox, s, len(lines) > 1))
    return s.replace(HOLE, '').strip()


def convert(paths: list[str], currency: str, unit: str):
    items = []
    headers: list[str] | None = None
    roles: dict[int, str] = {}
    for path in paths:
        pdf, rows = read_tables(path)
        cat_by_col: dict[int, str] = {}
        width = 0
        region_cache: dict = {}

        def region_category(page, cells, i):
            """التصنيف من المنطقة الملوّنة اللي فيها السطر (إذا في)."""
            ref = next((c for c in cells if c), None)
            col = next((c for c in cells[i:i + 1] if c), None)
            xs = [c for c in cells if c]
            if col is None:
                # العمود مدموج: منلاقي حدوده من سطر تاني بنفس الصفحة
                col = region_cache.get(('x', page.page_number, i))
                if col is None:
                    return None
            region_cache[('x', page.page_number, i)] = col
            key = (page.page_number, i)
            if key not in region_cache:
                region_cache[key] = [(a, b, text_of(page, (col[0], a, col[2], b))) for a, b in fill_regions(page, col[0], col[2])]
            mid = (ref[1] + ref[3]) / 2 if ref else None
            for a, b, t in region_cache[key]:
                if mid is not None and a <= mid <= b:
                    return t
            return None

        for page, cells in rows:
            width = max(width, len(cells))
            texts = [text_of(page, c, use_ocr=False) if c else None for c in cells]
            joined = ' '.join(t for t in texts if t)
            # سطر العناوين
            if headers is None or any(k in joined for k in NAME_KEYS) and any(k in joined for k in PRICE_KEYS) and not re.search(r'\d{2,}', joined.replace('$', '')):
                if any(k in (t or '') for t in texts for k in NAME_KEYS) and any(k in (t or '') for t in texts for k in PRICE_KEYS):
                    headers = [t or '' for t in texts]
                    roles = {}
                    for i, h in enumerate(headers):
                        if not h:
                            continue
                        if any(k in h for k in NAME_KEYS) and 'name' not in roles.values():
                            roles[i] = 'name'
                        elif any(k in h for k in PRICE_KEYS) and 'price' not in roles.values():
                            roles[i] = 'price'
                        elif any(k in h for k in BARCODE_KEYS):
                            roles[i] = 'barcode'
                        elif any(k in h for k in CODE_KEYS):
                            roles[i] = 'code'
                        elif any(k in h for k in PACK_KEYS):
                            roles[i] = 'pack'
                        else:
                            roles[i] = 'extra'
                    continue
            if headers is None:
                continue
            name_col = next((i for i, r in roles.items() if r == 'name'), None)
            if name_col is None or name_col >= len(cells) or not cells[name_col]:
                continue
            name = text_of(page, cells[name_col])
            price_col = next((i for i, r in roles.items() if r == 'price'), None)
            price_txt = texts[price_col] if price_col is not None and price_col < len(texts) else ''
            if not name or any(k in name for k in NAME_KEYS) and not price_txt:
                continue
            # التصنيف: عمود بلا عنوان فيه نص مش رقم (خلية مدموجة على كذا سطر بتطلع بأول سطر بس)
            for i, c in enumerate(cells):
                if i in roles or i == name_col:
                    continue
                rc = region_category(page, cells, i)
                if rc is not None:
                    cat_by_col[i] = '' if re.fullmatch(r'[\d.]*', rc) else rc
                    continue
                if c is None:
                    continue  # مكمّل لخلية مدموجة: نفس التصنيف
                t = text_of(page, c)
                if t and not re.fullmatch(r'[\d.]+', t):
                    cat_by_col[i] = t
                elif not t:
                    cat_by_col[i] = ''
            category = next((v for v in cat_by_col.values() if v), '')
            row = {'الاسم': name, 'التصنيف': category}
            m = re.search(r'\d+(?:[.,]\d+)?', price_txt or '')
            row['سعر المبيع'] = float(m.group(0).replace(',', '.')) if m else None
            for i, r in roles.items():
                if i >= len(cells) or r in ('name', 'price'):
                    continue
                v = text_of(page, cells[i]) if cells[i] else ''
                key = {'code': 'الرمز', 'barcode': 'الباركود'}.get(r, headers[i])
                row[key] = v
            items.append(row)
        pdf.close()
    vote_words(items)
    head = headers or []
    extra = [head[i] for i, r in sorted(roles.items()) if r in ('pack', 'extra')]
    has = {k for it in items for k, v in it.items() if v not in ('', None)}
    cols = [c for c in ['الرمز', 'الاسم', 'الوحدة', 'التصنيف', 'الباركود', 'سعر المبيع', 'العملة'] if c in has or c in ('الاسم', 'الوحدة', 'سعر المبيع', 'العملة')]
    cols += [c for c in extra if c in has]
    for it in items:
        it['الوحدة'] = unit
        it['العملة'] = currency
    return cols, items


DOT_LETTERS = set('بتثنيىئ')


def _dot_slip(w: str, best: str) -> bool:
    """فرق حرف واحد من الحروف المنقّطة (اللي القراءة بتضيّعها): الذهي/الذهى ← الذهبي."""
    ops = [o for o in difflib.SequenceMatcher(None, w, best, autojunk=False).get_opcodes() if o[0] != 'equal']
    if len(ops) != 1:
        return False
    op, a1, a2, b1, b2 = ops[0]
    changed = set(w[a1:a2]) | set(best[b1:b2])
    return bool(changed) and changed <= DOT_LETTERS and (a2 - a1) <= 1 and (b2 - b1) <= 2


def vote_words(items):
    """تصحيح بالأغلبية: كلمة نادرة بينها وبين كلمة متكررة بالملف حرف منقّط بس (الذهي ← الذهبي) بتصير متلها."""
    from collections import Counter
    keys = ('الاسم', 'التصنيف')
    cnt = Counter(w for it in items for k in keys for w in str(it.get(k) or '').split() if not re.search(r'\d', w))
    common = [w for w, n in cnt.items() if n >= 3]
    fix = {}
    for w, n in cnt.items():
        if len(w) < 3:
            continue
        cands = [c for c in common if c != w and cnt[c] >= 2 * n and _dot_slip(w, c)]
        if cands:
            fix[w] = max(cands, key=lambda c: cnt[c])
    for it in items:
        for k in keys:
            if it.get(k):
                it[k] = ' '.join(fix.get(w, w) for w in str(it[k]).split())


def guess_currency(paths: list[str]) -> str:
    for p in paths:
        with pdfplumber.open(p) as pdf:
            t = ' '.join((pg.extract_text() or '') for pg in pdf.pages[:1])
        if '$' in t or 'دولار' in t[::-1] or 'دولار' in t:
            return 'دولار'
    return ''


def write_xlsx(cols, items, out):
    wb = Workbook()
    ws = wb.active
    ws.title = 'المواد'
    ws.sheet_view.rightToLeft = True
    ws.append(cols)
    for it in items:
        ws.append([it.get(c) if it.get(c) not in ('',) else None for c in cols])
    widths = {'الاسم': 52, 'التصنيف': 16, 'ملاحظات': 18, 'العروضات': 24}
    for i, c in enumerate(cols, 1):
        ws.column_dimensions[ws.cell(1, i).column_letter].width = widths.get(c, 13)
        ws.cell(1, i).font = Font(bold=True, color='FFFFFF')
        ws.cell(1, i).fill = PatternFill('solid', fgColor='1F6F54')
        ws.cell(1, i).alignment = Alignment(horizontal='center')
    ws.freeze_panes = 'A2'
    wb.save(out)


def main():
    ap = argparse.ArgumentParser(description='PDF ← Excel لاستيراد المواد بوزن')
    ap.add_argument('pdf', nargs='+')
    ap.add_argument('-o', '--out')
    ap.add_argument('--currency', help='العملة (دولار، ليرة...). الافتراضي: دولار إذا الملف فيه $')
    ap.add_argument('--unit', default='', help='الوحدة لكل المواد (مثلاً طرد). الافتراضي: طرد إذا السعر «سعر الطرد»، وإلا قطعة')
    a = ap.parse_args()
    if not TESSERACT:
        print('تنبيه: tesseract مش منصّب، فالحروف الناقصة بالملف رح تضل ناقصة.', file=sys.stderr)
    currency = a.currency or guess_currency(a.pdf) or ''
    cols, items = convert(a.pdf, currency, a.unit or 'قطعة')
    if not a.unit:
        with pdfplumber.open(a.pdf[0]) as pdf:
            t = norm(visual_to_logical(pdf.pages[0].extract_text() or ''))
        if 'الطرد' in t or 'درطلا' in (pdf and t):
            for it in items:
                it['الوحدة'] = 'طرد'
    out = a.out or os.path.splitext(a.pdf[0])[0] + '-وزن.xlsx'
    write_xlsx(cols, items, out)
    print(f'{len(items)} مادة ← {out}')


if __name__ == '__main__':
    main()
