/**
 * נתיבי שירות המיילים (12א) – שכבה דקה מעל MailService. רצים זהה ב-Node וב-Worker.
 * אסימונים נשלחים בגוף בקשת POST (לא ב-URL) – כדי שלא יישמרו ביומני גישה.
 * GET על קישור ביטול לא מבטל (סורקי קישורים בתיבות דואר לוחצים לבד) – רק מפנה לדף עם כפתור.
 * הביטול בלחיצה מתוכנת הדואר (RFC 8058) הוא POST – ומבטל מיד.
 */
import { type Context, Hono } from "hono";
import { AllowlistProvider, Budget, closedAt, type MailEnv, MailService, pageLink, sendWithRetry, verifySvix, MAIL_TEXTS } from "@mabachutz/mail";

export type MailRouteOptions = {
  env: MailEnv;
  /** דף הניהול לבעלת האתר: כתובת מורשית (Cloudflare Access מוסיף כותרת) או אסימון לפיתוח */
  adminEmail?: string | undefined;
  adminToken?: string | undefined;
  webhookSecret?: string | undefined;
  /** מעבדה (פיתוח בלבד): שליחת בדיקה לרשימה מאושרת */
  lab?: { testTo: string[] } | undefined;
};

const status = { invalid: 400, rate: 429, closed: 503, busy: 503, full: 503, token: 401, server: 500 } as const;

export function mailRoutes(o: MailRouteOptions): Hono {
  const app = new Hono();
  const svc = new MailService(o.env);
  // זיהוי לקוח להגבלת קצב: ב-Cloudflare – cf-connecting-ip (לא ניתן לזיוף). מאחורי מתווך אחר – הערך האחרון ב-x-forwarded-for
  // (המתווך מוסיף אותו; הראשון בא מהלקוח וניתן לזיוף)
  const client = (c: Context) => c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "anon";
  const body = async (c: Context) => (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const reply = (c: Context, r: { ok: boolean; error?: keyof typeof status }) => c.json(r, r.ok ? 200 : status[r.error ?? "server"]);
  const token = (b: Record<string, unknown> | null) => (typeof b?.token === "string" ? b.token : "");

  // accepting=false: המכסה החינמית מלאה – האתר מסתיר את ההזמנה (מנויים קיימים ממשיכים כרגיל)
  app.get("/health", async (c) => c.json({ ok: true, provider: o.env.provider.id, closed: !!closedAt(new Date()), accepting: await svc.accepting() }));
  app.post("/subscribe", async (c) => reply(c, await svc.subscribe(await body(c), client(c))));
  app.post("/confirm", async (c) => reply(c, await svc.confirm(token(await body(c)))));
  app.post("/prefs/get", async (c) => reply(c, await svc.getPrefs(token(await body(c)))));
  app.post("/prefs", async (c) => reply(c, await svc.updatePrefs(await body(c))));
  app.post("/manage-link", async (c) => {
    const b = await body(c);
    return reply(c, await svc.requestManage(typeof b?.email === "string" ? b.email.slice(0, 254) : "", client(c)));
  });
  app.post("/hit", async (c) => { const b = await body(c); await svc.hit(String(b?.m ?? "")); return c.body(null, 204); });

  // ביטול: מהדף (JSON) או בלחיצה מתוכנת הדואר (form, ?t=)
  app.post("/unsubscribe", async (c) => {
    const t = c.req.query("t") ?? token(await body(c));
    const r = await svc.unsubscribe(t);
    return r.ok ? c.json(r) : c.json(r, 401);
  });
  app.get("/unsubscribe", (c) => c.redirect(pageLink(o.env.siteUrl, "unsub", c.req.query("t") ?? ""), 302));

  // אירועי הספק (Resend/Svix): דחיות ותלונות
  app.post("/webhook/resend", async (c) => {
    if (!o.webhookSecret) return c.body(null, 404);
    const raw = await c.req.text();
    const ok = await verifySvix(o.webhookSecret, { id: c.req.header("svix-id") ?? "", timestamp: c.req.header("svix-timestamp") ?? "", signature: c.req.header("svix-signature") ?? "" }, raw);
    if (!ok) return c.body(null, 401);
    const evt = JSON.parse(raw) as { type?: string; data?: { to?: string[]; bounce?: { type?: string } } };
    const to = evt.data?.to?.[0];
    if (to) {
      if (evt.type === "email.complained") await svc.providerEvent(to, "complaint");
      else if (evt.type === "email.bounced") await svc.providerEvent(to, evt.data?.bounce?.type === "Transient" ? "soft-bounce" : "hard-bounce");
    }
    return c.body(null, 204);
  });

  // ── בעלת האתר ──
  const admin = (c: Context) => {
    const who = c.req.header("cf-access-authenticated-user-email");
    if (o.adminEmail && who && who.toLowerCase() === o.adminEmail.toLowerCase()) return true;
    const auth = c.req.header("authorization") ?? "";
    return !!o.adminToken && o.adminToken.length >= 16 && auth === `Bearer ${o.adminToken}`;
  };
  app.get("/admin", async (c) => (admin(c) ? c.json(await svc.adminList(c.req.query("q") ?? "")) : c.body(null, 404)));
  app.delete("/admin/:id", async (c) => {
    if (!admin(c)) return c.body(null, 404);
    await svc.adminDelete(c.req.param("id"));
    return c.json({ ok: true });
  });

  // ── מעבדה (פיתוח בלבד) ──
  if (o.lab) {
    const lab = o.lab;
    app.get("/lab/status", async (c) => c.json({
      provider: o.env.provider.id,
      testTo: lab.testTo.map((e) => e.replace(/^(.{2}).*(@.*)$/, "$1•••$2")),
      budget: await new Budget(o.env.store, o.env.provider.id).state(new Date()),
      subscribers: await o.env.store.counts(),
    }));
    app.post("/lab/send", async (c) => {
      const b = await body(c);
      const to = String(b?.to ?? "");
      if (!lab.testTo.length) return c.json({ ok: false, error: "MAIL_TEST_TO לא הוגדר – אין לאן לשלוח בדיקה" }, 400);
      const p = new AllowlistProvider(o.env.provider, lab.testTo);
      const budget = new Budget(o.env.store, o.env.provider.id);
      if (!(await budget.canSend(0, new Date())).ok) return c.json({ ok: false, error: "המכסה היומית נוצלה" }, 429);
      const r = await sendWithRetry(p, {
        to, from: o.env.from, fromName: MAIL_TEXTS.senderName, subject: `[בדיקה] ${String(b?.subject ?? "")}`.slice(0, 160),
        html: String(b?.html ?? ""), text: String(b?.text ?? ""), headers: {}, tag: "lab",
      }, 1, 0);
      if (r.ok) await budget.consume(new Date());
      return c.json(r, r.ok ? 200 : 400);
    });
  }
  return app;
}
