/**
 * אחסון המנויים – SQL בממשק של Cloudflare D1 (prepare/bind/run/all/first).
 * אותו קוד רץ מול D1 בייצור, מול D1 HTTP API מ-GitHub Actions, ומול node:sqlite בפיתוח ובבדיקות.
 *
 * פרטיות (12א.8): הכתובת והשם מוצפנים (AES-GCM) – גם מי שרואה את מסד הנתונים לא רואה כתובות.
 * חיפוש לפי כתובת – דרך גיבוב HMAC בלבד. מקומות: שם + תא רשת, בלי קואורדינטה מדויקת.
 */
import { MAIL_CONFIG } from "./config.js";
import { type AnyMailKind, type MailPlace, type MailPrefs, MailPrefs as PrefsSchema, type SendRecord, type Subscriber } from "./contracts.js";
import { decrypt, emailHash, encrypt, type Keys, randomId } from "./crypto.js";

export interface SqlStmt {
  bind(...values: unknown[]): SqlStmt;
  run(): Promise<unknown>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}
export interface SqlDb { prepare(sql: string): SqlStmt }

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS mail_subscribers (
  id TEXT PRIMARY KEY,
  email_hash TEXT NOT NULL UNIQUE,
  email_enc TEXT NOT NULL,
  name_enc TEXT,
  places TEXT NOT NULL,
  prefs TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  verified_at TEXT,
  token_version INTEGER NOT NULL DEFAULT 1,
  soft_bounces INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS mail_subscribers_status ON mail_subscribers(status, created_at);
CREATE TABLE IF NOT EXISTS mail_sends (
  sub_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  at TEXT NOT NULL,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 1,
  basis TEXT,
  provider_id TEXT,
  error TEXT,
  PRIMARY KEY (sub_id, kind, key)
);
CREATE INDEX IF NOT EXISTS mail_sends_at ON mail_sends(at);
CREATE TABLE IF NOT EXISTS mail_counters (
  day TEXT NOT NULL,
  key TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, key)
);
CREATE TABLE IF NOT EXISTS mail_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export async function migrate(db: SqlDb): Promise<void> {
  for (const stmt of SCHEMA.split(";").map((s) => s.trim()).filter(Boolean)) await db.prepare(stmt).run();
}

type Row = {
  id: string; email_hash: string; email_enc: string; name_enc: string | null; places: string; prefs: string; status: string;
  created_at: string; verified_at: string | null; token_version: number; soft_bounces: number;
};
type SendRow = { sub_id: string; kind: string; key: string; at: string; status: string; attempts: number; basis: string | null; provider_id: string | null; error: string | null };

export class MailStore {
  constructor(private db: SqlDb, private keys: Keys) {}

  private async decode(r: Row): Promise<Subscriber> {
    return {
      id: r.id, email: await decrypt(this.keys, r.email_enc), name: r.name_enc ? await decrypt(this.keys, r.name_enc) : null,
      places: JSON.parse(r.places) as MailPlace[], prefs: PrefsSchema.parse(JSON.parse(r.prefs)), status: r.status as Subscriber["status"],
      createdAt: r.created_at, verifiedAt: r.verified_at, tokenVersion: r.token_version, softBounces: r.soft_bounces,
    };
  }

  async get(id: string): Promise<Subscriber | null> {
    const r = await this.db.prepare("SELECT * FROM mail_subscribers WHERE id = ?").bind(id).first<Row>();
    return r ? this.decode(r) : null;
  }

  async byEmail(email: string): Promise<Subscriber | null> {
    const r = await this.db.prepare("SELECT * FROM mail_subscribers WHERE email_hash = ?").bind(await emailHash(this.keys, email)).first<Row>();
    return r ? this.decode(r) : null;
  }

