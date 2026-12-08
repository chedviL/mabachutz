import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AskRequest, Cell, Place } from "@mabachutz/core";
import { Ledger, ask, detectIntent, findPlaces, nearestObs, parseWhen, sunsetAt, unbackedNumbers, type AIProvider } from "../src/index.js";

const OUT = join(__dirname, "../../../data/out/v1");
/** נתונים אמיתיים מ-data/out (לא ב-git): בלעדיהם – למשל ב-CI – הבדיקות האלה מדולגות */
const HAS = existsSync(join(OUT, "meta.json"));
const d = describe.skipIf(!HAS);
const places: Place[] = HAS ? JSON.parse(readFileSync(join(OUT, "places.json"), "utf8")) : [];
const meta = HAS ? JSON.parse(readFileSync(join(OUT, "meta.json"), "utf8")) : { run: "2026-01-01T00:00:00Z" };
const store = {
  places, meta, now: new Date(meta.run),
  getCell: async (id: string) => (readdirSync(join(OUT, "cells")).includes(`${id}.json`) ? (JSON.parse(readFileSync(join(OUT, "cells", `${id}.json`), "utf8")) as Cell) : null),
};
const req = (q: string, extra: Partial<AskRequest> = {}): AskRequest => ({ q, context: { place: null, compare: [], time: null, layer: null }, history: [], summary: "", profile: {}, ...extra });
const NOW = new Date("2026-12-07T06:30:00Z"); // 08:30 בישראל, יום שני

d("hebrew parsing", () => {
  it("places with prefixes and multi-word", () => {
    const m = findPlaces("מה ללבוש מחר בבית שמש?", places);
    expect(m).toEqual([{ place: expect.objectContaining({ id: "beit-shemesh" }) }]);
    expect(findPlaces("איפה נעים יותר, בירושלים או בבית שמש", places).length).toBe(2);
  });
  it("ambiguous ב\"ש", () => {
    expect(findPlaces('מה בב"ש', places)[0]).toHaveProperty("ambiguous");
  });
  it("time: range 08–16, followup ואם בשש", () => {
    const w = parseWhen("יוצאת בשמונה, חוזרת בארבע, מה לקחת?", NOW, null)!;
    expect(w.label).toContain("08:00–16:00");
    const f = parseWhen("ואם אני חוזרת בשש?", NOW, w)!;
    expect(f.from).toBe(w.from);
    expect(new Date(f.to!).getUTCHours()).toBe(16); // 18:00 IL
  });
  it("time: מחר בבוקר", () => {
    const w = parseWhen("מה ללבוש מחר בבוקר", NOW, null)!;
    expect(w.from).toBe("2026-12-08T05:00:00.000Z");
  });
  it("intents", () => {
    expect(detectIntent("צריך מטריה?")).toBe("clothing");
    expect(detectIntent("מתי נגמר הגשם?")).toBe("rain");
    expect(detectIntent("איפה יורד גשם עכשיו?")).toBe("where");
    expect(detectIntent("מה המתכון לעוגת שמרים")).toBe("out_of_scope");
  });
});

d("validation 9.8", () => {
  it("flags unbacked numbers", () => {
    const l = new Ledger(); l.add({ t: 11.4, at: "2026-12-07T13:00:00Z" });
    expect(unbackedNumbers("11° בשעה 15:00", l, [])).toEqual([]);
    expect(unbackedNumbers("בערך 19°", l, [])).toEqual([19]);
  });
});

d("ask – template mode (no AI)", () => {
  const deps = { store, ai: null, closed: [] };
  it("immediate question with place (20.2)", async () => {
    const r = await ask(req("מה ללבוש מחר בירושלים?"), deps);
    expect(r.blocks.find((b) => b.type !== "alert")!.type).toBe("headline"); // אזהרה רשמית – ראשונה (9.5)
    expect(r.place?.name).toBe("ירושלים");
    expect(r.actions.map((a) => a.type)).toEqual(expect.arrayContaining(["fly_to", "set_time"]));
  });
  it("no place → clarify with buttons", async () => {
    const r = await ask(req("צריך מטריה?"), deps);
    expect(r.blocks[0]).toMatchObject({ type: "clarify" });
  });
  it("out of scope", async () => {
    expect((await ask(req("מי ראש הממשלה"), deps)).intent).toBe("out_of_scope");
  });
  it("closed on shabbat", async () => {
    const r = await ask(req("מה ללבוש"), { ...deps, closed: [{ from: "2000-01-01T00:00:00Z", to: "2100-01-01T00:00:00Z", kind: "shabbat" }] });
    expect(r.closed).toBe(true);
  });
  it("compare", async () => {
    const r = await ask(req("איפה נעים יותר מחר, בירושלים או בבית שמש?"), deps);
    expect(r.actions[0]).toMatchObject({ type: "compare" });
  });
});

