/**
 * המתזמן והשולח – רץ כל שעה (GitHub Actions / Cron), ובכל ריצה:
 *  1. בדיקת שבת/חג (אם סגור – יוצאים מיד), ניקוי בקשות ישנות.
 *  2. בדיקת עדכניות הנתונים – נתונים ישנים ← לא שולחים תחזיות.
 *  3. לכל מנוי פעיל: מה בשל (schedule), אילו אירועים חדשים (changes), איחוד, כפילויות, תדירות.
 *  4. מיון כל המיילים לפי עדיפות (12א.9) ושליחה עד גבול התקציב.
 *  5. לפני כל שליחה – בדיקת שבת שוב (השעון זז), ניסיונות חוזרים, טיפול בכתובות שנדחו.
 * אין כאן AI: התוכן נבנה מתבניות ומחישובים דטרמיניסטיים.
 */
import { type Cell, cellCenter, type ClosedWindow, ilParts, type Meta, type Place } from "@mabachutz/core";
import { Budget } from "./budget.js";
import { closedAt, windowsAround } from "./calendar.js";
import { alertEvents, rankEvents, revisionEvents, shabbatRevision, type ShabbatBasis, weatherEvents, type WxEvent } from "./changes.js";
import { MAIL_CONFIG } from "./config.js";
import { buildDaily, buildEvents, buildShabbat, buildWeekly, type BuildInput, type PlaceWx, windowSummary } from "./content/build.js";
import type { EmailModel } from "./content/model.js";
import type { Subscriber } from "./contracts.js";
import { type Keys, signToken } from "./crypto.js";
import { pageLink } from "./links.js";
import { type MailProvider, sendWithRetry } from "./provider.js";
import { render } from "./render/index.js";
import { dueJobs, type Job, upcomingJobs } from "./schedule.js";
import type { MailStore } from "./store.js";
import { MAIL_TEXTS } from "./texts.js";

export type DataAccess = {
  meta(): Promise<Pick<Meta, "run" | "alerts" | "closed">>;
  places(): Promise<Place[]>;
  cell(id: string): Promise<Cell | null>;
  prevCell(id: string): Promise<Cell | null>;
};

export type MailEnv = {
  store: MailStore;
  provider: MailProvider;
  keys: Keys;
  data: DataAccess;
  siteUrl: string;
  /** כתובת השרת – לכותרת הביטול בלחיצה */
  apiUrl: string;
  from: string;
  replyTo?: string | undefined;
  /** השעון – בבדיקות אפשר להזיז */
  clock?: () => Date;
  log?: (msg: string) => void;
  sleep?: (ms: number) => Promise<void>;
};

export type Planned = {
  sub: Subscriber;
  kind: Job["kind"] | "changes" | "special";
  key: string;
  priority: number;
  job?: Job | undefined;
  events: WxEvent[];
};

export type DispatchReport = {
  at: string;
  closed: boolean;
  stale: boolean;
  subscribers: number;
  planned: number;
  sent: number;
  failed: number;
  skipped: Record<string, number>;
  budget?: Awaited<ReturnType<Budget["state"]>> | undefined;
  items: { kind: string; key: string; status: string; subject?: string | undefined }[];
};

const H = 3600_000;

