/** "התחזית הקודמת" בלי prev-cells: תמצית נשמרת במסד, והשוואה נעשית כשריצת הנתונים מתחלפת */
import { describe, expect, it } from "vitest";
import type { Cell } from "@mabachutz/core";
import { revisionEvents } from "../src/changes.js";
import { runDispatch, type DataAccess } from "../src/dispatch.js";
import { MailService } from "../src/service.js";
import { prefs, testEnv, tokenFrom, world } from "./helpers.js";

const JLM = { id: "jerusalem", name: "ירושלים", cell: "c_318_352" };

describe("תמצית תחזית במסד", () => {
  it("מזהה תחזית שהתחממה בין שתי ריצות נתונים – בלי prev-cells", async () => {
    const w = await world("thursday-shabbat");
    let run = "2026-12-10T15:00:00.000Z";
    let cells = w.cells;
    const data: DataAccess = {
      meta: async () => ({ ...w.meta, run }),
      places: async () => w.places,
      cell: async (id) => cells.find((c) => c.id === id) ?? null,
      prevCell: async () => null, // כמו באתר הציבורי
    };
    const t = await testEnv(data, new Date("2026-12-10T16:00:00Z"));
    const svc = new MailService(t.env);
    const only = prefs({ weekly: false, shabbat: false, chag: false, special: false, daily: false, changes: true });
    await svc.subscribe({ email: "snap@example.com", places: [JLM], prefs: only, consent: true, fillMs: 9000 }, "c1");
    await svc.confirm(tokenFrom(t.provider.sent.at(-1)!.html, "confirm"));

    // ריצה ראשונה: נשמרת תמצית; אין עם מה להשוות
    await runDispatch(t.env);
    const sub = (await t.env.store.listActive())[0]!;
    const first = await t.env.store.sendsSince(sub.id, new Date(0));
    expect(first.some((r) => r.key.startsWith("forecast-"))).toBe(false);
    expect(await t.env.store.getState("snap:c_318_352")).toBeTruthy();

    // ריצת נתונים חדשה: מחר חם ב-6° ממה שהיה
    const tomorrow = "2026-12-11";
    cells = w.cells.map((c) => (c.id !== JLM.cell ? c : ({ ...c, daily: c.daily.map((d) => (d.date === tomorrow ? { ...d, max: d.max + 6 } : d)) } as Cell)));
    run = "2026-12-10T18:00:00.000Z";
    t.setNow(new Date("2026-12-10T18:30:00Z"));
    const rep = await runDispatch(t.env);
    // התמצית שמורה עם "התחזית הקודמת" – וההשוואה מוצאת את ההתחממות
    const snap = JSON.parse((await t.env.store.getState("snap:c_318_352"))!);
    expect(snap.run).toBe(run);
    const evs = revisionEvents(cells.find((c) => c.id === JLM.cell)!, snap.prev, t.getNow());
    expect(evs.some((e) => e.id === `forecast-warmer:${JLM.cell}:${tomorrow}`)).toBe(true);
    // כבר נשלח היום מייל שינוי (התקררות בשבת) – מגבלת התדירות עוצרת מייל שני באותו יום
    expect(rep.skipped["מגבלת תדירות"]).toBe(1);

    // אותה ריצה שוב – לא נשלח שוב (כפילות)
    const n = t.provider.sent.length;
    await runDispatch(t.env);
    expect(t.provider.sent.length).toBe(n);
  }, 60_000);
});
