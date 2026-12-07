import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { levelOf, parseAlerts, untilOf } from "./alerts.js";

const xml = readFileSync(join(__dirname, "../test/ims-alerts.sample.xml"), "utf8");

describe("IMS alerts RSS", () => {
  it("keeps the official text verbatim and extracts level + validity", () => {
    const a = parseAlerts(xml, new Date("2026-12-07T20:00:00Z"));
    expect(a.length).toBe(5);
    expect(a[0]!.level).toBe("red"); // החמורה קודם
    expect(a[0]!.text).toContain("אזהרה אדומה על ים גבוה ומסוכן לרחצה");
    expect(a[0]!.until).toBe("2026-12-08T08:00:00.000Z"); // 08/12 ב-10 שעון ישראל
  });
  it("drops expired alerts", () => {
    const a = parseAlerts(xml, new Date("2026-12-08T09:00:00Z"));
    expect(a.every((x) => !x.until || Date.parse(x.until) > Date.parse("2026-12-08T09:00:00Z"))).toBe(true);
    expect(a.length).toBe(0);
  });
  it("levels and dates", () => {
    expect(levelOf("אזהרה כתומה על")).toBe("orange");
    expect(levelOf("הודעה")).toBe(null);
    expect(untilOf("מ-31/12 ב-22 עד 01/01 ב-02", new Date("2026-12-31T18:00:00Z"))).toBe("2027-01-01T00:00:00.000Z");
  });
});
