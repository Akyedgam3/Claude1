// وزن سحابي: الشركة على السيرفر (cloud-svc). الجوال/المتصفح بيشتغل بنفس شكل اتصال الشبكة المحلية (LanRemote):
// snapshot / call / listen. التحديث اللحظي بسؤال دوري عن العمليات الجديدة (الفرق بس).
import { BRAND } from '../brand';
import { applyEvent } from '../core/ledger';
import type { CompanyState, User } from '../core/types';
import type { EventItem } from '../app/lan-proto';

export const DEFAULT_CLOUD_SERVICE = BRAND.cloudService;
const POLL_MS = 2500;

export const cloudServiceUrl = (): string => {
  try {
    return (typeof localStorage !== 'undefined' && localStorage.getItem('wazn.cloudService')) || DEFAULT_CLOUD_SERVICE;
  } catch {
    return DEFAULT_CLOUD_SERVICE;
  }
};

async function post<T>(base: string, company: string, op: string, body: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${base}/api/c/${encodeURIComponent(company)}/${op}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('ما قدرنا نوصل للسيرفر، تأكد من الإنترنت');
  }
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error || 'فشل الطلب');
  return j;
}

export class ServerRemote {
  readonly address = 'سحابي';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  private constructor(
    private readonly base: string,
    readonly company: string,
    private token: string,
    readonly user: User,
    private state: CompanyState,
    private seq: number,
  ) {}

  get companyName(): string {
    return this.state.info?.name ?? this.company;
  }

  static async login(company: string, username: string, password: string, base = cloudServiceUrl()): Promise<ServerRemote> {
    const l = await post<{ token: string; user: User }>(base, company, 'login', { username, password });
    const s = await post<{ state: CompanyState; seq: number }>(base, company, 'snapshot', { token: l.token });
    return new ServerRemote(base, company, l.token, l.user, s.state, s.seq);
  }

  async snapshot() {
    return { state: this.state, seq: this.seq };
  }

  call(method: string, args: unknown[]): Promise<{ value: unknown; seq: number }> {
    return post(this.base, this.company, 'call', { token: this.token, method, args });
  }

  /** بيرجّع نسخة كاملة (لما نتأخر أو يصير خلل). */
  private async resync(onReset: () => void): Promise<void> {
    const s = await post<{ state: CompanyState; seq: number }>(this.base, this.company, 'snapshot', { token: this.token });
    this.state = s.state;
    this.seq = s.seq;
    onReset();
  }

  listen(onEvents: (items: EventItem[]) => void, onReset: () => void, onError: (message: string) => void): void {
    const tick = async () => {
      if (this.stopped) return;
      try {
        const r = await post<{ items: EventItem[]; seq: number }>(this.base, this.company, 'events', { token: this.token, seq: this.seq });
        const fresh = r.items.filter((i) => i.seq > this.seq);
        if (fresh.length) {
          for (const it of fresh) applyEvent(this.state, it.event);
          this.seq = fresh[fresh.length - 1]!.seq;
          onEvents(fresh);
        }
      } catch (e) {
        const m = (e as Error).message;
        if (/الجلسة|موقوف/.test(m)) {
          onError(m);
          return;
        }
        try {
          await this.resync(onReset);
        } catch {
          // ما في نت: منجرّب بالدورة الجاية
        }
      }
      if (!this.stopped) this.timer = setTimeout(() => void tick(), POLL_MS);
    };
    this.timer = setTimeout(() => void tick(), POLL_MS);
  }

  async close(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await post(this.base, this.company, 'logout', { token: this.token }).catch(() => undefined);
  }
}
