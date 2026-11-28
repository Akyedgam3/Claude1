// Google Drive بالجوال (أندرويد): نفس DriveClient تبع الكمبيوتر، بس تسجيل الدخول من خدمات غوغل
// (WaznDrivePlugin.java) بدل المتصفح، فما في رمز دائم نخزّنه: بنخزّن بس إيميل الحساب، والرمز بيتجدد لحالو.
// إعداد الرفع لكل شركة بنفس ملف الكمبيوتر (backup-location.json جوّا مجلد الشركة) وحالة الرفع بـ gdrive-state.json.
import fs from 'node:fs';
import path from 'node:path';
import { DriveAuthError, DriveClient, type DriveFetch, type DriveFile } from '../app/gdrive';
import { readBackupConfig } from '../main/backup-location';
import type { CompanyStore } from '../storage/company-store';

export interface DriveLink {
  email: string;
  name: string;
}

export interface MobileDriveDeps {
  /** رمز دخول من خدمات غوغل (interactive = بيطلّع نافذة اختيار الحساب والموافقة). */
  token(interactive: boolean, account?: string): Promise<string>;
  fetch: DriveFetch;
  /** الحساب المربوط بهالجهاز (بإعدادات التطبيق). */
  readLink(): DriveLink | null;
  writeLink(l: DriveLink | null): void;
  /** ملف النسخة (.wazn) لشركة. */
  pack(store: CompanyStore): Uint8Array;
  now?: () => number;
}

interface DriveState {
  at: number;
  seq: number;
  error?: string;
  errorAt?: number;
  file?: string;
}
const STATE = 'gdrive-state.json';
/** رمز غوغل بيعيش ساعة، منجدّده قبل بشوي. */
const TOKEN_MS = 45 * 60_000;

const safeName = (n: string) => n.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim() || 'شركة';

export class MobileDrive {
  private cached: { token: string; until: number; account: string } | null = null;
  private inFlight = new Set<string>();

  constructor(private readonly d: MobileDriveDeps) {}

  private now(): number {
    return this.d.now?.() ?? Date.now();
  }

  status(): { linked: boolean; email?: string; name?: string } {
    const l = this.d.readLink();
    return { linked: !!l, ...(l ? { email: l.email, name: l.name } : {}) };
  }

  private async access(): Promise<string> {
    const l = this.d.readLink();
    if (!l) throw new DriveAuthError('Google Drive مش مربوط');
    if (this.cached && this.cached.account === l.email && this.cached.until > this.now()) return this.cached.token;
    const token = await this.d.token(false, l.email);
    this.cached = { token, until: this.now() + TOKEN_MS, account: l.email };
    return token;
  }

  /** بيشتغل مع رمز جديد إذا غوغل رفض القديم (انسحب أو خلص قبل وقته). */
  private async withClient<T>(fn: (c: DriveClient) => Promise<T>): Promise<T> {
    try {
      return await fn(new DriveClient(this.d.fetch, () => this.access()));
    } catch (e) {
      if (!(e instanceof DriveAuthError) || !this.cached) throw e;
      this.cached = null;
      return fn(new DriveClient(this.d.fetch, () => this.access()));
    }
  }

  /** ربط الحساب: نافذة غوغل (اختيار الحساب والموافقة على ملفات وزن بس). */
  async link(): Promise<DriveLink> {
    const token = await this.d.token(true);
    const who = await new DriveClient(this.d.fetch, async () => token).account();
    if (!who.email) throw new Error('ما قدرنا نعرف حساب Google، جرّب مرة تانية');
    this.d.writeLink(who);
    this.cached = { token, until: this.now() + TOKEN_MS, account: who.email };
    return who;
  }

  async unlink(): Promise<void> {
    const token = this.cached?.token;
    this.cached = null;
    this.d.writeLink(null);
    // منسحب الإذن من غوغل كمان (إذا ما في نت مش مشكلة: الربط انمسح من الجوال)
    if (token) await this.d.fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).catch(() => undefined);
  }

  state(store: CompanyStore): DriveState | null {
    try {
      return JSON.parse(fs.readFileSync(path.join(store.dir, STATE), 'utf8') as string) as DriveState;
    } catch {
      return null;
    }
  }

  private writeState(store: CompanyStore, s: DriveState): void {
    fs.writeFileSync(path.join(store.dir, STATE), JSON.stringify(s));
  }

  async uploadNow(store: CompanyStore): Promise<DriveFile> {
    if (this.inFlight.has(store.dir)) throw new Error('في رفع شغّال هلق، استنى شوي');
    this.inFlight.add(store.dir);
    const seq = store.lastSeq;
    try {
      const name = store.ledger.state.info?.name ?? store.meta.name;
      const stamp = new Date(this.now()).toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const bytes = this.d.pack(store);
      const keep = readBackupConfig(store).driveKeep;
      const up = await this.withClient(async (c) => {
        const f = await c.upload(`Wazn-${safeName(name)}-${stamp}.wazn`, bytes, { company: store.meta.id, companyName: name });
        await c.prune(store.meta.id, keep).catch(() => 0);
        return f;
      });
      this.writeState(store, { at: this.now(), seq, file: up.name });
      return up;
    } catch (e) {
      const prev = this.state(store);
      this.writeState(store, { at: prev?.at ?? 0, seq: prev?.seq ?? -1, ...(prev?.file ? { file: prev.file } : {}), error: (e as Error).message, errorAt: this.now() });
      throw e;
    } finally {
      this.inFlight.delete(store.dir);
    }
  }

  /**
   * رفع دوري (من عدّاد النسخ التلقائي وعند ما يروح التطبيق عالخلفية): إذا مفعّل لهالشركة ومربوط،
   * وفي شغل جديد من آخر رفع، ومرقت الفترة. إذا فشل منرجع نجرّب بعد ربع ساعة.
   */
  due(store: CompanyStore): boolean {
    if (!store.isOpen || !this.d.readLink()) return false;
    const c = readBackupConfig(store);
    if (!c.drive) return false;
    const st = this.state(store);
    const now = this.now();
    if (st && st.seq === store.lastSeq) return false;
    if (st?.errorAt && now - st.errorAt < 15 * 60_000) return false;
    if (st && !st.error && now - st.at < c.driveEvery * 60_000) return false;
    return true;
  }

  list(company?: string): Promise<DriveFile[]> {
    return this.withClient((c) => c.list(company));
  }

  download(id: string): Promise<Uint8Array> {
    return this.withClient((c) => c.download(id));
  }
}
