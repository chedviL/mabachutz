import { describe, expect, it } from "vitest";
import { activityWindows, cellCenter, cellIdFor, closedWindows, clothingFor, isClosed, rainNext, trends, vsYesterday, type Hour } from "../src/index.js";

const h = (at: string, o: Partial<Hour> = {}): Hour => ({ at, t: 15, feel: 15, rh: 50, rain: 0, rainProb: 0, wind: 10, windDir: 270, cloud: 0, uv: 2, code: "clear", ...o });
const day = (date: string, from = 6, to = 21, f: (hr: number) => Partial<Hour> = () => ({})) =>
  Array.from({ length: to - from + 1 }, (_, i) => h(`${date}T${String(from + i).padStart(2, "0")}:00:00+02:00`, f(from + i)));

describe("geo", () => {
  it("cell id round-trips", () => {
    const id = cellIdFor(31.78, 35.21);
    expect(id).toBe("c_318_352");
    expect(cellCenter(id)).toEqual({ lat: expect.closeTo(31.8, 5), lon: expect.closeTo(35.2, 5) });
  });
});

describe("clothing 10.4", () => {
  it("cold morning → warm coat, wide spread → layers", () => {
    const c = clothingFor(day("2026-12-07", 7, 15, (hr) => ({ feel: hr < 10 ? 6 : 14 })));
    expect(c.level).toBe("warm-coat");
    expect(c.items).toContain("layers");
  });
  it("sensitive shifts +2°", () => {
    const hs = day("2026-12-07", 8, 10, () => ({ feel: 16 }));
    expect(clothingFor(hs).level).toBe("sweater");
    expect(clothingFor(hs, { cold: "sensitive" }).level).toBe("light-coat");
  });
  it("umbrella at 40%", () => {
    expect(clothingFor(day("2026-12-07", 8, 9, () => ({ rainProb: 40 }))).items).toContain("umbrella");
    expect(clothingFor(day("2026-12-07", 8, 9, () => ({ rainProb: 39 }))).items).not.toContain("umbrella");
  });
});

describe("vs yesterday 10.3", () => {
  const d = { date: "x", min: 5, max: 13, feelMin: 3, feelMax: 12, rainSum: 0, rainProb: 0, windMax: 10, uvMax: 3, code: "clear" as const };
  it("thresholds", () => {
    expect(vsYesterday(d, { min: 5, max: 14, rainSum: 0, feelMin: 3, feelMax: 12 }).label).toBe("דומה לאתמול");
    expect(vsYesterday(d, { min: 5, max: 16, rainSum: 0, feelMin: 3, feelMax: 12 }).label).toBe("קצת קר יותר מאתמול");
    expect(vsYesterday(d, { min: 5, max: 18, rainSum: 0, feelMin: 3, feelMax: 12 }).label).toBe("הרבה יותר קר מאתמול");
  });
});

describe("rain next 10.6", () => {
  it("finds contiguous window within 12h", () => {
    const hs = day("2026-12-07", 8, 20, (hr) => (hr >= 14 && hr < 16 ? { rain: 0.5, rainProb: 60 } : {}));
    const r = rainNext(hs, new Date("2026-12-07T08:00:00+02:00"));
    expect(r && new Date(r.from).toISOString()).toBe("2026-12-07T12:00:00.000Z");
    expect(r?.to).toBe("2026-12-07T14:00:00.000Z");
  });
  it("null when dry", () => expect(rainNext(day("2026-12-07"), new Date("2026-12-07T08:00:00+02:00"))).toBeNull());
});

describe("windows 10.5", () => {
  it("walk window avoids rain", () => {
    const hs = day("2026-12-07", 6, 21, (hr) => (hr >= 12 ? { rainProb: 70, rain: 1 } : {}));
    expect(activityWindows(hs, "walk", "2026-12-07")[0]).toMatchObject({ from: "06:00", to: "12:00" });
  });
});

describe("trends 10.7", () => {
  it("warming", () => {
    const mk = (date: string, max: number) => ({ date, min: 5, max, feelMin: 3, feelMax: max, rainSum: 0, rainProb: 0, windMax: 10, uvMax: 3, code: "clear" as const });
    expect(trends([mk("a", 14), mk("b", 15), mk("c", 21)])[0]).toMatchObject({ type: "warming", from: 14, to: 21 });
  });
});

describe("shabbat 13", () => {
  const w = closedWindows(new Date("2026-12-01"), new Date("2026-12-31"));
  it("finds friday→saturday windows", () => {
    expect(w.length).toBeGreaterThanOrEqual(4);
    for (const x of w) {
      const from = new Date(x.from), to = new Date(x.to);
      expect(from.getUTCDay()).toBe(5);
      expect(to.getUTCDay()).toBe(6);
      expect(to.getTime() - from.getTime()).toBeGreaterThan(24 * 3600_000);
    }
  });
  it("isClosed on shabbat noon, open on sunday", () => {
    expect(isClosed(new Date("2026-12-12T10:00:00Z"), w)).not.toBeNull();
    expect(isClosed(new Date("2026-12-13T10:00:00Z"), w)).toBeNull();
  });
});
