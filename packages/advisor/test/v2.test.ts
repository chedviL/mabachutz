/** שלב A: עובדות, תמונת מצב, כלים v2, מקורות – על עולם בדיקה שנוצר בזיכרון (בלי רשת ובלי data/out) */
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { AskRequest, Cell } from "@mabachutz/core";
import { generateWorld, loadSources, WORLDS } from "@mabachutz/pipeline/worlds";
import { FactBook, type StoreV2, ToolsV2, ask, buildBrief } from "../src/index.js";

const ROOT = join(__dirname, "../../..");

async function worldStore(id: string): Promise<StoreV2 & { meta: { closed: never[] } }> {
  const w = generateWorld(WORLDS.find((x) => x.id === id)!, await loadSources(ROOT));
  const cells = new Map(w.cells.map((c) => [c.id, c]));
  const prev = new Map((w.prev ?? []).map((c) => [c.id, c]));
  return {
    now: w.now, places: w.places, meta: { ...w.meta, closed: [] as never[] },
    getCell: async (id) => cells.get(id) ?? null, getPrevCell: async (id) => prev.get(id) ?? null,
    obs: async () => w.obs ?? [], scan: async () => w.scan,
  };
}

let rainy: Awaited<ReturnType<typeof worldStore>>, pleasant: Awaited<ReturnType<typeof worldStore>>;
beforeAll(async () => { rainy = await worldStore("rainy-winter"); pleasant = await worldStore("pleasant"); }, 60_000);
const jlm = () => rainy.places.find((p) => p.id === "jerusalem")!;

describe("brief (17.4)", () => {
  it("three layers, compact, every line has an id", async () => {
    const b = await buildBrief(rainy, { place: jlm() });
    expect(b.text).toContain("## עכשיו");
    expect(b.text).toContain("## מדידה בפועל");
    expect(b.text).toContain("## מה בולט");
    expect(b.text.length).toBeLessThan(5000);
    for (const line of b.text.split("\n").filter((l) => /^[fds]\d/.test(l))) expect(b.book.get(line.split(" ")[0]!)).toBeTruthy();
  });
  it("reacts to the world: rain decision differs between worlds", async () => {
    const r = await buildBrief(rainy, { place: jlm() });
    const p = await buildBrief(pleasant, { place: pleasant.places.find((x) => x.id === "jerusalem")! });
    const umb = (b: typeof r) => [...b.book.decisions.values()].find((d) => d.type === "umbrella")!.value;
    expect(umb(r)).toBe("yes");
    expect(umb(p)).toBe("no");
  });
  it("observation fact is kind=observation from ims, forecast facts are forecast", async () => {
    const b = await buildBrief(rainy, { place: jlm() });
    const obs = [...b.book.facts.values()].filter((f) => f.kind === "observation");
    expect(obs.length).toBeGreaterThan(0);
    expect(obs.every((f) => f.source === "ims")).toBe(true);
  });
});

describe("sources only for what was used (IMS bug)", () => {
  it("FactBook.sourcesFor lists ims only when an observation fact is used", async () => {
    const b = await buildBrief(rainy, { place: jlm() });
    const fc = [...b.book.facts.values()].find((f) => f.kind === "forecast")!;
    expect(b.book.sourcesFor([fc.id]).map((s) => s.id)).toEqual(["open-meteo"]);
    const ob = [...b.book.facts.values()].find((f) => f.kind === "observation")!;
    expect(b.book.sourcesFor([ob.id]).map((s) => s.id)).toContain("ims");
  });
  it("legacy ask does not show IMS when no observation was used", async () => {
    const req: AskRequest = { q: "מה ללבוש מחר בירושלים?", context: { place: null, compare: [], time: null, layer: null }, history: [], summary: "", profile: {} };
    const res = await ask(req, { store: rainy, ai: null, closed: [] });
    const src = res.blocks.find((b) => b.type === "sources");
    expect(src && "items" in src ? src.items.map((s) => s.id) : []).not.toContain("ims");
    expect(res.run).toBe(rainy.meta.run);
  });
});

describe("tools v2", () => {
  const tools = (s: StoreV2) => { const book = new FactBook(s.now); return { book, t: new ToolsV2(s, book, {}) }; };
  it("activity: unknown activity maps to a profile with low confidence when general", async () => {
    const { book, t } = tools(pleasant);
    const from = pleasant.now.toISOString(), to = new Date(pleasant.now.getTime() + 6 * 3600_000).toISOString();
    const r = await t.run("advice", { place: "tel-aviv", from, to, kind: "activity", activity: "לטוס עפיפון" });
    expect("lines" in r && r.lines).toContain("כללי");
    expect([...book.decisions.values()].find((d) => d.type === "comfort")!.confidence).toBe("low");
    await t.run("advice", { place: "tel-aviv", from, to, kind: "activity", activity: "אירוע בחצר" });
    expect([...book.decisions.values()].filter((d) => d.type === "comfort").at(-1)!.confidence).not.toBe("low");
  });
  it("compare places and times give computed conclusions", async () => {
    const { book, t } = tools(pleasant);
    const d = (h: number) => new Date(pleasant.now.getTime() + h * 3600_000).toISOString();
    await t.run("compare", { places: ["jerusalem", "beit-shemesh"], windows: [{ from: d(24), to: d(30) }] });
    await t.run("compare", { places: ["jerusalem"], windows: [{ from: d(0), to: d(6) }, { from: d(24), to: d(30) }] });
    expect([...book.decisions.values()].filter((x) => x.type === "best_place").length).toBe(2);
  });
  it("scan_country ranks regions; changes reads previous run", async () => {
    const { book, t } = tools(rainy);
    const r = await t.run("scan_country", { from: rainy.now.toISOString(), to: new Date(rainy.now.getTime() + 6 * 3600_000).toISOString(), want: "rain" });
    expect("lines" in r && r.lines).toContain("דירוג");
    const c = await t.run("changes", { place: "jerusalem" });
    expect("lines" in c).toBe(true);
    expect(book.facts.size).toBeGreaterThan(0);
  });
  it("go_or_wait in rain says wait or go with a reason", async () => {
    const { book, t } = tools(rainy);
    await t.run("advice", { place: "jerusalem", from: rainy.now.toISOString(), to: rainy.now.toISOString(), kind: "go_or_wait" });
    expect([...book.decisions.values()].some((d) => d.type === "go_or_wait")).toBe(true);
  });
  it("unknown place → error, not a crash", async () => {
    const { t } = tools(rainy);
    expect(await t.run("weather", { place: "atlantis", from: rainy.now.toISOString(), to: rainy.now.toISOString() })).toHaveProperty("error");
  });
});

describe("worlds are consistent", () => {
  it("cells pass the contract and yesterday exists", async () => {
    const c = (await rainy.getCell(jlm().cell)) as Cell;
    expect(c.hourly.length).toBeGreaterThan(90);
    expect(c.yesterday).not.toBeNull();
  });
});
