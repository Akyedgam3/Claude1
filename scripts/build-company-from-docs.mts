// يبني شركة جديدة من كشف حساب مورّد (docs.json) ويطلّع نسخة احتياطية .wazn جاهزة للاستعادة.
// الاستعمال: npx tsx scripts/build-company-from-docs.mts <docs.json> <config.json> <out.wazn>
// config: { name, activity, username, password, ownerName, supplier: {name, phone}, usdRate, boxes: [{id,name,currency}] }
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chartFor, DEFAULT_CURRENCIES, defaultTaxes } from '../src/core';
import { PRICE_SCALE } from '../src/core/money';
import { SYSTEM_ACCOUNTS } from '../src/core/chart-templates';
import { packBackup, BACKUP_FILES } from '../src/app/backup-pack';
import { CompanyStore } from '../src/storage/company-store';
import { partyBalance } from '../src/core/reports';

interface Line { name: string; qty: number; price: number; total: number }
interface Doc { kind: 'purchase' | 'return' | 'cash'; date: string; amount: number; debit: number; credit: number; memo: string; lines: Line[]; discount?: number }

const [docsPath, cfgPath, outPath] = process.argv.slice(2);
const docs: Doc[] = JSON.parse(fs.readFileSync(docsPath!, 'utf8'));
const cfg = JSON.parse(fs.readFileSync(cfgPath!, 'utf8'));
const iso = (d: string) => d.split('/').reverse().join('-'); // 13/08/2026 ← 2026-08-13
const cents = (x: number) => Math.round(x * 100);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wazn-build-'));
const { store, recoveryCode } = CompanyStore.create(path.join(dir, 'co'), {
  info: { name: cfg.name, activity: cfg.activity, baseCurrency: 'SYP', fiscalYearStart: '01-01', ...(cfg.phone ? { phone: cfg.phone } : {}) },
  currencies: DEFAULT_CURRENCIES,
  accounts: chartFor(cfg.activity, 'SYP'),
  taxes: defaultTaxes('SYP'),
  owner: { username: cfg.username, displayName: cfg.ownerName, password: cfg.password },
});
const L = store.ledger;

for (const b of cfg.boxes ?? []) L.saveAccount({ id: b.id, name: b.name, type: 'asset', parentId: '11', isGroup: false, currency: b.currency });

// سعر الدولار من أول تاريخ
const first = iso(docs[0]!.date);
L.setRate({ date: first, currency: 'USD', kind: 'market', rate: cfg.usdRate });

const supplierId = 'sup-sm';
L.saveParty({ id: supplierId, kind: 'supplier', name: cfg.supplier.name, ...(cfg.supplier.phone ? { phone: cfg.supplier.phone } : {}) });

// المواد: كل اسم مرة وحدة، بسعر آخر شراء
const items = new Map<string, string>();
let code = 1;
for (const d of docs)
  for (const l of d.lines) {
    if (items.has(l.name)) continue;
    const id = `it${code}`;
    items.set(l.name, id);
    L.saveItem({ id, code: String(code), name: l.name, kind: 'stock', unit: 'قطعة', price: 0, priceCurrency: 'USD' });
    code++;
  }

// سعر الوحدة (بالسنت، مع كسور لحد PRICE_SCALE) اللي بيعطي نفس إجمالي السطر بالضبط
function unitPrice(total: number, qty: number): number {
  const base = Math.round((total / qty) * PRICE_SCALE);
  for (const k of [0, 1, -1, 2, -2, 3, -3]) {
    const p = (base + k) / PRICE_SCALE;
    if (Math.round(qty * p) === total) return p;
  }
  throw new Error(`ما في سعر بيعطي ${total} لكمية ${qty}`);
}

// مرتجعات لمواد ما إلها شراء بالكشف: منسمح بالسالب وقت البناء ومنرجّعه
L.updateCompany({ allowNegativeStock: true });
// الدفعات للمورد طلعت من صندوق الدولار: رصيد افتتاحي بقدّها حتى ما يطلع الصندوق بالسالب (المبيعات مش مسجّلة)
const paidOut = docs.filter((d) => d.kind === 'cash').reduce((s, d) => s + cents(d.credit) - cents(d.debit), 0);
if (paidOut > 0) L.postVoucher({ kind: 'receipt', date: first, amount: paidOut, currency: 'USD', accountId: SYSTEM_ACCOUNTS.capital, cashAccountId: '1108', memo: 'رصيد افتتاحي لصندوق الدولار (الدفعات للمورد)' });
let n = 0;
for (const d of docs) {
  const date = iso(d.date);
  if (d.kind === 'cash') {
    // دفعة = سند دفع للمورد من صندوق الدولار؛ قيد مدين (فرنجي) = سند قبض منه
    L.postVoucher({ kind: d.credit ? 'payment' : 'receipt', date, amount: cents(d.amount), currency: 'USD', partyId: supplierId, cashAccountId: '1108', memo: d.credit ? 'دفعة للمورد' : d.memo });
    n++;
    continue;
  }
  const lines = d.lines.map((l) => ({
    itemId: items.get(l.name)!,
    qty: Math.round(l.qty * 1000) / 1000, // البرنامج بيحفظ الكمية لـ3 منازل (2/3 ← 0.667)
    // السعر من الإجمالي (بعض الأسعار كسور طويلة بالكشف): السطر بيطلع نفس الإجمالي بالسنت
    price: unitPrice(cents(l.total), Math.round(l.qty * 1000) / 1000),
  }));
  const inv = L.postInvoice({
    kind: d.kind === 'purchase' ? 'purchase' : 'purchase_return',
    date,
    partyId: supplierId,
    currency: 'USD',
    lines,
    ...(d.discount ? { discount: cents(d.discount) } : {}),
    paid: 0,
    dueDate: '',
  });
  const want = cents(d.amount - (d.discount ?? 0));
  if (inv.total !== want) throw new Error(`مبلغ الفاتورة ${d.date}: ${inv.total} بدل ${want} sub ${inv.subtotal} disc ${inv.discount} ${JSON.stringify(inv.lines.map((x, i) => [x.qty, x.price, Math.round(x.qty * x.price / 1e6), lines[i]!.price, cents(d.lines[i]!.total)]).filter((r) => r[2] !== r[4]))}`);
  n++;
}

L.updateCompany({ allowNegativeStock: false });
const neg = Object.entries(L.state.stock).filter(([, s]) => s.totalQty < 0).map(([id, s]) => `${L.state.items[id]?.name}: ${s.totalQty}`);
console.log('negative', neg.length, neg.join(' | '));
const bal = partyBalance(L.state, supplierId);
console.log('docs', n, 'items', items.size, 'supplier USD', bal.byCurrency, 'base', bal.base);

store.close();
const files: Record<string, Uint8Array> = {};
for (const f of BACKUP_FILES) {
  const p = path.join(dir, 'co', f);
  if (fs.existsSync(p)) files[f] = fs.readFileSync(p);
}
fs.writeFileSync(outPath!, packBackup(files));
console.log('wrote', outPath, 'recovery', recoveryCode);
