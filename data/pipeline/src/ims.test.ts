import { expect, it } from "vitest";
import { parseLatest } from "./ims.js";

it("parses IMS latest, drops invalid channels, converts wind", () => {
  const o = parseLatest(
    { stationId: 23, name: "JERUSALEM CENTRE", active: true, location: { latitude: 31.78, longitude: 35.22 } },
    { data: [{ datetime: "2026-12-07T10:10:00+02:00", channels: [
      { name: "TD", value: 9.4, status: 1, valid: true },
      { name: "RH", value: 71, status: 1, valid: true },
      { name: "WS", value: 5, status: 1, valid: true },
      { name: "Rain", value: 0.3, status: 2, valid: false },
    ] }] },
  )!;
  expect(o.t).toBe(9.4);
  expect(o.wind).toBe(18);
  expect(o.rain).toBeNull();
  expect(o.at).toBe("2026-12-07T08:10:00.000Z");
});