  /** יוצר בקשה ממתינה, או מעדכן בקשה ממתינה קיימת. מנוי פעיל לא משתנה מכאן (אי אפשר לשנות העדפות בלי אימות) */
  async upsertPending(p: { email: string; name: string | null; places: MailPlace[]; prefs: MailPrefs }, now: Date): Promise<{ sub: Subscriber; was: "new" | "pending" | "active" }> {
    const existing = await this.byEmail(p.email);
    if (existing?.status === "active") return { sub: existing, was: "active" };
    const nameEnc = p.name ? await encrypt(this.keys, p.name) : null;
    if (existing) {
      await this.db.prepare("UPDATE mail_subscribers SET name_enc = ?, places = ?, prefs = ?, created_at = ?, token_version = token_version + 1 WHERE id = ?")
        .bind(nameEnc, JSON.stringify(p.places), JSON.stringify(p.prefs), now.toISOString(), existing.id).run();
      return { sub: (await this.get(existing.id))!, was: "pending" };
    }
    const id = randomId(12);
    await this.db.prepare("INSERT INTO mail_subscribers (id, email_hash, email_enc, name_enc, places, prefs, status, created_at, token_version) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, 1)")
      .bind(id, await emailHash(this.keys, p.email), await encrypt(this.keys, p.email), nameEnc, JSON.stringify(p.places), JSON.stringify(p.prefs), now.toISOString()).run();
    return { sub: (await this.get(id))!, was: "new" };
  }

  async activate(id: string, now: Date): Promise<void> {
    await this.db.prepare("UPDATE mail_subscribers SET status = 'active', verified_at = COALESCE(verified_at, ?) WHERE id = ?").bind(now.toISOString(), id).run();
  }

  async update(id: string, p: { name: string | null; places: MailPlace[]; prefs: MailPrefs }): Promise<void> {
    await this.db.prepare("UPDATE mail_subscribers SET name_enc = ?, places = ?, prefs = ? WHERE id = ?")
      .bind(p.name ? await encrypt(this.keys, p.name) : null, JSON.stringify(p.places), JSON.stringify(p.prefs), id).run();
  }

  /** ביטול = מחיקה מלאה של המנוי ושל יומן השליחות שלו (12א.4) */
  async delete(id: string): Promise<void> {
    await this.db.prepare("DELETE FROM mail_sends WHERE sub_id = ?").bind(id).run();
    await this.db.prepare("DELETE FROM mail_subscribers WHERE id = ?").bind(id).run();
  }

  async softBounce(id: string): Promise<number> {
    await this.db.prepare("UPDATE mail_subscribers SET soft_bounces = soft_bounces + 1 WHERE id = ?").bind(id).run();
    return (await this.get(id))?.softBounces ?? 0;
  }

  async resetBounces(id: string): Promise<void> {
    await this.db.prepare("UPDATE mail_subscribers SET soft_bounces = 0 WHERE id = ? AND soft_bounces > 0").bind(id).run();
  }

  async listActive(): Promise<Subscriber[]> {
    const { results } = await this.db.prepare("SELECT * FROM mail_subscribers WHERE status = 'active' ORDER BY created_at").all<Row>();
    return Promise.all(results.map((r) => this.decode(r)));
  }

  async listAll(): Promise<Subscriber[]> {
    const { results } = await this.db.prepare("SELECT * FROM mail_subscribers ORDER BY created_at DESC").all<Row>();
    return Promise.all(results.map((r) => this.decode(r)));
  }

  async counts(): Promise<{ active: number; pending: number }> {
    const { results } = await this.db.prepare("SELECT status, COUNT(*) AS n FROM mail_subscribers GROUP BY status").all<{ status: string; n: number }>();
    return { active: results.find((r) => r.status === "active")?.n ?? 0, pending: results.find((r) => r.status === "pending")?.n ?? 0 };
  }