/** כותרות ביטול בלחיצה (RFC 8058) + קישורי ניהול */
export async function footerFor(env: MailEnv, sub: Subscriber) {
  const manage = await signToken(env.keys, { s: sub.id, p: "manage", v: sub.tokenVersion });
  const unsub = await signToken(env.keys, { s: sub.id, p: "unsub", v: sub.tokenVersion });
  const api = env.apiUrl.replace(/\/$/, "");
  return {
    footer: { manage: pageLink(env.siteUrl, "manage", manage), unsub: pageLink(env.siteUrl, "unsub", unsub) },
    headers: {
      "List-Unsubscribe": `<${api}/mail/unsubscribe?t=${encodeURIComponent(unsub)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

async function placeData(env: MailEnv, sub: Subscriber, places: Place[], cache: Map<string, Cell | null>): Promise<PlaceWx[]> {
  const out: PlaceWx[] = [];
  for (const p of sub.places) {
    if (!cache.has(p.cell)) cache.set(p.cell, await env.data.cell(p.cell));
    const known = p.id ? places.find((x) => x.id === p.id) : undefined;
    out.push({ place: p, cell: cache.get(p.cell) ?? null, coords: known ? { lat: known.lat, lon: known.lon } : cellCenter(p.cell) });
  }
  return out;
}

/** תמצית תא לשמירה: 3 ימים ו-48 שעות – מספיק להשוואת תחזיות (revisionEvents) */
function compactCell(c: Cell, now: Date): Cell {
  const t = now.getTime();
  return {
    ...c,
    daily: c.daily.slice(0, 4),
    hourly: c.hourly.filter((h) => { const x = Date.parse(h.at); return x > t - 3 * H && x < t + 50 * H; }),
    yesterday: null,
  } as Cell;
}

/**
 * "התחזית הקודמת" כשאין prev-cells בנתונים שפורסמו (באתר הציבורי הם לא מתפרסמים):
 * לכל תא של מנוי נשמרת תמצית בכל ריצת נתונים. כשהריצה מתחלפת – התמצית הקודמת היא ההשוואה.
 */
async function snapshotPrev(env: MailEnv, cellId: string, cur: Cell | null, run: string, write: boolean): Promise<Cell | null> {
  const key = `snap:${cellId}`;
  const raw = await env.store.getState(key);
  const s = raw ? (JSON.parse(raw) as { run: string; cell: Cell; prev: Cell | null }) : null;
  if (s?.run === run) return s.prev;
  const prev = s?.cell ?? null;
  if (write && cur) await env.store.setState(key, JSON.stringify({ run, cell: compactCell(cur, new Date(run)), prev }));
  return prev;
}

/** הדבר העיקרי: ריצה אחת */
export async function runDispatch(env: MailEnv, opts: { dryRun?: boolean; only?: string[] } = {}): Promise<DispatchReport> {
  const clock = env.clock ?? (() => new Date());
  const log = env.log ?? (() => {});
  const now = clock();
  const report: DispatchReport = { at: now.toISOString(), closed: false, stale: false, subscribers: 0, planned: 0, sent: 0, failed: 0, skipped: {}, items: [] };
  const skip = (why: string) => { report.skipped[why] = (report.skipped[why] ?? 0) + 1; };

  const meta = await env.data.meta();
  const windows: ClosedWindow[] = [...windowsAround(now), ...meta.closed.filter((w) => !windowsAround(now).some((x) => x.from === w.from))].sort((a, b) => a.from.localeCompare(b.from));

  // 1. שבת וחג – לא שולחים, לא מתכננים, לא מנקים
  if (closedAt(now, meta.closed)) { report.closed = true; log("שבת/חג – אין שליחה"); return report; }
  if (!opts.dryRun) {
    const purged = await env.store.purge(now);
    if (purged.pending || purged.sends) log(`ניקוי: ${purged.pending} בקשות שלא אומתו, ${purged.sends} רשומות שליחה ישנות`);
  }

  // 2. עדכניות
  const age = now.getTime() - Date.parse(meta.run);
  report.stale = age > MAIL_CONFIG.maxDataAgeHours * H;
  if (report.stale) log(`הנתונים ישנים (${Math.round(age / H)} שעות) – תחזיות לא יישלחו`);

  const places = await env.data.places();
  const subs = (await env.store.listActive()).filter((s) => !opts.only || opts.only.includes(s.id));
  report.subscribers = subs.length;
  const cells = new Map<string, Cell | null>();
  const prevs = new Map<string, Cell | null>();
  const plan: Planned[] = [];

  // 3. תכנון לכל מנוי
  for (const sub of subs) {
    const today = ilParts(now).date;
    const recent = await env.store.sendsSince(sub.id, new Date(now.getTime() - 7 * 86400_000));
    const mails = recent.filter((r) => r.kind !== "event" && r.status === "sent");
    const sentToday = mails.filter((r) => ilParts(new Date(r.at)).date === today && r.kind !== "alert");

    // מועדים מתוכננים שבשלו ולא נשלחו
    const jobs: Job[] = [];
    for (const j of dueJobs(sub.prefs, now, windows)) {
      const prev = await env.store.getSend(sub.id, j.kind, j.key);
      if (prev?.status === "sent") continue;
      if (prev && prev.attempts >= MAIL_CONFIG.retry.attempts * 2) { skip("ניסיונות מוצו"); continue; }
      jobs.push(j);
    }

    // אירועים: שינויים ועדכונים מיוחדים
    const evs: WxEvent[] = [];
    if (!report.stale && (sub.prefs.types.changes || sub.prefs.types.special)) {
      for (const p of sub.places) {
        if (!cells.has(p.cell)) cells.set(p.cell, await env.data.cell(p.cell));
        if (!prevs.has(p.cell)) prevs.set(p.cell, (await env.data.prevCell(p.cell)) ?? (await snapshotPrev(env, p.cell, cells.get(p.cell) ?? null, meta.run, !opts.dryRun)));
        const c = cells.get(p.cell);
        if (!c) continue;
        if (sub.prefs.types.special) evs.push(...weatherEvents(c, now).filter((e) => e.family === "special"));
        if (sub.prefs.types.changes) {
          evs.push(...weatherEvents(c, now).filter((e) => e.family === "changes"), ...revisionEvents(c, prevs.get(p.cell) ?? null, now));
          // שינוי בתחזית השבת אחרי שכבר נשלח מייל שבת
          const shab = recent.find((r) => (r.kind === "shabbat" || r.kind === "chag") && r.status === "sent" && r.basis?.cell === p.cell && typeof r.basis.from === "string" && Date.parse(r.basis.from as string) > now.getTime());
          if (shab?.basis) {
            const w = windows.find((x) => x.from === shab.basis!.from);
            const cur = w ? windowSummary(c, w) : null;
            const ev = cur && w ? shabbatRevision(c, shab.basis as unknown as ShabbatBasis, cur, ilParts(new Date(w.from)).date, now) : null;
            if (ev) evs.push(ev);
          }
        }
      }
      if (sub.prefs.types.special) evs.push(...alertEvents(meta.alerts, sub.places[0]!.cell, now));
    }
    // כפילויות וצינון: אותו אירוע – פעם אחת; אותו סוג לאותו מקום – לא יותר מפעם ב-24 שעות
    const fresh: WxEvent[] = [];
    for (const e of rankEvents(evs, now)) {
      if (await env.store.getSend(sub.id, "event", e.id)) { skip("אירוע כבר נשלח"); continue; }
      const prefix = `${e.type}:${e.cell}`;
      if (recent.some((r) => r.kind === "event" && r.key.startsWith(prefix) && now.getTime() - Date.parse(r.at) < MAIL_CONFIG.frequency.cooldownHours * H)) { skip("צינון"); continue; }
      fresh.push(e);
    }
    const alerts = fresh.filter((e) => e.type === "official-alert");
    const others = fresh.filter((e) => e.type !== "official-alert");

    if (report.stale) { if (jobs.length) skip("נתונים ישנים"); jobs.length = 0; }

    // מייל מתוכנן אחד לכל ריצה (לפי עדיפות); האירועים מצורפים אליו
    jobs.sort((a, b) => (MAIL_CONFIG.priority[a.kind] ?? 9) - (MAIL_CONFIG.priority[b.kind] ?? 9));
    const job = jobs[0];
    if (job) {
      plan.push({ sub, kind: job.kind, key: job.key, priority: MAIL_CONFIG.priority[job.kind] ?? 9, job, events: [...alerts, ...others] });
      continue;
    }

    // אירועים בלי מייל מתוכנן
    if (!others.length && !alerts.length) continue;
    // אזהרה רשמית – תמיד מותרת (גם מעבר למגבלה היומית)
    const capReached = sentToday.length >= MAIL_CONFIG.frequency.maxPerDay
      || (!sub.prefs.types.daily && mails.length >= MAIL_CONFIG.frequency.maxPerWeekWithoutDaily);
    let send = others;
    if (capReached) { if (others.length) skip("מגבלת תדירות"); send = []; }
    // מייל מתוכנן בשעות הקרובות? אירוע לא דחוף יחכה לו ויתמזג
    if (send.length) {
      const soon = upcomingJobs(sub.prefs, now, windows, MAIL_CONFIG.frequency.mergeIntoScheduledWithinH)[0];
      if (soon) {
        const urgent = send.filter((e) => e.severity >= 3 && Date.parse(e.start) < soon.slot.getTime() + 2 * H);
        if (urgent.length < send.length) skip("ממתין לאיחוד");
        send = urgent;
      }
    }
    const all = [...alerts, ...send];
    if (!all.length) continue;
    const kind = all.some((e) => e.family === "special") ? "special" : "changes";
    plan.push({ sub, kind, key: all.map((e) => e.id).sort().join("|").slice(0, 300), priority: alerts.length ? MAIL_CONFIG.priority.alert! : MAIL_CONFIG.priority[kind]!, events: all });
  }

  // 4. לפי עדיפות, עד גבול התקציב
  plan.sort((a, b) => a.priority - b.priority);
  report.planned = plan.length;
  const budget = new Budget(env.store, env.provider.id);
  for (const p of plan) {
    const at = clock();
    if (closedAt(at, meta.closed)) { skip("נכנסה שבת"); break; }
    if (p.job && at.getTime() >= p.job.expires.getTime()) { skip("עבר המועד"); continue; }
    const can = await budget.canSend(p.priority, at);
    if (!can.ok) { skip(`תקציב (${can.reason})`); report.items.push({ kind: p.kind, key: p.key, status: `budget-${can.reason}` }); continue; }

    const pw = await placeData(env, p.sub, places, cells);
    const f = await footerFor(env, p.sub);
    const input: BuildInput = { now: at, siteUrl: env.siteUrl, name: p.sub.name, prefs: p.sub.prefs, places: pw, run: meta.run, alerts: p.events.filter((e) => e.alert).map((e) => e.alert!), footer: f.footer };
    const evs = p.events.filter((e) => e.type !== "official-alert");
    let model: EmailModel;
    let basis: Record<string, string | number | boolean> | undefined;
    if (p.kind === "daily") model = buildDaily(input, { tomorrow: !!p.job?.tomorrow, events: evs });
    else if (p.kind === "weekly") model = buildWeekly(input, { events: evs });
    else if ((p.kind === "shabbat" || p.kind === "chag") && p.job?.window) {
      model = buildShabbat(input, p.job.window, { events: evs, ...(p.job.label ? { label: p.job.label } : {}) });
      const main = pw[0];
      const s = main?.cell ? windowSummary(main.cell, p.job.window) : null;
      if (s && main) basis = { ...s, cell: main.place.cell, from: p.job.window.from };
    } else model = buildEvents(input, evs.length ? evs : p.events, p.kind === "special" ? "special" : "changes");
    const r = render(model);

    if (opts.dryRun) { report.items.push({ kind: p.kind, key: p.key, status: "dry-run", subject: r.subject }); continue; }
    const res = await sendWithRetry(env.provider, {
      to: p.sub.email, from: env.from, fromName: MAIL_TEXTS.senderName, replyTo: env.replyTo, subject: r.subject, html: r.html, text: r.text, headers: f.headers, tag: p.kind,
    }, MAIL_CONFIG.retry.attempts, MAIL_CONFIG.retry.baseDelayMs, env.sleep);
    const stamp = clock().toISOString();
    if (res.ok) {
      await budget.consume(at);
      await env.store.recordSend({ subId: p.sub.id, kind: p.kind, key: p.key, at: stamp, status: "sent", attempts: res.attempts, basis, providerId: res.id });
      for (const e of p.events) await env.store.recordSend({ subId: p.sub.id, kind: "event", key: e.id, at: stamp, status: "sent", attempts: 1 });
      await env.store.resetBounces(p.sub.id);
      report.sent++;
      report.items.push({ kind: p.kind, key: p.key, status: "sent", subject: r.subject });
    } else {
      report.failed++;
      report.items.push({ kind: p.kind, key: p.key, status: res.permanent ? "rejected" : "failed" });
      if (res.permanent) {
        // כתובת שנדחתה לצמיתות – מוחקים (12א.8: "מנוי שכל המיילים אליו חוזרים – נמחק")
        await env.store.delete(p.sub.id);
        log(`כתובת נדחתה לצמיתות – המנוי נמחק`);
      } else {
        await env.store.recordSend({ subId: p.sub.id, kind: p.kind, key: p.key, at: stamp, status: "failed", attempts: res.attempts, error: res.error });
        log(`שליחה נכשלה זמנית (${res.error}) – ננסה בריצה הבאה, אם עדיין במועד`);
      }
    }
  }
  report.budget = await budget.state(clock());
  if (report.budget.warn) log(`אזהרת מכסה: ${report.budget.day}/${report.budget.dayCap} היום, ${report.budget.month}/${report.budget.monthCap} החודש`);
  await env.store.setState("lastDispatch", JSON.stringify({ at: report.at, sent: report.sent, failed: report.failed, run: meta.run }));
  return report;
}
