import { describe, expect, it } from "vitest";
import { addDays, type Cell, closedWindows, ilParts, ilToDate } from "@mabachutz/core";
import { estimate, fits } from "../src/capacity.js";
import { revisionEvents, weatherEvents } from "../src/changes.js";
import { deriveKeys, decrypt, emailHash, encrypt, signToken, verifyToken } from "../src/crypto.js";
import { decideInvite, EMPTY_MEMORY, INVITE, type InviteSignals, onInviteAction, onVisit, tickActive } from "../src/invite.js";
import { dueJobs } from "../src/schedule.js";
import { chagNames, windowLabel } from "../src/calendar.js";
import { prefs } from "./helpers.js";

const keysP = deriveKeys("unit-secret-unit-secret-unit-secret-xx");

describe("אסימונים והצפנה", () => {
  it("חתימה ואימות; זיוף, מטרה שגויה ותפוגה נדחים", async () => {
    const k = await keysP;
    const t = await signToken(k, { s: "abc", p: "confirm", v: 1, e: Date.now() + 1000 });
    expect(await verifyToken(k, t, "confirm")).toMatchObject({ s: "abc" });
    expect(await verifyToken(k, t, "manage")).toBeNull();
    expect(await verifyToken(k, t, "confirm", Date.now() + 5000)).toBeNull();
    const [body, sig] = t.split(".");
    const forged = `${body!.slice(0, -2)}AA.${sig}`;
    expect(await verifyToken(k, forged, "confirm")).toBeNull();
    const other = await deriveKeys("another-secret-another-secret-another");
    expect(await verifyToken(other, t, "confirm")).toBeNull();
  });
  it("הצפנה הפיכה, גיבוב יציב ולא חושף", async () => {
    const k = await keysP;
    const box = await encrypt(k, "ruth@example.com");
    expect(box).not.toContain("ruth");
    expect(await decrypt(k, box)).toBe("ruth@example.com");
    expect(await emailHash(k, " Ruth@Example.com ")).toBe(await emailHash(k, "ruth@example.com"));
  });
  it("סוד קצר מדי – שגיאה", async () => {
    await expect(deriveKeys("short")).rejects.toThrow();
  });
});