d("ask – AI path with fake model", () => {
  it("rejects invented number then falls back to template", async () => {
    const fake: AIProvider = { generate: async (_s, turns) => turns.length === 1
      ? { calls: [{ name: "get_now", args: { place: "jerusalem" } }] }
      : { text: '{"headline":"בחוץ 99 מעלות","actions":[]}' } };
    const r = await ask(req("כמה מעלות עכשיו בירושלים?"), { store, ai: fake, closed: [] });
    expect(r.fallback).toBe(true);
    expect(JSON.stringify(r.blocks)).not.toContain("99");
  });
  it("passes a backed answer, scrubs בטוח", async () => {
    const fake: AIProvider = { generate: async (_s, turns) => {
      const tool = turns.find((t) => t.role === "tool") as any;
      if (!tool) return { calls: [{ name: "get_now", args: { place: "jerusalem" } }] };
      const t = tool.results[0].result.temp;
      return { text: JSON.stringify({ headline: `${t}° עכשיו, בטוח לצאת.`, text: "", followups: ["ומחר?"], actions: [] }) };
    } };
    const r = await ask(req("כמה מעלות עכשיו בירושלים?"), { store, ai: fake, closed: [] });
    expect(r.fallback).toBe(false);
    expect((r.blocks[0] as any).text).not.toContain("בטוח");
  });
});

d("week span + activity context (צילומים שבוע הבא)", () => {
  // בלי נתונים (CI) הבלוק מדולג – אבל גוף ה-describe עדיין רץ
  const bs = places.find((p) => p.id === "beit-shemesh") ?? ({} as Place);
  const place = { cell: bs.cell, name: bs.name, lat: bs.lat, lon: bs.lon, id: bs.id };
  const deps = { store, ai: null, closed: [] };
  const ctx = (time: any = null) => ({ place, compare: [], time, layer: null });
  const head = (r: any) => (r.blocks.find((b: any) => b.type === "headline") as any).text as string;
  const text = (r: any) => (r.blocks.find((b: any) => b.type === "text") as any).text as string;
  it("activity over the week → best day, never Shabbat or a closed day, photo profile", async () => {
    const r = await ask(req("מתי אני יכולה לצאת לצילומים שבוע הבא", { context: ctx() }), deps);
    expect(head(r)).toMatch(/^הכי מתאים/);
    expect(head(r)).not.toContain("שבת");
    expect(text(r)).toContain("צילומים");
  });
  it("'מתי אני יכולה בשבוע הקרוב' continues the previous activity", async () => {
    const history = [{ role: "user" as const, text: "אני רוצה לצאת לצילומים" }, { role: "assistant" as const, text: "..." }];
    const r = await ask(req("מתי אני יכולה בשבוע הקרוב", { context: ctx(), history }), deps);
    expect(r.intent).toBe("activity");
    expect(text(r)).toContain("צילומים");
  });
  it("rain over the week → rain headline", async () => {
    const r = await ask(req("יהיה גשם בשבוע הקרוב?", { context: ctx() }), deps);
    expect(head(r)).toMatch(/גשם/);
  });
  it("'באותו יום' uses the time in context", async () => {
    const r1 = await ask(req("באיזה יום כדאי לטייל?", { context: ctx() }), deps);
    const r2 = await ask(req("מה ללבוש באותו יום?", { context: ctx(r1.time) }), deps);
    expect(r2.time?.from).toBe(r1.time?.from);
  });
  it("sunset estimate for Jerusalem in December ≈ 16:3x", () => {
    const s = sunsetAt("2026-12-10", 31.78, 35.22);
    expect(s.getUTCHours()).toBe(14);
    expect(s.getUTCMinutes()).toBeGreaterThan(25);
  });
});

