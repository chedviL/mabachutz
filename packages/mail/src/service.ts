/**
 * שירות המנויים – הצטרפות (double opt-in), אימות, העדפות, ביטול, בקשת קישור ניהול, דחיות ותלונות.
 * בלי חשבון ובלי סיסמה: כל פעולה מאומתת באסימון חתום שנשלח לתיבת המייל.
 *
 * הגנות מניצול: מלכודת בוטים, זמן מילוי מינימלי, הגבלת קצב לכתובת וללקוח, תקרה יומית לאימותים,
 * ותשובה אחידה תמיד ("שלחנו אם הכתובת תקינה") – כך אי אפשר לברר מי רשום.
 */
import { ilParts } from "@mabachutz/core";
import { Budget } from "./budget.js";
import { fits } from "./capacity.js";
import { closedAt } from "./calendar.js";
import { MAIL_CONFIG } from "./config.js";
import { buildManage, buildVerify, buildWelcome } from "./content/build.js";
import { type MailPlace, type MailPrefs, PrefsUpdate, SubscribeRequest, type Subscriber } from "./contracts.js";
import { clientHash, emailHash, signToken, verifyToken } from "./crypto.js";
import { footerFor, type MailEnv } from "./dispatch.js";
import { pageLink } from "./links.js";
import { sendWithRetry } from "./provider.js";
import { render } from "./render/index.js";
import { MAIL_TEXTS } from "./texts.js";

export type Result<T = unknown> = ({ ok: true } & T) | { ok: false; error: "invalid" | "rate" | "closed" | "busy" | "full" | "token" | "server" };

const R = MAIL_CONFIG.rate;
const capCache = new Map<string, number>();
/** כמה מנויים אפשר לשרת במכסה החינמית של הספק (capacity.ts) – מעבר לזה לא מקבלים הצטרפות חדשה */
export function subscriberCap(providerId: string): number {
  if (!capCache.has(providerId)) capCache.set(providerId, fits(providerId).maxSubscribers);
  return capCache.get(providerId)!;
}

export class MailService {
  constructor(private env: MailEnv) {}
  private now() { return (this.env.clock ?? (() => new Date()))(); }

  /** האם מקבלים מנויים חדשים: יש מקום במכסה (כולל בקשות שממתינות לאישור) */
  async accepting(): Promise<boolean> {
    const c = await this.env.store.counts();
    return c.active + c.pending < subscriberCap(this.env.provider.id);
  }

  private async sendSystem(kind: "verify" | "welcome" | "manage", sub: Subscriber, url: string, priority = 0): Promise<boolean> {
    const now = this.now();
    const budget = new Budget(this.env.store, this.env.provider.id);
    if (!(await budget.canSend(priority, now)).ok) return false;
    const f = await footerFor(this.env, sub);
    const input = { now, siteUrl: this.env.siteUrl, name: sub.name, places: sub.places, prefs: sub.prefs, url, footer: kind === "welcome" ? f.footer : null };
    const model = kind === "verify" ? buildVerify(input) : kind === "welcome" ? buildWelcome(input) : buildManage(input);
    const r = render(model);
    const res = await sendWithRetry(this.env.provider, {
      to: sub.email, from: this.env.from, fromName: MAIL_TEXTS.senderName, replyTo: this.env.replyTo, subject: r.subject, html: r.html, text: r.text,
      headers: kind === "welcome" ? f.headers : {}, tag: kind,
    }, 2, 500, this.env.sleep);
    if (res.ok) await budget.consume(now);
    return res.ok;
  }

  /** הצטרפות. clientKey = IP/מכשיר (לא נשמר – רק גיבוב יומי להגבלת קצב) */
  async subscribe(raw: unknown, clientKey: string): Promise<Result> {
    const now = this.now();
    if (closedAt(now)) return { ok: false, error: "closed" };
    const parsed = SubscribeRequest.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "invalid" };
    const req = parsed.data;
    const ok = { ok: true } as const;
    // בוט: מלכודת מלאה או טופס שנשלח מהר מדי – עונים "הצלחה" ולא עושים כלום
    if (req.website || (req.fillMs !== undefined && req.fillMs < R.minFillMs)) return ok;
    if (!Object.values(req.prefs.types).some(Boolean)) return { ok: false, error: "invalid" };

