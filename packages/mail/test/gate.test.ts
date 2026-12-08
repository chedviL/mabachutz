/** מכסה מלאה: לא מקבלים מנויים חדשים (בלי לשלוח מייל), ומנוי קיים ממשיך לקבל קישור לניהול */
import { describe, expect, it } from "vitest";
import { ilToDate } from "@mabachutz/core";
import { MailService, subscriberCap } from "../src/service.js";
import { access, prefs, testEnv, world } from "./helpers.js";

const JLM = { id: "jerusalem", name: "ירושלים", cell: "c_318_352" };

describe("שער קיבולת", () => {
  it("Resend חינמי: עד כ-100 מנויים, ואז ההרשמה נסגרת", async () => {
    const cap = subscriberCap("resend");
    expect(cap).toBeGreaterThan(50);
    expect(cap).toBeLessThan(150);

    const w = await world("thursday-shabbat");
    const t = await testEnv(access(w), ilToDate("2026-12-09", 12));
    (t.env.provider as { id: string }).id = "resend"; // אותה תיבת יציאה, במכסות של Resend
    const svc = new MailService(t.env);
    for (let i = 0; i < cap; i++) await t.env.store.upsertPending({ email: `u${i}@example.com`, name: null, places: [JLM], prefs: prefs() }, t.getNow());
    expect(await svc.accepting()).toBe(false);

    const before = t.provider.sent.length;
    expect(await svc.subscribe({ email: "new@example.com", places: [JLM], prefs: prefs(), consent: true, fillMs: 9000 }, "c1")).toEqual({ ok: false, error: "full" });
    expect(t.provider.sent.length).toBe(before);
    // כתובת שכבר קיימת – לא נחסמת (מקבלת אימות/קישור כרגיל)
    expect((await svc.subscribe({ email: "u3@example.com", places: [JLM], prefs: prefs(), consent: true, fillMs: 9000 }, "c2")).ok).toBe(true);
  }, 60_000);
});