describe("תזמון – שעון ישראל, שבת וחג", () => {
  const win = (from: Date, days = 21) => closedWindows(new Date(from.getTime() - 3 * 86400_000), new Date(from.getTime() + days * 86400_000));

  it("יומי בשעה שנבחרה – גם בחורף וגם בקיץ (מעבר שעון)", () => {
    for (const date of ["2026-12-08", "2027-07-13"]) {
      const at = ilToDate(date, 6, 10);
      const jobs = dueJobs(prefs({ daily: true }), at, win(at));
      expect(jobs.find((j) => j.kind === "daily")?.key).toBe(date);
      expect(ilParts(jobs.find((j) => j.kind === "daily")!.slot).hour).toBe(6);
      // לפני השעה – לא; אחרי חלון החסד – לא (לא שולחים באיחור)
      expect(dueJobs(prefs({ daily: true }), ilToDate(date, 5, 50), win(at)).some((j) => j.kind === "daily")).toBe(false);
      expect(dueJobs(prefs({ daily: true }), ilToDate(date, 8, 30), win(at)).some((j) => j.kind === "daily")).toBe(false);
    }
  });

  it("בשבת אין שום מועד; תחזית יומית של שבת לא נשלחת באיחור במוצאי שבת", () => {
    const sat = ilToDate("2026-12-12", 6, 30);
    expect(dueJobs(prefs({ daily: true, weekly: true }), sat, win(sat))).toEqual([]);
    const motzash = ilToDate("2026-12-12", 19, 0);
    expect(dueJobs(prefs({ daily: true }, { dailyHour: 6, weeklyWhen: "sunday" }), motzash, win(motzash)).some((j) => j.kind === "daily")).toBe(false);
  });

  it("לקראת שבת: חמישי 18:00 או שישי 07:00, ותמיד לפני הכניסה", () => {
    const thu = ilToDate("2026-12-10", 18, 20);
    const j = dueJobs(prefs({}, { shabbatWhen: "thu-eve" }), thu, win(thu)).find((x) => x.kind === "shabbat");
    expect(j?.key).toBe("2026-12-11");
    expect(j!.expires.getTime()).toBeLessThanOrEqual(Date.parse(j!.window!.from));
    const fri = ilToDate("2026-12-11", 7, 5);
    expect(dueJobs(prefs({}, { shabbatWhen: "fri-morning" }), fri, win(fri)).find((x) => x.kind === "shabbat")?.key).toBe("2026-12-11");
    // השלמה בשישי בבוקר למי שבחר חמישי – באותו מפתח (נשלח רק אם לא יצא בחמישי; ראו flow.test)
    const catchUp = dueJobs(prefs({}, { shabbatWhen: "thu-eve" }), fri, win(fri)).find((x) => x.kind === "shabbat");
    expect(catchUp?.key).toBe("2026-12-11");
    expect(catchUp!.expires.getTime()).toBeLessThanOrEqual(Date.parse(catchUp!.window!.from));
    // בשישי לפני 07:00 – עדיין לא
    expect(dueJobs(prefs({}, { shabbatWhen: "thu-eve" }), ilToDate("2026-12-11", 5), win(fri)).some((x) => x.kind === "shabbat")).toBe(false);
  });

  it("שבועי במוצאי שבת – כשעה אחרי היציאה, ולא בתוך השבת", () => {
    const w = win(ilToDate("2026-12-12", 12));
    const sh = w.find((x) => ilParts(new Date(x.to)).date === "2026-12-12")!;
    const after = new Date(Date.parse(sh.to) + 45 * 60_000);
    expect(dueJobs(prefs({ weekly: true }), after, w).find((x) => x.kind === "weekly")).toBeTruthy();
    expect(dueJobs(prefs({ weekly: true }), new Date(Date.parse(sh.to) - 10 * 60_000), w)).toEqual([]);
  });

  it("חג: מזהה שם חג (פסח 2027) ומייל לקראתו", () => {
    const w = closedWindows(new Date("2027-04-15T00:00:00Z"), new Date("2027-05-01T00:00:00Z"));
    const pesach = w.find((x) => x.kind === "chag" || chagNames(x).length)!;
    expect(chagNames(pesach).join(" ")).toMatch(/פסח/);
    expect(windowLabel(pesach).kind).toBe("chag");
    const start = ilParts(new Date(pesach.from)).date;
    const at = ilToDate(addDays(start, -1), 18, 15);
    const job = dueJobs(prefs({ shabbat: false, chag: true }), at, w).find((j) => j.kind === "chag");
    expect(job?.key).toBe(start);
  });
});

describe("מנוע השינויים", () => {
  const day = (date: string, o: Partial<Cell["daily"][number]> = {}) => ({ date, min: 10, max: 20, feelMin: 9, feelMax: 20, rainSum: 0, rainProb: 0, windMax: 15, uvMax: 4, code: "clear" as const, ...o });
  const cell = (days: ReturnType<typeof day>[]): Cell => ({
    id: "c_318_352", lat: 31.8, lon: 35.2, elev: 750, hourly: [], daily: days, yesterday: { min: 10, max: 20, rainSum: 0, feelMin: 9, feelMax: 20 },
    derived: { sentence: "", vsYesterday: null, clothing: { level: "sweater", items: [], reason: "" }, rainNext: null },
  });
  const now = ilToDate("2026-12-08", 7);

  it("התקררות של 5°+ בין ימים מזוהה; 3° לא", () => {
    const c = cell([day("2026-12-08"), day("2026-12-09", { max: 14 })]);
    expect(weatherEvents(c, now).map((e) => e.type)).toContain("cooling");
    expect(weatherEvents(cell([day("2026-12-08"), day("2026-12-09", { max: 17 })]), now).map((e) => e.type)).not.toContain("cooling");
  });
  it("גשם שנוסף בתחזית למחר (בין ריצות) – אירוע changes; מזהה יציב", () => {
    const prev = cell([day("2026-12-08"), day("2026-12-09", { rainProb: 10 })]);
    const cur = cell([day("2026-12-08"), day("2026-12-09", { rainProb: 80, rainSum: 6 })]);
    const a = revisionEvents(cur, prev, now), b = revisionEvents(cur, prev, now);
    expect(a.map((e) => e.type)).toEqual(["rain-added"]);
    expect(a[0]!.id).toBe(b[0]!.id);
    expect(a[0]!.family).toBe("changes");
  });
  it("שינוי קטן בתחזית – אין מייל", () => {
    const prev = cell([day("2026-12-08"), day("2026-12-09", { max: 20 })]);
    const cur = cell([day("2026-12-08"), day("2026-12-09", { max: 21.5 })]);
    expect(revisionEvents(cur, prev, now)).toEqual([]);
  });
  it("גל חום ורוח חזקה – מיוחדים", () => {
    const c = cell([day("2026-12-08", { max: 36 }), day("2026-12-09", { max: 37, windMax: 60 })]);
    const t = weatherEvents(c, now).map((e) => e.type);
    expect(t).toContain("heat");
    expect(t).toContain("wind");
  });
});