    const s = this.env.store, keys = this.env.keys;
    const day = ilParts(now).date, hourSlot = `${day}T${ilParts(now).hour}`;
    const ch = await clientHash(keys, clientKey, day);
    if (await s.count(hourSlot, `rl:c:${ch}`) >= R.perClient.perHour || await s.count(day, `rl:cd:${ch}`) >= R.perClient.perDay) return { ok: false, error: "rate" };
    await s.incr(hourSlot, `rl:c:${ch}`); await s.incr(day, `rl:cd:${ch}`);
    const eh = (await emailHash(keys, req.email)).slice(0, 16);
    const slot = `${day}T${Math.floor((now.getUTCHours() * 60 + now.getUTCMinutes()) / R.perEmail.windowMin)}`;
    if (await s.count(slot, `rl:e:${eh}`) >= R.perEmail.perWindow || await s.count(day, `rl:ed:${eh}`) >= R.perEmail.perDay) return ok; // בשקט – בלי לחשוף
    if (await s.count(day, "rl:verify") >= R.verifyPerDay) return { ok: false, error: "busy" };
    await s.incr(slot, `rl:e:${eh}`); await s.incr(day, `rl:ed:${eh}`); await s.incr(day, "rl:verify");
    // מכסה מלאה: כתובת חדשה – "ההרשמה סגורה כרגע" (מנוי קיים עדיין מקבל קישור לניהול)
    if (!(await s.byEmail(req.email)) && !(await this.accepting())) return { ok: false, error: "full" };

    const { sub, was } = await s.upsertPending({ email: req.email, name: req.name || null, places: dedupePlaces(req.places), prefs: req.prefs }, now);
    if (was === "active") {
      // כבר רשום: לא משנים כלום בלי אימות – שולחים קישור לניהול
      const t = await signToken(keys, { s: sub.id, p: "manage", v: sub.tokenVersion });
      await this.sendSystem("manage", sub, pageLink(this.env.siteUrl, "manage", t));
      return ok;
    }
    const t = await signToken(keys, { s: sub.id, p: "confirm", v: sub.tokenVersion, e: now.getTime() + MAIL_CONFIG.verifyTtlHours * 3600_000 });
    const sent = await this.sendSystem("verify", sub, pageLink(this.env.siteUrl, "confirm", t));
    return sent ? ok : { ok: false, error: "busy" };
  }

  /** אישור הכתובת. מחזיר אסימון ניהול כדי שהדף יציג מיד את ההעדפות */
  async confirm(token: string): Promise<Result<{ manage: string; sub: PublicSub }>> {
    const now = this.now();
    if (closedAt(now)) return { ok: false, error: "closed" };
    const p = await verifyToken(this.env.keys, token, "confirm", now.getTime());
    if (!p) return { ok: false, error: "token" };
    const sub = await this.env.store.get(p.s);
    if (!sub || sub.tokenVersion !== p.v) return { ok: false, error: "token" };
    const first = sub.status === "pending";
    await this.env.store.activate(sub.id, now);
    const manage = await signToken(this.env.keys, { s: sub.id, p: "manage", v: sub.tokenVersion });
    if (first) await this.sendSystem("welcome", { ...sub, status: "active" }, pageLink(this.env.siteUrl, "manage", manage), 5);
    return { ok: true, manage, sub: publicSub(sub) };
  }

  private async subFor(token: string, purposes: ("manage" | "unsub")[]): Promise<Subscriber | null> {
    const p = await verifyToken(this.env.keys, token, purposes, this.now().getTime());
    if (!p) return null;
    const sub = await this.env.store.get(p.s);
    return sub && sub.tokenVersion === p.v && sub.status === "active" ? sub : null;
  }

  async getPrefs(token: string): Promise<Result<{ sub: PublicSub }>> {
    if (closedAt(this.now())) return { ok: false, error: "closed" };
    const sub = await this.subFor(token, ["manage", "unsub"]);
    return sub ? { ok: true, sub: publicSub(sub) } : { ok: false, error: "token" };
  }

  async updatePrefs(raw: unknown): Promise<Result<{ sub: PublicSub }>> {
    if (closedAt(this.now())) return { ok: false, error: "closed" };
    const parsed = PrefsUpdate.safeParse(raw);
    if (!parsed.success || !Object.values(parsed.data.prefs.types).some(Boolean)) return { ok: false, error: "invalid" };
    const sub = await this.subFor(parsed.data.token, ["manage"]);
    if (!sub) return { ok: false, error: "token" };
    await this.env.store.update(sub.id, { name: parsed.data.name || null, places: dedupePlaces(parsed.data.places), prefs: parsed.data.prefs });
    return { ok: true, sub: publicSub((await this.env.store.get(sub.id))!) };
  }

  /** ביטול = מחיקה מלאה מיד. אידמפוטנטי: אסימון של מנוי שכבר נמחק – גם "הצלחה" */
  async unsubscribe(token: string): Promise<Result> {
    const p = await verifyToken(this.env.keys, token, ["unsub", "manage"], this.now().getTime());
    if (!p) return { ok: false, error: "token" };
    const sub = await this.env.store.get(p.s);
    if (sub && sub.tokenVersion === p.v) await this.env.store.delete(sub.id);
    return { ok: true };
  }

  /** "שלחו לי קישור לניהול" – למי שאיבד את המייל. תשובה אחידה תמיד */
  async requestManage(email: string, clientKey: string): Promise<Result> {
    const now = this.now();
    if (closedAt(now)) return { ok: false, error: "closed" };
    const day = ilParts(now).date;
    const ch = await clientHash(this.env.keys, clientKey, day);
    if (await this.env.store.count(day, `rl:m:${ch}`) >= 3) return { ok: false, error: "rate" };
    await this.env.store.incr(day, `rl:m:${ch}`);
    const sub = await this.env.store.byEmail(email.trim().toLowerCase());
    if (sub?.status === "active") {
      const eh = (await emailHash(this.env.keys, email)).slice(0, 16);
      if (await this.env.store.count(day, `rl:md:${eh}`) < 2) {
        await this.env.store.incr(day, `rl:md:${eh}`);
        const t = await signToken(this.env.keys, { s: sub.id, p: "manage", v: sub.tokenVersion });
        await this.sendSystem("manage", sub, pageLink(this.env.siteUrl, "manage", t));
      }
    }
    return { ok: true };
  }

  /** אירוע מהספק: דחייה קשה / תלונת ספאם ← מחיקה; דחייה רכה ← מונה, ומחיקה אחרי 3 */
  async providerEvent(email: string, type: "hard-bounce" | "soft-bounce" | "complaint"): Promise<void> {
    const sub = await this.env.store.byEmail(email);
    if (!sub) return;
    if (type === "soft-bounce") {
      if ((await this.env.store.softBounce(sub.id)) >= MAIL_CONFIG.softBounceLimit) await this.env.store.delete(sub.id);
    } else await this.env.store.delete(sub.id);
  }

  /** מונה מצטבר של כניסות מקישורי מייל – לפי סוג המייל בלבד, בלי מזהה (12א.8) */
  async hit(kind: string): Promise<void> {
    if (!/^[a-z-]{3,12}$/.test(kind)) return;
    await this.env.store.incr(ilParts(this.now()).date, `hit:${kind}`);
  }

  // ── בעלת האתר ──
  async adminList(q = ""): Promise<{ counts: { active: number; pending: number }; subs: AdminSub[]; usage: { day: string; key: string; n: number }[] }> {
    const all = await this.env.store.listAll();
    const qq = q.trim().toLowerCase();
    const since = new Date(this.now().getTime() - 31 * 86400_000).toISOString().slice(0, 10);
    return {
      counts: await this.env.store.counts(),
      subs: all.filter((s) => !qq || s.email.includes(qq)).slice(0, 500).map((s) => ({
        id: s.id, email: s.email, name: s.name, status: s.status, createdAt: s.createdAt, verifiedAt: s.verifiedAt,
        places: s.places.map((p) => p.name), kinds: Object.entries(s.prefs.types).filter(([, v]) => v).map(([k]) => k),
      })),
      usage: [...(await this.env.store.countersFor("sent:", since)), ...(await this.env.store.countersFor("hit:", since))],
    };
  }
  async adminDelete(id: string): Promise<void> { await this.env.store.delete(id); }
}

