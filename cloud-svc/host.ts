// وزن سحابي (نموذج): الشركة كاملة بتشتغل على السيرفر. نفس الدفتر (src/core) ونفس المنفّذ بالصلاحيات (src/app/executor.ts)
// اللي بيستعملهم الجهاز الرئيسي اليوم، بس هون السيرفر هو «الجهاز الرئيسي». التخزين مجرّد واجهة `Db` (SQLite بالـDurable Object، أو ذاكرة للاختبارات).
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { Ledger, applyEvent, emptyState } from '../src/core/ledger';
import { execute } from '../src/app/executor';
import { DEFAULT_CURRENCIES } from '../src/core/money';
import { chartFor, defaultTaxes } from '../src/core/chart-templates';
import type { Activity, CompanyEvent, CompanyState, User } from '../src/core/types';
import type { CompanyStore } from '../src/storage/company-store';

export interface Db {
  events(afterSeq?: number): { seq: number; json: string }[];
  saveEvent(seq: number, json: string): void;
  getCred(userId: string): { salt: string; hash: string } | null;
  setCred(userId: string, salt: string, hash: string): void;
  getSession(token: string): string | null;
  setSession(token: string, userId: string): void;
  delSession(token: string): void;
}

/** ذاكرة (للاختبارات). */
export class MemoryDb implements Db {
  private ev: { seq: number; json: string }[] = [];
  private cred = new Map<string, { salt: string; hash: string }>();
  private sess = new Map<string, string>();
  events(after = 0) { return this.ev.filter((e) => e.seq > after); }
  saveEvent(seq: number, json: string) { this.ev.push({ seq, json }); }
  getCred(id: string) { return this.cred.get(id) ?? null; }
  setCred(id: string, salt: string, hash: string) { this.cred.set(id, { salt, hash }); }
  getSession(t: string) { return this.sess.get(t) ?? null; }
  setSession(t: string, id: string) { this.sess.set(t, id); }
  delSession(t: string) { this.sess.delete(t); }
}

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const randomHex = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
const hashPassword = (password: string, salt: string) => hex(pbkdf2(sha256, new TextEncoder().encode(password), new TextEncoder().encode(salt), { c: 60_000, dkLen: 32 }));
const same = (a: string, b: string) => { let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; };
const fail = (m: string): never => { throw new Error(m); };

export interface CreateInput {
  name: string;
  activity: Activity;
  baseCurrency: string;
  owner: { username: string; displayName: string; password: string };
}

export class CloudHost {
  readonly ledger: Ledger;
  seq = 0;
  /** يلبّي ما يحتاجه المنفّذ من CompanyStore (الباقي ما بيستعمله). */
  private listeners = new Set<(event: CompanyEvent, seq: number) => void>();

  constructor(private readonly db: Db) {
    const state = emptyState();
    for (const e of db.events()) { applyEvent(state, JSON.parse(e.json) as CompanyEvent); this.seq = e.seq; }
    this.ledger = new Ledger((event) => this.append(event), state);
  }

  get created(): boolean { return !!this.ledger.state.info; }

  private append(event: CompanyEvent): void {
    const seq = this.seq + 1;
    this.db.saveEvent(seq, JSON.stringify(event));
    this.seq = seq;
    for (const l of this.listeners) l(event, seq);
  }

  onEvent(fn: (event: CompanyEvent, seq: number) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  create(o: CreateInput): User {
    if (this.created) fail('الشركة موجودة مسبقاً');
    if (o.owner.password.length < 6) fail('كلمة السر يجب أن تكون 6 أحرف على الأقل');
    const base = o.baseCurrency;
    const owner: User = { id: crypto.randomUUID(), username: o.owner.username.trim(), displayName: o.owner.displayName.trim(), role: 'owner', active: true };
    this.ledger.createCompany({ name: o.name, activity: o.activity, baseCurrency: base, fiscalYearStart: '01-01' } as never, DEFAULT_CURRENCIES, chartFor(o.activity, base), defaultTaxes(base), undefined, owner);
    this.setPassword(owner.id, o.owner.password);
    return owner;
  }

  // ── كلمات السر والجلسات ──
  setPassword(userId: string, password: string): void {
    const salt = randomHex(16);
    this.db.setCred(userId, salt, hashPassword(password, salt));
  }
  verify(username: string, password: string): User | null {
    const u = Object.values(this.ledger.state.users).find((x) => x.username === username.trim() && x.active);
    const c = u ? this.db.getCred(u.id) : null;
    if (!u || !c) { hashPassword(password, 'x'); return null; } // نفس الوقت تقريباً
    return same(hashPassword(password, c.salt), c.hash) ? u : null;
  }
  login(username: string, password: string): { token: string; user: User } {
    const user = this.verify(username, password) ?? fail('اسم المستخدم أو كلمة السر غير صحيحة');
    const token = randomHex(24);
    this.db.setSession(token, user.id);
    return { token, user };
  }
  logout(token: string): void { this.db.delSession(token); }
  userOf(token: string): User {
    const id = this.db.getSession(String(token)) ?? fail('انتهت الجلسة، سجّل دخول من جديد');
    const u = this.ledger.state.users[id];
    if (!u || !u.active) fail('هذا المستخدم موقوف أو محذوف');
    return u!;
  }

  // ── نفس واجهة CloudCompany ──
  snapshot(token: string): { state: CompanyState; seq: number } {
    this.userOf(token);
    return { state: this.ledger.state, seq: this.seq };
  }
  eventsAfter(token: string, seq: number): { items: { event: CompanyEvent; seq: number }[]; seq: number } {
    this.userOf(token);
    return { items: this.db.events(seq).map((e) => ({ event: JSON.parse(e.json) as CompanyEvent, seq: e.seq })), seq: this.seq };
  }
  call(token: string, method: string, args: unknown[]): { value: unknown; seq: number } {
    const user = this.userOf(token);
    return execute(this.asStore(user), user, method, args);
  }

  /** المنفّذ بيحتاج فقط: ledger، lastSeq، verify، setPassword، syncUser، user، batch. */
  private asStore(user: User): CompanyStore {
    const self = this;
    return {
      ledger: this.ledger,
      user,
      viaRecovery: false,
      get lastSeq() { return self.seq; },
      verify: (u: string, p: string) => self.verify(u, p),
      setPassword: (id: string, p: string) => self.setPassword(id, p),
      syncUser: () => undefined,
      rotateRecoveryCode: () => fail('رمز الاسترداد غير متوفر بالنسخة السحابية'),
    } as unknown as CompanyStore;
  }
}
