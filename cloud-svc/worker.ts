// وزن سحابي (نموذج): Worker + Durable Object لكل شركة (SQLite داخلي). النشر: cd cloud-svc && npx wrangler deploy
import { CloudHost, type Db } from './host';

interface Env { COMPANY: DurableObjectNamespace; CREATE_KEY?: string }

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } });

class SqlDb implements Db {
  constructor(private sql: SqlStorage) {
    sql.exec('CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY, json TEXT NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS creds (id TEXT PRIMARY KEY, salt TEXT NOT NULL, hash TEXT NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS flags (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL)');
  }
  events(after = 0) { return this.sql.exec('SELECT seq, json FROM events WHERE seq > ? ORDER BY seq', after).toArray() as { seq: number; json: string }[]; }
  saveEvent(seq: number, j: string) { this.sql.exec('INSERT INTO events (seq, json) VALUES (?, ?)', seq, j); }
  getCred(id: string) { return (this.sql.exec('SELECT salt, hash FROM creds WHERE id = ?', id).toArray()[0] as { salt: string; hash: string } | undefined) ?? null; }
  setCred(id: string, salt: string, hash: string) { this.sql.exec('INSERT OR REPLACE INTO creds (id, salt, hash) VALUES (?, ?, ?)', id, salt, hash); }
  getSession(t: string) { return (this.sql.exec('SELECT user_id FROM sessions WHERE token = ?', t).toArray()[0] as { user_id: string } | undefined)?.user_id ?? null; }
  setSession(t: string, id: string) { this.sql.exec('INSERT OR REPLACE INTO sessions (token, user_id) VALUES (?, ?)', t, id); }
  delSession(t: string) { this.sql.exec('DELETE FROM sessions WHERE token = ?', t); }
  getFlag(k: string) { return (this.sql.exec('SELECT v FROM flags WHERE k = ?', k).toArray()[0] as { v: string } | undefined)?.v ?? null; }
  setFlag(k: string, v: string) { this.sql.exec('INSERT OR REPLACE INTO flags (k, v) VALUES (?, ?)', k, v); }
  creds() { return this.sql.exec('SELECT id, salt, hash FROM creds').toArray() as { id: string; salt: string; hash: string }[]; }
}

export class CompanyDO implements DurableObject {
  private host: CloudHost;
  constructor(private ctx: DurableObjectState, private env: Env) {
    this.host = new CloudHost(new SqlDb(ctx.storage.sql));
  }

  private admin(req: Request): boolean {
    return !!this.env.CREATE_KEY && req.headers.get('X-Create-Key') === this.env.CREATE_KEY;
  }

  async fetch(req: Request): Promise<Response> {
    const op = new URL(req.url).pathname.split('/').pop() ?? '';
    const body = (req.method === 'POST' ? await req.json().catch(() => ({})) : {}) as Record<string, unknown>;
    try {
      // كل طلب بيمشي لحالو (الـDO بيسلسل الطلبات: ما في تضارب بأرقام الفواتير)
      switch (op) {
        case 'create': {
          if (!this.env.CREATE_KEY || req.headers.get('X-Create-Key') !== this.env.CREATE_KEY) return json({ error: 'غير مسموح' }, 403);
          const o = body as { name: string; activity: never; baseCurrency: string; owner: { username: string; displayName: string; password: string } };
          const u = this.host.create(o);
          return json({ ok: true, user: u });
        }
        case 'status': {
          if (!this.admin(req)) return json({ error: 'غير مسموح' }, 403);
          return json({ created: this.host.created, seq: this.host.seq, suspended: this.host.suspended, name: this.host.ledger.state.info?.name ?? null });
        }
        case 'suspend': {
          if (!this.admin(req)) return json({ error: 'غير مسموح' }, 403);
          this.host.setSuspended(body['on'] !== false);
          return json({ ok: true, suspended: this.host.suspended });
        }
        case 'audit': {
          if (!this.admin(req)) return json({ error: 'غير مسموح' }, 403);
          return json(this.host.auditLog());
        }
        case 'export': {
          if (!this.admin(req)) return json({ error: 'غير مسموح' }, 403);
          return json(this.host.exportBackup());
        }
        case 'import': {
          if (!this.admin(req)) return json({ error: 'غير مسموح' }, 403);
          this.host.importBackup(body as never);
          return json({ ok: true, seq: this.host.seq });
        }
        case 'login': return json(this.host.login(String(body['username'] ?? ''), String(body['password'] ?? '')));
        case 'logout': this.host.logout(String(body['token'])); return json({ ok: true });
        case 'snapshot': return json(this.host.snapshot(String(body['token'])));
        case 'events': return json(this.host.eventsAfter(String(body['token']), Number(body['seq'] ?? 0)));
        case 'call': return json(this.host.call(String(body['token']), String(body['method']), (body['args'] as unknown[]) ?? []));
        default: return json({ error: 'طلب غير معروف' }, 404);
      }
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, X-Create-Key', 'Access-Control-Allow-Methods': 'POST, OPTIONS' } });
    const m = new URL(req.url).pathname.match(/^\/api\/c\/([A-Za-z0-9_-]{3,64})\/(create|login|logout|snapshot|events|call|audit|status|suspend|export|import)$/);
    if (!m || req.method !== 'POST') return json({ error: 'غير موجود' }, 404);
    return env.COMPANY.get(env.COMPANY.idFromName(m[1]!)).fetch(req);
  },
};