export type PublicSub = { email: string; name: string | null; places: MailPlace[]; prefs: MailPrefs };
export type AdminSub = { id: string; email: string; name: string | null; status: string; createdAt: string; verifiedAt: string | null; places: string[]; kinds: string[] };

/** מה הדף רואה – כתובת מוסתרת חלקית */
function publicSub(s: Subscriber): PublicSub {
  const [u = "", d = ""] = s.email.split("@");
  return { email: `${u.slice(0, 2)}•••@${d}`, name: s.name, places: s.places, prefs: s.prefs };
}

function dedupePlaces(ps: MailPlace[]): MailPlace[] {
  const seen = new Set<string>();
  return ps.filter((p) => (seen.has(p.cell + p.name) ? false : (seen.add(p.cell + p.name), true))).slice(0, MAIL_CONFIG.maxPlaces);
}

/** אימות חתימת webhook של Resend (Svix): https://resend.com/docs/dashboard/webhooks/verify-webhooks-requests */
export async function verifySvix(secret: string, headers: { id: string; timestamp: string; signature: string }, body: string, nowMs = Date.now()): Promise<boolean> {
  const ts = Number(headers.timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowMs / 1000 - ts) > 300) return false;
  const raw = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const keyBytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${headers.id}.${headers.timestamp}.${body}`)));
  let b = ""; for (const x of sig) b += String.fromCharCode(x);
  const want = btoa(b);
  return headers.signature.split(" ").some((part) => part.split(",")[1] === want);
}
