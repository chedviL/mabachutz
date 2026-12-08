/** ניסוח מועדים: שעות הלילה שייכות לערב שלפניהן */
import { describe, expect, it } from "vitest";
import { ilToDate } from "@mabachutz/core";
import { atWhen } from "../src/changes.js";

const at = (date: string, h: number) => ilToDate(date, h).toISOString();
const THU = "2026-12-10";

describe("atWhen", () => {
  it("שעות יום – לפי היום", () => {
    expect(atWhen(at("2026-12-10", 15), THU)).toBe("היום מ-15:00");
    expect(atWhen(at("2026-12-11", 7), THU)).toBe("מחר מ-07:00");
    expect(atWhen(at("2026-12-12", 9), THU)).toBe("ביום שבת מ-09:00");
  });
  it("לילה – לפי הערב שלפניו", () => {
    expect(atWhen(at("2026-12-11", 2), THU)).toBe("הלילה מ-02:00");
    expect(atWhen(at("2026-12-12", 1), THU)).toBe("בליל שבת מ-01:00");
    expect(atWhen(at("2026-12-12", 1), "2026-12-09")).toBe("בליל שבת מ-01:00");
    expect(atWhen(at("2026-12-14", 3), THU)).toBe("בלילה שבין ראשון לשני, מ-03:00");
    expect(atWhen(at("2026-12-11", 21), THU)).toBe("בליל שבת מ-21:00");
    expect(atWhen(at("2026-12-11", 19), THU)).toBe("מחר מ-19:00");
  });
});
