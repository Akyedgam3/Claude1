// الجهاز البعيد (جوال بالبيت مثلاً): بيبعت طلبات للجهاز الرئيسي عبر السحابة وبيستقبل العمليات الجديدة أول بأول.
import { applyEvent, Ledger } from '../core/ledger';
import { recordIds, replayIds } from '../core/ids';
import type { CompanyEvent, CompanyState, User } from '../core/types';
import type { EventItem } from '../app/lan';
import { execute, isSpecialMethod } from '../app/executor';
import type { CompanyStore } from '../storage/company-store';
import { eventId, QUEUE_PREFIX, SESSION_EXPIRED, type CloudRequest, type LatestInfo, type QueuedOp } from './host';
import { seal, unseal } from './seal';
import type { CloudRoom } from './code';
import type { CloudDoc, CloudTransport } from './transport';

export const OFFLINE = 'الجهاز الرئيسي غير متصل حالياً. تأكد أن البرنامج مفتوح عليه وأنه متصل بالإنترنت.';

/** عملية انعملت والجهاز الرئيسي مطفي، بانتظار تتنفّذ عليه. */
export interface PendingOp {
  id: string;
  method: string;
  at: number;
}

/** نتيجة العمليات المأجّلة لما يرجع الجهاز الرئيسي. */
export interface QueueReport {
  done: number;
  failed: { method: string; error: string }[];
}

