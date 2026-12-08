/**
 * שירות המיילים על Cloudflare Worker (מסלול חינמי): רק נתיבי HTTP – הרשמה, אישור, העדפות, ביטול, webhook.
 * השליחה המתוזמנת רצה ב-GitHub Actions (.github/workflows/mail.yml) מול אותו מסד D1 – מקום אחד ששולח.
 * פריסה: docs/mail.md → "הפעלה". לא נפרס בלי אישור.
 *
 * Bindings (wrangler.mail.toml): MAIL_DB (D1). סודות (wrangler secret put): MAIL_SECRET, RESEND_API_KEY, RESEND_WEBHOOK_SECRET.
 * משתנים: MAIL_PROVIDER, MAIL_FROM, MAIL_REPLY_TO, MAIL_SITE_URL, MAIL_API_URL, MAIL_DATA, MAIL_ADMIN_EMAIL.
 */
import { Hono } from "hono";
import { BrevoProvider, deriveKeys, MailStore, type MailProvider, migrate, OutboxProvider, remoteData, ResendProvider, type SqlDb } from "@mabachutz/mail";
import { mailRoutes } from "./routes.js";

type Env = {
  MAIL_DB: SqlDb;
  MAIL_SECRET: string;
  MAIL_PROVIDER?: string;
  RESEND_API_KEY?: string;
  BREVO_API_KEY?: string;
  RESEND_WEBHOOK_SECRET?: string;
  MAIL_FROM?: string;
  MAIL_REPLY_TO?: string;
  MAIL_SITE_URL: string;
  MAIL_API_URL?: string;
  MAIL_DATA: string;
  MAIL_ADMIN_EMAIL?: string;
};

function provider(e: Env): MailProvider {
  const k = (e.MAIL_PROVIDER ?? "outbox").toLowerCase();
  if (k === "resend" && e.RESEND_API_KEY) return new ResendProvider(e.RESEND_API_KEY);
  if (k === "brevo" && e.BREVO_API_KEY) return new BrevoProvider(e.BREVO_API_KEY);
  return new OutboxProvider(); // בלי ספק מוגדר – לא נשלח כלום
}

let ready: Promise<Hono> | null = null;
async function build(e: Env): Promise<Hono> {
  if (!e.MAIL_SECRET) throw new Error("MAIL_SECRET missing");
  await migrate(e.MAIL_DB);
  const keys = await deriveKeys(e.MAIL_SECRET);
  const site = e.MAIL_SITE_URL.replace(/\/$/, "");
  const origin = new URL(site).origin;
  const app = new Hono();
  // CORS רק לאתר שלנו (הדף והחלון קוראים מהדפדפן)
  app.use("*", async (c, next) => {
    const o = c.req.header("origin");
    if (c.req.method === "OPTIONS") {
      return o === origin ? c.body(null, 204, { "access-control-allow-origin": origin, "access-control-allow-methods": "GET,POST", "access-control-allow-headers": "content-type", "access-control-max-age": "86400", vary: "origin" }) : c.body(null, 403);
    }
    await next();
    if (o === origin) { c.res.headers.set("access-control-allow-origin", origin); c.res.headers.append("vary", "origin"); }
    c.res.headers.set("cache-control", "no-store");
    c.res.headers.set("referrer-policy", "no-referrer");
  });
  app.route("/api/mail", mailRoutes({
    env: {
      store: new MailStore(e.MAIL_DB, keys), provider: provider(e), keys, data: remoteData(e.MAIL_DATA),
      siteUrl: site, apiUrl: e.MAIL_API_URL ?? `${site}/api`, from: e.MAIL_FROM ?? "shalom@example.invalid", replyTo: e.MAIL_REPLY_TO || undefined,
    },
    adminEmail: e.MAIL_ADMIN_EMAIL,
    webhookSecret: e.RESEND_WEBHOOK_SECRET,
  }));
  return app;
}

export default {
  async fetch(req: Request, env: Env, ctx: unknown): Promise<Response> {
    ready ??= build(env).catch((err) => { ready = null; throw err; });
    const app = await ready;
    return app.fetch(req, env, ctx as never);
  },
};