describe("חלון ההצטרפות – מתי מציגים", () => {
  const base: InviteSignals = { activeMs: 0, answered: false, placeSelected: false, forecastViewed: false, busy: false, lastActionAt: 0, shownThisVisit: false, suppressed: false };
  const mem = onVisit(EMPTY_MEMORY, 1_000_000);
  const now = 2_000_000;

  it("לא מיד בכניסה; לא בלי ערך; כן אחרי 90 שנ' שימוש עם ערך", () => {
    expect(decideInvite(mem, { ...base, activeMs: 5_000, answered: true }, now).show).toBe(false);
    expect(decideInvite(mem, { ...base, activeMs: 120_000 }, now).reason).toBe("no-value-yet");
    expect(decideInvite(mem, { ...base, activeMs: INVITE.firstVisitMs, answered: true }, now).show).toBe(true);
  });
  it("לא באמצע פעולה ולא מיד אחריה", () => {
    const s = { ...base, activeMs: 200_000, placeSelected: true };
    expect(decideInvite(mem, { ...s, busy: true }, now).show).toBe(false);
    expect(decideInvite(mem, { ...s, lastActionAt: now - 1000 }, now).show).toBe(false);
  });
  it("ביקור חוזר – מוקדם יותר", () => {
    const m2 = onVisit(mem, 1_000_000 + INVITE.newVisitGapMs + 1);
    expect(m2.visits).toBe(2);
    expect(decideInvite(m2, { ...base, activeMs: INVITE.returningMs, forecastViewed: true }, now).show).toBe(true);
  });
  it("לא עכשיו – 30 יום; לא תודה פעמיים – לעולם; מנוי – לעולם", () => {
    const ok = { ...base, activeMs: 200_000, answered: true };
    const later = onInviteAction(mem, "later", now);
    expect(decideInvite(later, ok, now + 29 * 86400_000).show).toBe(false);
    expect(decideInvite(later, ok, now + 31 * 86400_000).show).toBe(true);
    const nt = onInviteAction(onInviteAction(mem, "no-thanks", now), "no-thanks", now);
    expect(decideInvite(nt, ok, now + 999 * 86400_000).reason).toBe("never");
    expect(decideInvite(onInviteAction(mem, "subscribed", now), ok, now).show).toBe(false);
    expect(decideInvite(mem, { ...ok, shownThisVisit: true }, now).show).toBe(false);
  });
  it("זמן פעיל נספר רק בלשונית גלויה ועם פעילות", () => {
    expect(tickActive(0, 1000, false, 0, 1000)).toBe(0);
    expect(tickActive(0, 1000, true, 0, 60_000)).toBe(0);
    expect(tickActive(0, 1000, true, 59_000, 60_000)).toBe(1000);
  });
});

describe("קיבולת", () => {
  it("הערכה עולה עם מספר המנויים, ו-Resend החינמי מחזיק עשרות מנויים", () => {
    expect(estimate(100).month).toBeGreaterThan(estimate(50).month);
    const r = fits("resend");
    expect(r.maxSubscribers).toBeGreaterThan(20);
    expect(estimate(r.maxSubscribers).peakDay).toBeLessThanOrEqual(100);
  });
});