  /** ניקוי: בקשות שלא אומתו תוך 48 שעות, ויומן שליחות מעל 30 יום (12א.8) */
  async purge(now: Date): Promise<{ pending: number; sends: number }> {
    const p = new Date(now.getTime() - MAIL_CONFIG.purgePendingHours * 3600_000).toISOString();
    const s = new Date(now.getTime() - MAIL_CONFIG.sendsRetentionDays * 86400_000).toISOString();
    const a = await this.db.prepare("SELECT id FROM mail_subscribers WHERE status = 'pending' AND created_at < ?").bind(p).all<{ id: string }>();
    for (const r of a.results) await this.delete(r.id);
    const before = await this.db.prepare("SELECT COUNT(*) AS n FROM mail_sends WHERE at < ?").bind(s).first<{ n: number }>();
    await this.db.prepare("DELETE FROM mail_sends WHERE at < ?").bind(s).run();
    // מונים: שומרים 400 יום (לחישוב חודשי ולמגמות); מגבלות קצב (גיבוב לקוח) – רק היום הנוכחי
    const today = new Date(now.getTime() - 86400_000).toISOString().slice(0, 10);
    await this.db.prepare("DELETE FROM mail_counters WHERE (key LIKE 'rl:%' AND day < ?) OR day < ?").bind(today, new Date(now.getTime() - 400 * 86400_000).toISOString().slice(0, 10)).run();
    return { pending: a.results.length, sends: before?.n ?? 0 };
  }

  // ── יומן שליחות ──
  async getSend(subId: string, kind: AnyMailKind | "event", key: string): Promise<SendRecord | null> {
    const r = await this.db.prepare("SELECT * FROM mail_sends WHERE sub_id = ? AND kind = ? AND key = ?").bind(subId, kind, key).first<SendRow>();
    return r ? toSend(r) : null;
  }

  async recordSend(rec: SendRecord): Promise<void> {
    await this.db.prepare(`INSERT INTO mail_sends (sub_id, kind, key, at, status, attempts, basis, provider_id, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(sub_id, kind, key) DO UPDATE SET at = excluded.at, status = excluded.status, attempts = mail_sends.attempts + excluded.attempts, basis = COALESCE(excluded.basis, mail_sends.basis), provider_id = excluded.provider_id, error = excluded.error`)
      .bind(rec.subId, rec.kind, rec.key, rec.at, rec.status, rec.attempts, rec.basis ? JSON.stringify(rec.basis) : null, rec.providerId ?? null, rec.error ?? null).run();
  }

  async sendsSince(subId: string, since: Date): Promise<SendRecord[]> {
    const { results } = await this.db.prepare("SELECT * FROM mail_sends WHERE sub_id = ? AND at >= ? ORDER BY at").bind(subId, since.toISOString()).all<SendRow>();
    return results.map(toSend);
  }

  // ── מונים (שימוש במכסה, הגבלת קצב, כניסות מקישורי מייל) ──
  async incr(day: string, key: string, n = 1): Promise<number> {
    await this.db.prepare("INSERT INTO mail_counters (day, key, n) VALUES (?, ?, ?) ON CONFLICT(day, key) DO UPDATE SET n = n + excluded.n").bind(day, key, n).run();
    return this.count(day, key);
  }
  async count(day: string, key: string): Promise<number> {
    return (await this.db.prepare("SELECT n FROM mail_counters WHERE day = ? AND key = ?").bind(day, key).first<{ n: number }>())?.n ?? 0;
  }
  async countMonth(month: string, key: string): Promise<number> {
    return (await this.db.prepare("SELECT COALESCE(SUM(n), 0) AS n FROM mail_counters WHERE day LIKE ? AND key = ?").bind(`${month}-%`, key).first<{ n: number }>())?.n ?? 0;
  }
  async countersFor(prefix: string, since: string): Promise<{ day: string; key: string; n: number }[]> {
    const { results } = await this.db.prepare("SELECT day, key, n FROM mail_counters WHERE key LIKE ? AND day >= ? ORDER BY day").bind(`${prefix}%`, since).all<{ day: string; key: string; n: number }>();
    return results;
  }

  async getState(key: string): Promise<string | null> {
    return (await this.db.prepare("SELECT value FROM mail_state WHERE key = ?").bind(key).first<{ value: string }>())?.value ?? null;
  }
  async setState(key: string, value: string): Promise<void> {
    await this.db.prepare("INSERT INTO mail_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(key, value).run();
  }
}

function toSend(r: SendRow): SendRecord {
  return {
    subId: r.sub_id, kind: r.kind as AnyMailKind, key: r.key, at: r.at, status: r.status as SendRecord["status"], attempts: r.attempts,
    basis: r.basis ? JSON.parse(r.basis) : undefined, providerId: r.provider_id ?? undefined, error: r.error ?? undefined,
  };
}
