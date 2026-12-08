/** זרימות מלאות: הצטרפות ← אימות ← תזמון ← שליחה ← ביטול; מכסות, כשלים, שבת, כפילויות, אבטחה */
import { beforeAll, describe, expect, it } from "vitest";
import { ilToDate } from "@mabachutz/core";
import { Budget } from "../src/budget.js";
import { runDispatch } from "../src/dispatch.js";
import { MailService } from "../src/service.js";
import { render } from "../src/render/index.js";
import { sampleSet } from "../src/samples.js";
import { access, bundle, prefs, testEnv, tokenFrom, world } from "./helpers.js";

const JLM = { id: "jerusalem", name: "ירושלים", cell: "c_318_352" };
const req = (email: string, over: Record<string, unknown> = {}) => ({ email, name: "רות", places: [JLM], prefs: prefs(), consent: true, fillMs: 9000, ...over });

let w: Awaited<ReturnType<typeof world>>;
beforeAll(async () => { w = await world("thursday-shabbat"); }, 60_000);

async function subscribed(email = "ruth@example.com", p = prefs()) {
  const t = await testEnv(access(w), ilToDate("2026-12-10", 12));
  const svc = new MailService(t.env);
  expect(await svc.subscribe(req(email, { prefs: p }), "1.2.3.4")).toEqual({ ok: true });
  const verify = t.provider.sent.at(-1)!;
  const c = await svc.confirm(tokenFrom(verify.html, "confirm"));
  expect(c.ok).toBe(true);
  return { ...t, svc, manage: c.ok ? c.manage : "" };
}

describe("הצטרפות ואימות (double opt-in)", () => {
  it("נשלח מייל אימות בלבד; בלי אישור – לא נשלחות תחזיות", async () => {
    const t = await testEnv(access(w), ilToDate("2026-12-10", 12));
    const svc = new MailService(t.env);
    await svc.subscribe(req("a@example.com"), "c1");
    expect(t.provider.sent).toHaveLength(1);
    expect(t.provider.sent[0]!.tag).toBe("verify");
    expect(t.provider.sent[0]!.html).toContain("mail.html#confirm=");
    t.setNow(ilToDate("2026-12-10", 19));
    const r = await runDispatch(t.env);
    expect(r.subscribers).toBe(0);
    expect(r.sent).toBe(0);
  });

  it("אישור מפעיל את המנוי ושולח ברוכים הבאים; אסימון אישור ישן/מזויף נדחה", async () => {
    const t = await subscribed();
    expect(t.provider.sent.map((m) => m.tag)).toEqual(["verify", "welcome"]);
    expect((await t.svc.confirm("abc.def")).ok).toBe(false);
  });

  it("קישור האימות פג אחרי 24 שעות, והבקשה נמחקת אחרי 48", async () => {
    const t = await testEnv(access(w), ilToDate("2026-12-08", 12));
    const svc = new MailService(t.env);
    await svc.subscribe(req("late@example.com"), "c1");
    const tok = tokenFrom(t.provider.sent[0]!.html, "confirm");
    t.setNow(ilToDate("2026-12-09", 13));
    expect((await svc.confirm(tok)).ok).toBe(false);
    t.setNow(ilToDate("2026-12-10", 13));
    await runDispatch(t.env);
    expect(await t.env.store.byEmail("late@example.com")).toBeNull();
  });

  it("כתובת שכבר רשומה: לא משנים העדפות – שולחים קישור ניהול; התשובה זהה (לא חושפת)", async () => {
    const t = await subscribed();
    t.setNow(new Date(t.getNow().getTime() + 3600_000));
    const r = await t.svc.subscribe(req("ruth@example.com", { prefs: prefs({ daily: true }) }), "9.9.9.9");
    expect(r).toEqual({ ok: true });
    expect(t.provider.sent.at(-1)!.tag).toBe("manage");
    expect((await t.env.store.byEmail("ruth@example.com"))!.prefs.types.daily).toBe(false);
  });

  it("בוטים: מלכודת וזמן מילוי קצר – 'הצלחה' בלי שליחה; קלט לא תקין נדחה", async () => {
    const t = await testEnv(access(w), ilToDate("2026-12-10", 12));
    const svc = new MailService(t.env);
    expect(await svc.subscribe(req("b@example.com", { website: "x" }), "c")).toEqual({ ok: false, error: "invalid" });
    expect(await svc.subscribe(req("b@example.com", { fillMs: 300 }), "c")).toEqual({ ok: true });
    expect(await svc.subscribe(req("not-an-email"), "c")).toMatchObject({ ok: false });
    expect(await svc.subscribe(req("b@example.com", { consent: false }), "c")).toMatchObject({ ok: false });
    expect(t.provider.sent).toHaveLength(0);
  });

  it("הגבלת קצב: לכתובת (בשקט) וללקוח", async () => {
    const t = await testEnv(access(w), ilToDate("2026-12-10", 12));
    const svc = new MailService(t.env);
    await svc.subscribe(req("c@example.com"), "c1");
    await svc.subscribe(req("c@example.com"), "c2");
    expect(t.provider.sent).toHaveLength(1);
    for (let i = 0; i < 6; i++) await svc.subscribe(req(`x${i}@example.com`), "same-client");
    expect(await svc.subscribe(req("y@example.com"), "same-client")).toEqual({ ok: false, error: "rate" });
  });

  it("בשבת הטופס סגור", async () => {
    const t = await testEnv(access(w), ilToDate("2026-12-12", 11));
    expect(await new MailService(t.env).subscribe(req("d@example.com"), "c")).toEqual({ ok: false, error: "closed" });
  });
});