describe("nearestObs – a station measurement only when close and fresh", () => {
  const now = new Date("2026-12-08T10:00:00Z");
  const o = (lat: number, at: string, t: number | null = 12) => ({ id: 1, name: "X", lat, lon: 35.2, at, t, rh: null, wind: null, windDir: null, rain: null });
  it("picks the nearest fresh station", () => {
    const r = nearestObs([o(31.80, "2026-12-08T09:50:00Z", 11), o(31.78, "2026-12-08T09:40:00Z", 9)], { lat: 31.78, lon: 35.2 }, now);
    expect(r?.o.t).toBe(9);
  });
  it("ignores stations that are far, stale or without temperature", () => {
    expect(nearestObs([o(32.2, "2026-12-08T09:50:00Z")], { lat: 31.78, lon: 35.2 }, now)).toBeNull();
    expect(nearestObs([o(31.78, "2026-12-08T08:30:00Z")], { lat: 31.78, lon: 35.2 }, now)).toBeNull();
    expect(nearestObs([o(31.78, "2026-12-08T09:50:00Z", null)], { lat: 31.78, lon: 35.2 }, now)).toBeNull();
    expect(nearestObs(null, { lat: 31.78, lon: 35.2 }, now)).toBeNull();
  });
});

d("extremes and two-week activity questions", () => {
  const bs = places.find((p) => p.id === "beit-shemesh") ?? ({} as Place);
  const place = { cell: bs.cell, name: bs.name, lat: bs.lat, lon: bs.lon, id: bs.id };
  const deps = { store, ai: null, closed: [] };
  const ctx = { place, compare: [], time: null, layer: null };
  const head = (r: any) => (r.blocks.find((b: any) => b.type === "headline") as any).text as string;
  const text = (r: any) => (r.blocks.find((b: any) => b.type === "text") as any).text as string;
  it("'מתי יהיה הכי קר בשבועיים הקרובים' → coldest time, says the forecast range", async () => {
    const r = await ask(req("מתי יהיה הכי קר בשבועיים הקרובים ?", { context: ctx }), deps);
    expect(head(r)).toMatch(/^הכי קר/);
    expect(text(r)).toContain("התחזית מגיעה רק עד");
  });
  it("'מתי הכי חם השבוע' → hottest day", async () => {
    expect(head(await ask(req("מתי הכי חם השבוע?", { context: ctx }), deps))).toMatch(/^הכי חם/);
  });
  it("'צילומי חוץ … בשבועיים הקרובים … שמשי' → best day for photography, with sky", async () => {
    const r = await ask(req("אבל אני רוצה לצאת לצילומי חוץ , מתי יהיה הכי סביר בשבועיים הקרובים ? אני צריכה שמשי", { context: ctx }), deps);
    expect(head(r)).toMatch(/^הכי מתאים/);
    expect(head(r)).toMatch(/שמש|מעונן|גשם/);
    expect(text(r)).toContain("צילומים");
  });
});

d("rain periods overview and week follow-up", () => {
  const bs = places.find((p) => p.id === "beit-shemesh") ?? ({} as Place);
  const place = { cell: bs.cell, name: bs.name, lat: bs.lat, lon: bs.lon, id: bs.id };
  const deps = { store, ai: null, closed: [] };
  const head = (r: any) => (r.blocks.find((b: any) => b.type === "headline") as any).text as string;
  it("'מה פרקי הגשם מעכשיו עד מחר' → all periods until tomorrow evening", async () => {
    const r = await ask(req("מה פרקי הגשם הצפויים לי מעכשיו עד מחר", { context: { place, compare: [], time: null, layer: null } }), deps);
    expect(head(r)).toMatch(/עד מחר בערב/);
    expect(r.time?.to).toBeDefined();
  });
  it("'ומה צפוי בשבוע הקרוב?' after a one-day answer → the week, not that day", async () => {
    const fri = { from: "2026-12-11T05:00:00.000Z", to: "2026-12-11T12:00:00.000Z" };
    const history = [{ role: "user" as const, text: "אני רוצה לצאת לצילומי חוץ" }, { role: "assistant" as const, text: "הכי מתאים ביום שישי" }];
    const r = await ask(req("ומה צפוי לי בכללי בשבוע הקרוב ?", { context: { place, compare: [], time: fri, layer: null }, history }), deps);
    expect(r.blocks.some((b: any) => b.type === "day_cards" && b.dates.length >= 5)).toBe(true);
  });
});
