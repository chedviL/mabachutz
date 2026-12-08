/**
 * הרכבת סביבת המיילים מ-process.env – לשרת המקומי, למתזמן ב-GitHub Actions ולכלים.
 * ברירת המחדל בטוחה: ספק "תיבת יציאה" (לא נשלח כלום) ו-SQLite מקומי. שליחה אמיתית רק כשהוגדרו ספק ומפתח.
 *
 * משתנים:
 *   MAIL_SECRET            סוד לחתימה ולהצפנה (חובה, 32+ תווים אקראיים)
 *   MAIL_PROVIDER          outbox (ברירת מחדל) | resend | brevo
 *   RESEND_API_KEY / BREVO_API_KEY
 *   MAIL_FROM              כתובת השולח בדומיין המאומת (למשל shalom@<domain>)
 *   MAIL_REPLY_TO          (רשות)
 *   MAIL_SITE_URL          כתובת האתר לקישורים (ברירת מחדל https://mabachutz.web.app)
 *   MAIL_API_URL           כתובת השרת לביטול בלחיצה (ברירת מחדל <site>/api)
 *   MAIL_DB                sqlite:<path> (ברירת מחדל data/mail/dev.sqlite) | d1 (ואז CF_ACCOUNT_ID, CF_D1_DATABASE_ID, CF_API_TOKEN)
 *   MAIL_DATA              תיקיית הנתונים (data/out/v1) או כתובת https לנתונים ב-R2
 *   MAIL_TEST_TO           רשימת כתובות מאושרות לשליחות בדיקה מהמעבדה (מופרדות בפסיק)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Cell, Place } from "@mabachutz/core";
import { deriveKeys } from "../crypto.js";
import { remoteData } from "../data-remote.js";
import type { DataAccess, MailEnv } from "../dispatch.js";
import { BrevoProvider, type MailProvider, OutboxProvider, ResendProvider } from "../provider.js";
import { MailStore, migrate, type SqlDb } from "../store.js";
import { d1Http } from "./d1-http.js";
import { sqliteDb } from "./sqlite.js";

export function dataAccess(src: string): DataAccess {
  if (/^https?:\/\//.test(src)) return remoteData(src);
  const get = async <T>(p: string): Promise<T | null> => {
    try { return JSON.parse(await readFile(join(src, p), "utf8")) as T; } catch { return null; }
  };
  const safe = (id: string) => /^c_\d+_\d+$/.test(id);
  return {
    meta: async () => (await get("meta.json")) ?? { run: new Date(0).toISOString(), alerts: [], closed: [] },
    places: async () => (await get<Place[]>("places.json")) ?? [],
    cell: (id) => (safe(id) ? get<Cell>(`cells/${id}.json`) : Promise.resolve(null)),
    prevCell: (id) => (safe(id) ? get<Cell>(`prev-cells/${id}.json`) : Promise.resolve(null)),
  };
}

export function providerFromEnv(root: string, e = process.env): MailProvider {
  const kind = (e.MAIL_PROVIDER ?? "outbox").toLowerCase();
  if (kind === "resend") { if (!e.RESEND_API_KEY) throw new Error("MAIL_PROVIDER=resend בלי RESEND_API_KEY"); return new ResendProvider(e.RESEND_API_KEY); }
  if (kind === "brevo") { if (!e.BREVO_API_KEY) throw new Error("MAIL_PROVIDER=brevo בלי BREVO_API_KEY"); return new BrevoProvider(e.BREVO_API_KEY); }
  const dir = join(root, "data/mail/outbox");
  return new OutboxProvider((name, m) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${name}.html`), m.html);
    writeFileSync(join(dir, `${name}.json`), JSON.stringify({ to: m.to, from: `${m.fromName} <${m.from}>`, subject: m.subject, headers: m.headers, text: m.text }, null, 2));
  });
}

export function dbFromEnv(root: string, e = process.env): SqlDb {
  const spec = e.MAIL_DB ?? `sqlite:${join(root, "data/mail/dev.sqlite")}`;
  if (spec === "d1") {
    const { CF_ACCOUNT_ID: a, CF_D1_DATABASE_ID: d, CF_API_TOKEN: t } = e;
    if (!a || !d || !t) throw new Error("MAIL_DB=d1 דורש CF_ACCOUNT_ID, CF_D1_DATABASE_ID, CF_API_TOKEN");
    return d1Http(a, d, t);
  }
  const path = spec.replace(/^sqlite:/, "");
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  return sqliteDb(path);
}

/** סוד לפיתוח בלבד – נוצר פעם אחת ונשמר ב-data/mail (לא ב-git). בייצור חובה MAIL_SECRET */
async function devSecret(root: string): Promise<string> {
  const p = join(root, "data/mail/.dev-secret");
  try { return (await readFile(p, "utf8")).trim(); } catch {}
  const s = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, s);
  return s;
}

export async function mailEnvFromProcess(root: string, e = process.env, opts: { requireSecret?: boolean } = {}): Promise<MailEnv & { db: SqlDb }> {
  const secret = e.MAIL_SECRET || (opts.requireSecret ? "" : await devSecret(root));
  const keys = await deriveKeys(secret);
  const db = dbFromEnv(root, e);
  await migrate(db);
  const site = e.MAIL_SITE_URL ?? "https://mabachutz.web.app";
  return {
    db,
    store: new MailStore(db, keys),
    provider: providerFromEnv(root, e),
    keys,
    data: dataAccess(e.MAIL_DATA ?? join(root, "data/out/v1")),
    siteUrl: site,
    apiUrl: e.MAIL_API_URL ?? `${site.replace(/\/$/, "")}/api`,
    from: e.MAIL_FROM ?? "shalom@example.invalid",
    replyTo: e.MAIL_REPLY_TO || undefined,
    log: (m) => console.log(`[mail] ${m}`),
  };
}