/** بصمة كلمة السر المحلية: لفتح الشركة على الجوال والجهاز الرئيسي مطفي (بس إذا دخل بنفس الحساب قبل). */
export async function cloudVerifier(room: string, username: string, password: string): Promise<string> {
  const data = new TextEncoder().encode(`wazn-offline|${room}|${username.trim().toLowerCase()}|${password}`);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

interface Snapshot {
  seq: number;
  epoch: number;
  iv: string;
  parts: number;
  /** بصمة آخر عملية بسجل الجهاز الرئيسي. */
  hash?: string;
  /** الفرق بس (عمليات بعد اللي عندنا) بدل الحالة كاملة. */
  delta?: boolean;
}

/** نسخة محفوظة عالجهاز البعيد من بيانات المحل: بتفتح فوراً، وبالاتصال الجاي منطلب الفرق بس. */
export interface CloudCache {
  state: CompanyState;
  seq: number;
  hash: string;
}

export class CloudClient {
  private state: CompanyState | null = null;
  private seq = 0;
  private epoch = 0;
  /** بصمة آخر عملية وصلتنا (إذا معروفة): منطلب بعدها الفرق بس. */
  private hash = '';
  private token = '';
  private offEvents: (() => void) | null = null;
  private offMeta: (() => void) | null = null;
  private probe: ReturnType<typeof setInterval> | null = null;
  /** كل قديش منفحص إذا رجع الجهاز الرئيسي ونحنا شغّالين على آخر نسخة. */
  probeMs = 20_000;
  private resyncing: Promise<void> | null = null;
  private closed = false;
  private lastId = '';
  /** العمليات المأجّلة (من كل الأجهزة) اللي انطبّقت على نسختنا. */
  private applied = new Set<string>();
  private offQueue: (() => void) | null = null;
  user: User | null = null;
  companyName = '';
  timeoutMs = 25_000;
  /** الجهاز الرئيسي مطفي: عم نشتغل على آخر نسخة، والعمليات الجديدة بتستنى. */
  offline = false;
  /** وقت آخر نسخة وصلت من الجهاز الرئيسي. */
  syncedAt = 0;
  /** العمليات المأجّلة اللي لسا ما وصلت نتيجتها. */
  pending: PendingOp[] = [];
  private onEvents: ((items: EventItem[]) => void) | null = null;
  /** تغيّر الوضع (مطفي/شغّال) أو عدد العمليات المأجّلة. */
  onMode: () => void = () => undefined;
  /** تغيّرت النسخة اللي عندنا (لحفظها عالجهاز). */
  onChange: () => void = () => undefined;
  /** نتيجة العمليات المأجّلة بعد ما رجع الجهاز الرئيسي. */
  onQueueReport: (r: QueueReport) => void = () => undefined;

  constructor(
    private readonly t: CloudTransport,
    private readonly room: CloudRoom,
    private readonly creds: { username: string; password: string; deviceId: string; deviceName: string },
  ) {}

  /** يبعت طلب وينتظر الرد. */
  private async request<T>(req: CloudRequest, timeoutMs = this.timeoutMs): Promise<T & { ok: true }> {
    const id = `${Date.now().toString(36).padStart(9, '0')}${[...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
    this.lastId = id;
    const r = this.room.room;
    const reply = new Promise<CloudDoc>((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        void this.t.del(r, 'req', id).catch(() => undefined);
        reject(new Error(OFFLINE));
      }, timeoutMs);
      const off = this.t.watchDoc(r, 'res', id, (d) => {
        if (!d) return;
        clearTimeout(timer);
        off();
        resolve(d);
      });
    });
    await this.t.set(r, 'req', id, { ...(await seal(this.room.key, `req/${id}`, req)), at: Date.now() });
    const doc = await reply;
    void this.t.del(r, 'res', id).catch(() => undefined);
    const res = await unseal<{ ok: boolean; error?: string; expired?: boolean } & T>(this.room.key, `res/${id}`, doc);
    if (!res.ok) {
      const e = new Error(res.error ?? 'خطأ') as Error & { expired?: boolean };
      e.expired = !!res.expired;
      throw e;
    }
    const sn = res as unknown as Partial<Snapshot>;
    if (sn.parts) {
      if (sn.delta) this.applyDelta(sn as Snapshot, await this.readParts<EventItem[]>(id, sn as Snapshot));
      else this.applySnapshot(id, sn as Snapshot, await this.readParts<CompanyState>(id, sn as Snapshot));
    }
    return res as T & { ok: true };
  }

  private async readParts<T>(id: string, snap: Snapshot): Promise<T> {
    const r = this.room.room;
    const parts: string[] = [];
    for (let i = 0; i < snap.parts; i++) {
      const d = await this.t.get(r, 'snap', `${id}_${i}`);
      if (!d?.ct) throw new Error('ما وصلت بيانات الشركة كاملة، جرّب مرة ثانية');
      parts.push(d.ct);
    }
    for (let i = 0; i < snap.parts; i++) void this.t.del(r, 'snap', `${id}_${i}`).catch(() => undefined);
    return unseal<T>(this.room.key, `snap/${id}`, { iv: snap.iv, ct: parts.join('') });
  }

  private applySnapshot(_id: string, snap: Snapshot, state: CompanyState): void {
    this.state = state;
    this.seq = snap.seq;
    this.hash = snap.hash ?? '';
    this.epoch = snap.epoch;
    this.syncedAt = Date.now();
    this.onChange();
  }

  /** الفرق فوق النسخة اللي عندنا (من آخر عملية عندنا لآخر عملية عالجهاز الرئيسي). */
  private applyDelta(snap: Snapshot, items: EventItem[]): void {
    if (!this.state) throw new Error('ما في نسخة محلية');
    // منتأكد إنها متسلسلة قبل ما نلمس النسخة
    const fresh = items.filter((it) => it.seq > this.seq);
    if (fresh.some((it, i) => it.seq !== this.seq + 1 + i) || (fresh.length ? fresh[fresh.length - 1]!.seq : this.seq) !== snap.seq) throw new Error('الفرق ناقص، جرّب مرة تانية');
    for (const it of items) {
      if (it.seq <= this.seq) continue;
      if (it.seq !== this.seq + 1) throw new Error('فجوة بالعمليات');
      applyEvent(this.state, it.event);
      this.seq = it.seq;
    }
    this.hash = snap.hash ?? '';
    this.seq = snap.seq;
    this.epoch = snap.epoch;
    this.syncedAt = Date.now();
    this.onChange();
  }

  /** «عندي نسخة لحد هون»: بالطلب منخلّي الجهاز الرئيسي يبعت الفرق بس. */
  private have(): { have?: { seq: number; hash: string } } {
    return this.state && this.hash && this.seq > 0 ? { have: { seq: this.seq, hash: this.hash } } : {};
  }

  /** نسخة محفوظة من قبل (من آخر مرة): منبلّش منها، والدخول بيجيب الفرق بس. */
  useCache(cache: CloudCache | null | undefined): void {
    if (!cache?.state || !(cache.seq > 0) || !cache.hash) return;
    this.state = cache.state;
    this.seq = cache.seq;
    this.hash = cache.hash;
  }

  /** النسخة الحالية للحفظ عالجهاز (null إذا ما في بصمة معروفة). */
  cache(): CloudCache | null {
    return this.state && this.hash && this.seq > 0 ? { state: this.state, seq: this.seq, hash: this.hash } : null;
  }

  /** بصمة كلمة السر لهالحساب (بتنحفظ بعد أول دخول ناجح). */
  verifier(): Promise<string> {
    return cloudVerifier(this.room.room, this.creds.username, this.creds.password);
  }

  /**
   * الجهاز الرئيسي مطفي: منفتح آخر نسخة محفوظة بالسحابة مع العمليات اللي بعدها.
   * لازم يكون هالحساب دخل من هالجوال قبل (منتحقق من كلمة السر محلياً).
   */
  async openOffline(expectedVerifier: string | null | undefined, pending: PendingOp[] = []): Promise<{ user: User; companyName: string; state: CompanyState; seq: number }> {
    if (!expectedVerifier || (await this.verifier()) !== expectedVerifier) {
      throw new Error('الجهاز الرئيسي مطفي حالياً. لتشتغل وهو مطفي لازم تكون داخل بهالحساب من هالجوال مرة وحدة على الأقل وهو شغّال، وكلمة السر نفسها.');
    }
    await this.loadLatest();
    const name = this.creds.username.trim().toLowerCase();
    const user = Object.values(this.state!.users).find((u) => u.username.toLowerCase() === name && u.active);
    if (!user) throw new Error('هذا المستخدم موقوف');
    this.user = user;
    this.companyName = this.state!.info?.name ?? '';
    this.offline = true;
    this.pending = [...pending];
    this.watchQueue();
    return { user, companyName: this.companyName, state: this.state!, seq: this.seq };
  }

  /**
   * آخر نسخة كاملة من بيانات المحل بالسحابة مع العمليات اللي بعدها، بدون الجهاز الرئيسي.
   * للاسترجاع لما يضيع الجهاز الرئيسي: رمز الاتصال لحالو بيفتحها (هو مفتاح التشفير).
   */
  async latestState(): Promise<CompanyState> {
    await this.loadLatest();
    return this.state!;
  }

  private async loadLatest(): Promise<void> {
    const r = this.room.room;
    const meta = await this.t.get(r, 'meta', 'latest');
    if (!meta?.ct) throw new Error(OFFLINE);
    const info = await unseal<LatestInfo>(this.room.key, 'meta/latest', meta);
    // النسخة المحفوظة عالجوال نفس النسخة بالسحابة أو أحدث منها: ما في داعي ننزّل كل البيانات
    const mine = this.state && this.hash && (this.seq > info.seq || (this.seq === info.seq && info.hash === this.hash));
    if (!mine) {
      const parts: string[] = [];
      for (let i = 0; i < info.parts; i++) {
        const d = await this.t.get(r, 'snap', `${info.prefix}${i}`);
        if (!d?.ct) throw new Error('النسخة المحفوظة عم تتحدّث هلق، جرّب بعد شوي');
        parts.push(d.ct);
      }
      this.state = await unseal<CompanyState>(this.room.key, 'snap/latest', { iv: info.iv, ct: parts.join('') });
      this.seq = info.seq;
      this.hash = info.hash ?? '';
    }
    this.epoch = info.epoch;
    this.syncedAt = info.at;
    // العمليات اللي صارت بعد النسخة (لآخر لحظة كان فيها الجهاز الرئيسي شغّال)
    const prefix = `${String(info.epoch).padStart(13, '0')}_`;
    for (const id of await this.t.list(r, 'events')) {
      if (!id.startsWith(prefix) || id <= eventId(info.epoch, info.seq)) continue;
      const d = await this.t.get(r, 'events', id);
      if (!d) continue;
      const items = await unseal<EventItem[]>(this.room.key, `events/${id}`, d).catch(() => [] as EventItem[]);
      const fresh = items.filter((it) => it.seq > this.seq);
      if (!fresh.length || fresh[0]!.seq !== this.seq + 1) continue;
      for (const it of fresh) applyEvent(this.state!, it.event);
      this.seq = fresh[fresh.length - 1]!.seq;
      this.hash = fresh[fresh.length - 1]!.hash ?? '';
      this.syncedAt = Math.max(this.syncedAt, d.at ?? 0);
    }
    // العمليات اللي انعملت من كل الأجهزة والرئيسي مطفي (محفوظة بالسحابة لحد ما يرجع):
    // منطبّقها كلها، فكل جهاز بيشوف شغل التاني، وما بيضيع شي إذا انسكّر البرنامج
    this.applied.clear();
    const queued: { id: string; data: CloudDoc }[] = [];
    for (const id of await this.t.list(r, 'req')) {
      if (!id.startsWith(QUEUE_PREFIX)) continue;
      const d = await this.t.get(r, 'req', id).catch(() => null);
      if (d) queued.push({ id, data: d });
    }
    await this.applyQueued(queued, false);
  }

  /** عمليات مأجّلة (من هالجهاز أو غيره) ← على نسختنا بنفس المعرّفات، بالترتيب متل ما رح تتنفّذ عالرئيسي. */
  private async applyQueued(docs: { id: string; data: CloudDoc }[], notify = true): Promise<void> {
    if (!this.state) return;
    const all: EventItem[] = [];
    for (const d of [...docs].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      if (!d.id.startsWith(QUEUE_PREFIX) || this.applied.has(d.id)) continue;
      this.applied.add(d.id);
      let op: QueuedOp;
      try {
        op = await unseal<QueuedOp>(this.room.key, `req/${d.id}`, d.data);
      } catch {
        continue;
      }
      const name = String(op.username ?? '').trim().toLowerCase();
      const user = Object.values(this.state.users).find((u) => u.username.toLowerCase() === name && u.active);
      if (!user || typeof op.method !== 'string' || isSpecialMethod(op.method)) continue;
      const events: EventItem[] = [];
      try {
        // على نسخة أول: إذا فشلت هون (رصيد، صلاحية...) ما منخرّب نسختنا، والرئيسي بيبلّغ عنها لما يرجع
        const ids = Array.isArray(op.ids) ? op.ids.map(String) : [];
        const run = (state: CompanyState, sink: (e: CompanyEvent) => void) =>
          replayIds(ids, () => execute({ ledger: new Ledger(sink, state), lastSeq: this.seq } as unknown as CompanyStore, user, op.method, structuredClone(Array.isArray(op.args) ? op.args : [])));
        run(structuredClone(this.state), () => undefined);
        run(this.state, (event) => events.push({ event, seq: this.seq + events.length + 1 }));
      } catch {
        continue;
      }
      if (!events.length) continue;
      this.seq = events[events.length - 1]!.seq;
      this.hash = '';
      all.push(...events);
    }
    if (notify && all.length) {
      this.onEvents?.(all);
      this.onChange();
    }
  }

  /** والرئيسي مطفي: أي عملية بتنعمل من جهاز تاني بتوصل لهون فوراً. */
  private watchQueue(): void {
    this.offQueue?.();
    this.offQueue = this.t.watch(this.room.room, 'req', null, (docs) => {
      if (!this.offline) return;
      void this.applyQueued(docs.filter((d) => d.id.startsWith(QUEUE_PREFIX)));
    });
  }

  /**
   * عملية والجهاز الرئيسي مطفي: بتتسجّل بالسحابة لتتنفّذ عليه لما يرجع، وبتبيّن هون فوراً
   * (منجرّبها على نسخة من البيانات بنفس الصلاحيات قبل ما نسجّلها).
   */
  private async runLocal(method: string, args: unknown[], orig?: string): Promise<{ value: unknown; seq: number }> {
    if (!this.state || !this.user) throw new Error('غير متصل');
    if (isSpecialMethod(method)) throw new Error('هالعملية بتحتاج الجهاز الرئيسي يكون شغّال');
    const run = (state: CompanyState, sink: (e: CompanyEvent) => void) => {
      const ledger = new Ledger(sink, state);
      return execute({ ledger, lastSeq: this.seq } as unknown as CompanyStore, this.user!, method, structuredClone(args));
    };
    // تجربة على نسخة: إذا في خطأ (رصيد، صلاحية...) ما منسجّل شي. ومنسجّل المعرّفات اللي طلعت،
    // والتنفيذ الحقيقي هون وعالجهاز الرئيسي بيستعملها نفسها
    const trial = recordIds(() => run(structuredClone(this.state!), () => undefined));
    const id = `${QUEUE_PREFIX}${Date.now().toString(36).padStart(9, '0')}${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
    const op: QueuedOp = { op: 'queued', username: this.creds.username, password: this.creds.password, method, args, at: Date.now(), ...(orig ? { orig } : {}), ...(trial.ids.length ? { ids: trial.ids } : {}) };
    this.applied.add(id); // قبل الكتابة: المراقبة ما تطبّقها مرتين
    try {
      await this.t.set(this.room.room, 'req', id, { ...(await seal(this.room.key, `req/${id}`, op)), at: op.at });
    } catch {
      this.applied.delete(id);
      throw new Error('ما في إنترنت على الجوال. العملية ما انحفظت، جرّب لما يرجع النت.');
    }
    const events: EventItem[] = [];
    const { value } = replayIds(trial.ids, () => run(this.state!, (event) => events.push({ event, seq: this.seq + events.length + 1 })));
    if (events.length) this.seq = events[events.length - 1]!.seq;
    if (events.length) this.hash = ''; // نسختنا صار فيها عمليات مش من سجل الجهاز الرئيسي: المرة الجاية نسخة كاملة
    this.pending.push({ id, method, at: op.at });
    if (events.length) this.onEvents?.(events);
    this.onMode();
    return { value: value ?? null, seq: this.seq };
  }

  /** لما يرجع الجهاز الرئيسي: منستنى نتيجة كل عملية مأجّلة ومنبلّغ عنها. */
  collectQueued(): void {
    const ops = [...this.pending];
    if (!ops.length) return;
    const report: QueueReport = { done: 0, failed: [] };
    let left = ops.length;
    const finish = (op: PendingOp, error?: string) => {
      this.pending = this.pending.filter((p) => p.id !== op.id);
      if (error) report.failed.push({ method: op.method, error });
      else report.done++;
      if (--left === 0) {
        this.onMode();
        this.onQueueReport(report);
      }
    };
    for (const op of ops) {
      const off = this.t.watchDoc(this.room.room, 'res', op.id, (d) => {
        if (!d) return;
        off();
        void (async () => {
          try {
            const res = await unseal<{ ok: boolean; error?: string }>(this.room.key, `res/${op.id}`, d);
            finish(op, res.ok ? undefined : (res.error ?? 'خطأ'));
          } catch {
            finish(op, 'ما قدرنا نقرا النتيجة');
          }
          void this.t.del(this.room.room, 'res', op.id).catch(() => undefined);
        })();
      });
    }
  }

  /** فحص سريع إنو الجهاز الرئيسي شغّال ورمز الاتصال صح. */
  /** الجهاز الرئيسي كتب إنه انطفى (سكّر البرنامج عادي)؟ */
  async hostMarkedOff(): Promise<boolean> {
    try {
      const d = await this.t.get(this.room.room, 'meta', 'host');
      if (!d?.ct) return false;
      return !!(await unseal<{ off?: boolean }>(this.room.key, 'meta/host', d)).off;
    } catch {
      return false;
    }
  }

  /**
   * الجهاز الرئيسي شغّال؟ إذا هالجوال بيقدر يفتح بدونه (دخل قبل بهالحساب) ما منستنى كتير:
   * 6 ثواني، وإذا ما ردّ منفتح النسخة المحفوظة، وبمجرد ما يرد منرجع متصلين لحالنا.
   */
  async hostOnline(canOpenOffline: boolean): Promise<boolean> {
    if (canOpenOffline && (await this.hostMarkedOff())) return false;
    try {
      await this.ping(canOpenOffline ? 6_000 : 25_000);
      return true;
    } catch (e) {
      if ((e as Error).message !== OFFLINE) throw e;
      return false;
    }
  }

  ping(timeoutMs = 25_000): Promise<{ name: string }> {
    return this.request<{ name: string }>({ op: 'ping' }, timeoutMs);
  }

  async login(): Promise<{ user: User; companyName: string; state: CompanyState; seq: number }> {
    const r = await this.request<{ token: string; user: User; name: string }>({ op: 'login', ...this.creds, ...this.have() }, 90_000);
    this.token = r.token;
    this.user = r.user;
    this.companyName = r.name;
    return { user: r.user, companyName: r.name, state: this.state!, seq: this.seq };
  }

  snapshot(): { state: CompanyState; seq: number } {
    if (!this.state) throw new Error('غير متصل');
    return { state: this.state, seq: this.seq };
  }

  /** عملية باسم المستخدم؛ إذا الجهاز الرئيسي انفتح من جديد منسجّل دخول تلقائياً ومنعيد. */
  async call(method: string, args: unknown[]): Promise<{ value: unknown; seq: number }> {
    if (this.offline) return this.runLocal(method, args);
    let sent = '';
    try {
      const p = this.request<{ value: unknown; seq: number }>({ op: 'call', token: this.token, method, args });
      sent = this.lastId;
      return await p;
    } catch (e) {
      if ((e as Error).message === OFFLINE && this.state && this.user) {
        // الجهاز الرئيسي طفي بنص الشغل (أو الرد تأخّر): منكمّل على آخر نسخة ومنأجّل العملية،
        // ومنبعت معها رقم الطلب الأصلي، فإذا الجهاز الرئيسي كان نفّذها ما بيعيدها
        this.offline = true;
        this.watchQueue();
        this.onMode();
        return this.runLocal(method, args, sent || undefined);
      }
      if (!(e as { expired?: boolean }).expired) throw e;
      await this.relogin();
      return this.request<{ value: unknown; seq: number }>({ op: 'call', token: this.token, method, args });
    }
  }

  /** نسخة احتياطية كاملة من الجهاز الرئيسي (ملف .wazn بينفتح على أي جهاز). */
  async backup(): Promise<Uint8Array> {
    if (this.offline) throw new Error('النسخة الاحتياطية بتنعمل من الجهاز الرئيسي، ولازم يكون شغّال');
    const ask = () => this.request<{ backupIv: string; backupParts: number }>({ op: 'backup', token: this.token }, 180_000);
    let r: { backupIv: string; backupParts: number };
    try {
      r = await ask();
    } catch (e) {
      if (!(e as { expired?: boolean }).expired) throw e;
      await this.relogin();
      r = await ask();
    }
    const parts: string[] = [];
    const reqId = this.lastId;
    for (let i = 0; i < r.backupParts; i++) {
      const d = await this.t.get(this.room.room, 'snap', `B${reqId}_${i}`);
      if (!d?.ct) throw new Error('ما وصلت النسخة كاملة، جرّب مرة ثانية');
      parts.push(d.ct);
    }
    for (let i = 0; i < r.backupParts; i++) void this.t.del(this.room.room, 'snap', `B${reqId}_${i}`).catch(() => undefined);
    const b64 = await unseal<string>(this.room.key, `backup/${reqId}`, { iv: r.backupIv, ct: parts.join('') });
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  }

  private async relogin(): Promise<void> {
    const r = await this.request<{ token: string; user: User }>({ op: 'login', ...this.creds, ...this.have() }, 90_000);
    this.token = r.token;
    this.user = r.user;
  }

  /** يستقبل العمليات الجديدة؛ onReset لما لازم تنعاد الحالة كاملة (تصفير، أو الجهاز الرئيسي انفتح من جديد). */
  listen(onEvents: (items: EventItem[]) => void, onReset: () => void, onError: (message: string) => void): void {
    const r = this.room.room;
    this.onEvents = onEvents;
    const resync = () => {
      if (this.resyncing || this.closed) return;
      this.resyncing = (async () => {
        try {
          try {
            await this.request({ op: 'state', token: this.token, ...this.have() }, 90_000);
          } catch (e) {
            if (!(e as { expired?: boolean }).expired) throw e;
            await this.relogin(); // الدخول بيرجّع الحالة كمان
          }
          this.watchEvents(onEvents, resync);
          onReset();
          if (this.offline) {
            // رجع الجهاز الرئيسي: البيانات صارت منه، والعمليات المأجّلة عم تتنفّذ عليه
            this.offline = false;
            this.offQueue?.();
            this.offQueue = null;
            this.onMode();
            this.collectQueued();
          }
        } catch (e) {
          if (this.offline) return; // لسا مطفي أو عم يقلع
          onError((e as Error).message);
        } finally {
          this.resyncing = null;
        }
      })();
    };
    this.offMeta = this.t.watchDoc(r, 'meta', 'host', (d) => {
      if (d?.epoch && d.epoch !== this.epoch) resync();
      else if (this.offline && d?.seen && d.seen > this.syncedAt) resync();
    });
    // طلب واحد تأخّر (نت ضعيف) بيحوّلنا لوضع «الرئيسي مطفي». الرئيسي ما بيغيّر شي إذا ضل شغّال،
    // فمنفحص كل شوي: إذا ردّ منرجع متصلين بدل ما نضل عالنسخة المحفوظة لحد ما ينعاد تشغيله.
    // (بفواصل بتطول لحد 5 دقايق إذا الرئيسي فعلاً مطفي، حتى ما نكتر الطلبات عالسحابة)
    if (this.probe) clearInterval(this.probe);
    let wait = this.probeMs;
    let next = Date.now() + wait;
    let busy = false;
    this.probe = setInterval(() => {
      if (!this.offline) {
        wait = this.probeMs;
        next = Date.now() + wait;
        return;
      }
      if (this.closed || this.resyncing || busy || Date.now() < next) return;
      busy = true;
      void this.ping()
        .then(
          () => resync(),
          () => {
            wait = Math.min(wait * 2, 5 * 60_000);
          },
        )
        .finally(() => {
          busy = false;
          next = Date.now() + wait;
        });
    }, Math.min(this.probeMs, 5_000));
    this.watchEvents(onEvents, resync);
  }

  private watchEvents(onEvents: (items: EventItem[]) => void, resync: () => void): void {
    this.offEvents?.();
    const epoch = this.epoch;
    const prefix = `${String(epoch).padStart(13, '0')}_`;
    this.offEvents = this.t.watch(this.room.room, 'events', eventId(epoch, this.seq), (docs) => {
      void (async () => {
        for (const d of docs) {
          if (this.epoch !== epoch || this.resyncing) return;
          if (!d.id.startsWith(prefix)) return resync();
          if ((d.data.last ?? 0) <= this.seq) continue;
          let items: EventItem[];
          try {
            items = await unseal<EventItem[]>(this.room.key, `events/${d.id}`, d.data);
          } catch {
            continue;
          }
          const fresh = items.filter((it) => it.seq > this.seq);
          if (!fresh.length) continue;
          if (fresh[0]!.seq !== this.seq + 1) return resync(); // فجوة (دفعات قديمة انحذفت)
          for (const it of fresh) applyEvent(this.state!, it.event);
          this.seq = fresh[fresh.length - 1]!.seq;
          this.hash = fresh[fresh.length - 1]!.hash ?? '';
          onEvents(fresh);
          this.onChange();
        }
      })();
    });
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.probe) clearInterval(this.probe);
    this.offEvents?.();
    this.offMeta?.();
    this.offQueue?.();
    if (this.token) await this.request({ op: 'logout', token: this.token }, 5000).catch(() => undefined);
    this.token = '';
  }
}