describe("תזמון ושליחה", () => {
  it("חמישי 19:00: נשלח 'מה בחוץ בשבת' פעם אחת בלבד, עם ביטול בלחיצה", async () => {
    const t = await subscribed();
    t.setNow(ilToDate("2026-12-10", 19));
    const r1 = await runDispatch(t.env);
    const shabbat = t.provider.sent.filter((m) => m.tag === "shabbat");
    expect(shabbat).toHaveLength(1);
    expect(shabbat[0]!.subject).toMatch(/שבת/);
    expect(shabbat[0]!.headers["List-Unsubscribe"]).toMatch(/^<https:\/\/site\.test\/api\/mail\/unsubscribe\?t=/);
    expect(shabbat[0]!.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(r1.sent).toBe(1);
    t.setNow(ilToDate("2026-12-10", 20));
    const r2 = await runDispatch(t.env);
    expect(t.provider.sent.filter((m) => m.tag === "shabbat")).toHaveLength(1);
    expect(r2.items.some((i) => i.kind === "shabbat")).toBe(false);
    // שישי בבוקר (מועד ההשלמה) – כבר נשלח בחמישי, לא שוב
    t.setNow(ilToDate("2026-12-11", 8));
    await runDispatch(t.env);
    expect(t.provider.sent.filter((m) => m.tag === "shabbat")).toHaveLength(1);
  });

  it("מכסה יומית מלאה בחמישי – מייל השבת יוצא בשישי בבוקר, לפני הכניסה", async () => {
    const t = await subscribed("full@example.com");
    // ממלאים את המכסה של חמישי
    const s = await new Budget(t.env.store, t.env.provider.id).state(ilToDate("2026-12-10", 18));
    await t.env.store.incr("2026-12-10", `sent:${t.env.provider.id}`, s.dayCap - s.day);
    t.setNow(ilToDate("2026-12-10", 18, 10));
    await runDispatch(t.env);
    expect(t.provider.sent.filter((m) => m.tag === "shabbat")).toHaveLength(0);
    t.setNow(ilToDate("2026-12-11", 7, 10));
    t.env.data = access(w, { run: "2026-12-11T03:00:00.000Z" }); // ריצת נתונים טרייה של שישי
    await runDispatch(t.env);
    expect(t.provider.sent.filter((m) => m.tag === "shabbat")).toHaveLength(1);
  });

  it("בשבת – אף מייל, גם לא אזהרה", async () => {
    const t = await subscribed("e@example.com", prefs({ daily: true }));
    t.setNow(ilToDate("2026-12-12", 7));
    const r = await runDispatch(t.env);
    expect(r.closed).toBe(true);
    expect(t.provider.sent.filter((m) => !["verify", "welcome"].includes(m.tag!))).toHaveLength(0);
  });

  it("נתונים ישנים – לא שולחים תחזית", async () => {
    const t = await subscribed("f@example.com", prefs({ daily: true }));
    t.env.data = access(w, { run: new Date(Date.parse(w.meta.run) - 12 * 3600_000).toISOString() });
    t.setNow(ilToDate("2026-12-10", 19));
    const r = await runDispatch(t.env);
    expect(r.stale).toBe(true);
    expect(r.sent).toBe(0);
  });

  it("כשל זמני – ניסיון חוזר; כשל קבוע – המנוי נמחק", async () => {
    let calls = 0;
    const t = await subscribed("g@example.com");
    const inner = t.provider.send.bind(t.provider);
    t.env.provider = { id: "outbox", send: async (m) => (++calls < 3 ? { ok: false, permanent: false, error: "503" } : inner(m)) };
    t.setNow(ilToDate("2026-12-10", 19));
    expect((await runDispatch(t.env)).sent).toBe(1);
    expect(calls).toBe(3);

    const t2 = await subscribed("h@example.com");
    t2.env.provider = { id: "outbox", send: async () => ({ ok: false, permanent: true, error: "invalid recipient" }) };
    t2.setNow(ilToDate("2026-12-10", 19));
    await runDispatch(t2.env);
    expect(await t2.env.store.byEmail("h@example.com")).toBeNull();
  });

  it("תקציב: כשהמכסה היומית נגמרת – עוצרים לפני חריגה", async () => {
    const t = await subscribed("i@example.com");
    const day = "2026-12-10";
    await t.env.store.incr(day, "sent:outbox", 1_000_000);
    t.setNow(ilToDate(day, 19));
    const r = await runDispatch(t.env);
    expect(r.sent).toBe(0);
    expect(Object.keys(r.skipped).some((k) => k.startsWith("תקציב"))).toBe(true);
  });
});

describe("ניהול וביטול", () => {
  it("שינוי העדפות בקישור חתום; ביטול מוחק הכל; אסימון אחרי ביטול לא עובד", async () => {
    const t = await subscribed();
    const g = await t.svc.getPrefs(t.manage);
    expect(g.ok && g.sub.email).toMatch(/^ru•+@example\.com$/);
    const u = await t.svc.updatePrefs({ token: t.manage, name: "", places: [JLM, { name: "בית שמש", cell: "c_317_350", id: "beit-shemesh" }], prefs: prefs({ daily: true }) });
    expect(u.ok && u.sub.places).toHaveLength(2);
    expect((await t.svc.updatePrefs({ token: "x.y", places: [JLM], prefs: prefs() })).ok).toBe(false);
    expect(await t.svc.unsubscribe(t.manage)).toEqual({ ok: true });
    expect(await t.env.store.byEmail("ruth@example.com")).toBeNull();
    expect((await t.svc.getPrefs(t.manage)).ok).toBe(false);
    expect(await t.svc.unsubscribe(t.manage)).toEqual({ ok: true }); // אידמפוטנטי
  });

  it("תלונת ספאם / דחייה קשה – מחיקה; רכה – אחרי 3", async () => {
    const t = await subscribed("j@example.com");
    await t.svc.providerEvent("j@example.com", "soft-bounce");
    await t.svc.providerEvent("j@example.com", "soft-bounce");
    expect(await t.env.store.byEmail("j@example.com")).not.toBeNull();
    await t.svc.providerEvent("j@example.com", "soft-bounce");
    expect(await t.env.store.byEmail("j@example.com")).toBeNull();
  });

  it("הכתובת מוצפנת במסד", async () => {
    const t = await subscribed("secret.person@example.com");
    const rows = await t.db.prepare("SELECT * FROM mail_subscribers").all<Record<string, string>>();
    expect(JSON.stringify(rows.results)).not.toContain("secret.person");
    expect(JSON.stringify(rows.results)).not.toContain("רות");
  });
});

describe("רינדור המיילים", () => {
  it("כל סוגי המיילים: RTL, בלי סקריפטים, בלי תמונות או משאבים חיצוניים, עם גרסת טקסט", async () => {
    const b = await bundle("thursday-shabbat");
    const set = sampleSet(b, { demoAlert: true });
    expect(set.map((s) => s.id)).toEqual(expect.arrayContaining(["daily", "weekly", "shabbat", "verify"]));
    for (const s of set) {
      const r = render(s.model);
      expect(r.html).toMatch(/<html lang="he" dir="rtl"/);
      expect(r.html).not.toMatch(/<script|<img|<link |@import|url\(/i);
      expect(r.html.match(/src=/g)).toBeNull();
      expect(r.text.length).toBeGreaterThan(50);
      expect(r.subject).not.toMatch(/[\r\n]/);
      if (s.model.footer) expect(r.html).toContain("#unsub=");
    }
  });

  it("אזהרה רשמית – ראשונה וכלשונה", async () => {
    const b = await bundle("rainy-winter");
    const m = sampleSet(b, { demoAlert: true }).find((s) => s.id === "daily")!.model;
    const html = render(m).html;
    const body = html.slice(html.indexOf("<body"));
    expect(body.indexOf("אזהרה רשמית")).toBeGreaterThan(0);
    expect(body.indexOf("אזהרה רשמית")).toBeLessThan(body.indexOf('class="card"'));
    expect(body).toContain("לא אזהרה אמיתית"); // הטקסט כלשונו
  });

  it("שם שהוזן מנוטרל (XSS)", async () => {
    const b = await bundle("pleasant");
    const r = render(sampleSet(b, { name: "<b onclick=x>רות</b>" })[0]!.model);
    expect(r.html).not.toContain("<b onclick");
    expect(r.html).toContain("&lt;b onclick=x&gt;");
  });

  it("כל מספר במייל היומי מגיע מנתוני התא", async () => {
    const b = await bundle("rainy-winter");
    const m = sampleSet(b).find((s) => s.id === "daily")!.model;
    const cell = b.cell("c_318_352")!;
    const hero = m.sections.find((s) => s.type === "hero");
    const day = cell.daily.find((d) => d.date === "2026-12-08")!;
    expect(hero && hero.type === "hero" && [hero.min, hero.max]).toEqual([Math.round(day.min), Math.round(day.max)]);
  });
});
