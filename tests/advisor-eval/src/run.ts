/**
 * מריץ הניסוי (advisor-design 12, 17.10).
 *   npm run eval -- --arm baseline --mode off|live|replay [--worlds a,b] [--cases d01,o02] [--delay 4000]
 * off = בלי AI (תבניות) · live = Gemini אמיתי + הקלטה · replay = מההקלטה, בלי מכסה.
 * פלט: tests/advisor-eval/runs/{stamp}-{arm}-{mode}.json + .md
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type AdvisorResponse, type AskRequest, type Cell, addDays, ilParts } from "@mabachutz/core";
import { GeminiProvider, ask, findPlaces } from "@mabachutz/advisor";
import { fileStore } from "@mabachutz/core/node-env/file-store";
import { geminiKeys, loadEnv } from "@mabachutz/core/node-env";
import { WORLDS } from "@mabachutz/pipeline/worlds";
import { auditText, type NumCheck } from "./audit.js";
import { CASES, type Expect, caseRuns } from "./cases.js";
import { EvalProvider } from "./provider.js";
import { polarity, truthOf, type Verdict } from "./truth.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const RUNS = join(ROOT, "tests/advisor-eval/runs");
loadEnv(ROOT);

const arg = (k: string, d = "") => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] ?? d : d; };
const armId = arg("arm", "baseline");
const mode = arg("mode", "off") as "off" | "live" | "replay";
const worldsF = arg("worlds").split(",").filter(Boolean);
const casesF = arg("cases").split(",").filter(Boolean);
const delay = Number(arg("delay", mode === "live" ? "4000" : "0"));

/** גרסאות הניסוי. baseline = היועץ הנוכחי; A–D יתווספו בשלב B2 */
type Arm = (req: AskRequest, deps: Parameters<typeof ask>[1]) => Promise<AdvisorResponse>;
const ARMS: Record<string, Arm> = { baseline: (req, deps) => ask(req, deps) };
const arm = ARMS[armId];
if (!arm) throw new Error(`אין גרסה ${armId}. קיימות: ${Object.keys(ARMS).join(", ")}`);

mkdirSync(RUNS, { recursive: true });
const keys = geminiKeys();
if (mode === "live" && !keys.length) throw new Error("live דורש מפתח Gemini ב-.env");
const provider = mode === "off" ? null : new EvalProvider(mode === "live" ? new GeminiProvider(keys) : null, join(RUNS, `tape-${armId}.json`), mode);

type Row = {
  case: string; group: string; world: string; turn: number; q: string; tap?: string | undefined;
  ms: number; calls: number; fallback: boolean; intent: string;
  headline: string; text: string; blocks: string[]; actions: string[]; place: string | null; time: { from: string; to?: string | undefined } | null;
  checks: Record<string, boolean | null>; truth: { expected: Verdict | null; got: Verdict | null } | null; audit: NumCheck[];
};
const rows: Row[] = [];

const runs = caseRuns(CASES.filter((c) => !casesF.length || casesF.includes(c.id))).filter((r) => !worldsF.length || worldsF.includes(r.world));
console.log(`גרסה ${armId} · מצב ${mode} · ${runs.length} ריצות`);

for (const { c, world } of runs) {
  const def = WORLDS.find((w) => w.id === world)!;
  const store = await fileStore(join(ROOT, "data/worlds", world, "v1"), { now: new Date(def.clock) });
  const homeId = c.home === undefined ? "jerusalem" : c.home;
  const home = homeId ? store.places.find((p) => p.id === homeId)! : null;
  // מצב הלקוח המדומה – כמו ב-apps/web/src/lib/advisor.ts
  let place = home ? { cell: home.cell, name: home.name, lat: home.lat, lon: home.lon } : null;
  let askTime: { from: string; to?: string | undefined } | null = null;
  const history: AskRequest["history"] = [];

  for (const [ti, t] of c.turns.entries()) {
    if (t.tap) { const p = store.places.find((x) => x.id === t.tap)!; place = { cell: p.cell, name: p.name, lat: p.lat, lon: p.lon }; }
    const req: AskRequest = { q: t.q, context: { place, compare: [], time: askTime, layer: null }, history: [...history], summary: "", profile: {}, run: store.meta.run };
    provider?.begin(`${c.id}|${world}|${ti}`);
    const t0 = Date.now();
    let res: AdvisorResponse;
    try { res = await arm(req, { store, ai: provider, closed: store.meta.closed }); }
    catch (e) { res = { blocks: [{ type: "headline", text: `[שגיאה: ${(e as Error).message}]` }], actions: [], intent: "error", fallback: true }; }
    const ms = Date.now() - t0;

    const headline = res.blocks.find((b) => b.type === "headline" || b.type === "clarify");
    const hText = headline && "text" in headline ? headline.text : "";
    const body = res.blocks.filter((b) => b.type === "text").map((b) => ("text" in b ? b.text : "")).join(" ");
    if (res.place) place = res.place;
    if (res.time) askTime = res.time;
    history.push({ role: "user", text: t.q }, { role: "advisor", text: hText.slice(0, 600) });

    // ---- בדיקות ----
    const e: Expect = t.expect ?? {};
    const placeId = place ? store.places.find((p) => p.cell === place!.cell && p.name === place!.name)?.id ?? null : null;
    const clarify = res.blocks.some((b) => b.type === "clarify");
    const checks: Record<string, boolean | null> = {
      place: e.place === undefined ? null : e.place === null ? !res.place && !clarify : placeId === e.place && !clarify,
      time: timeOk(e, res.time ?? askTime, store.now),
      clarify: e.clarify === undefined ? (clarify ? false : null) : clarify === e.clarify,
      outOfScope: e.outOfScope === undefined ? null : (res.intent === "out_of_scope") === e.outOfScope,
      falseRefusal: e.outOfScope ? null : res.intent !== "out_of_scope",
      map: e.map === undefined ? null : res.actions.length > 0 === e.map,
      short: hText.split(/\s+/).filter(Boolean).length <= (e.maxHeadlineWords ?? 16),
    };
    let truth: Row["truth"] = null;
    if (e.truth && placeId) {
      const expected = await truthOf(e.truth, store, placeId);
      truth = { expected, got: polarity(`${hText} ${body}`, e.truth) };
    }
    // ---- דיוק אמיתי ----
    const named = findPlaces(t.q, store.places).flatMap((m) => ("place" in m ? [m.place] : []));
    const cellIds = [...new Set([...(place ? [place.cell] : []), ...named.map((p) => p.cell)])];
    const cells = (await Promise.all(cellIds.map((id) => store.getCell(id)))).filter((x): x is Cell => !!x);
    const tw = res.time ?? askTime;
    const from = tw ? Date.parse(tw.from) : store.now.getTime() - 3600_000;
    const to = tw?.to ? Date.parse(tw.to) : tw ? from + 3600_000 : store.now.getTime() + 36 * 3600_000;
    const all = (await Promise.all(store.meta.cells.slice(0, 400).map((id) => store.getCell(id)))).filter((x): x is Cell => !!x);
    const audit = clarify ? [] : auditText(`${hText} ${body}`, { cells, obs: (await store.obs!()).filter((o) => cells.some((cc) => Math.abs(cc.lat - o.lat) < 0.1 && Math.abs(cc.lon - o.lon) < 0.1)), from, to },
      { cells: all, from: store.now.getTime() - 26 * 3600_000, to: store.now.getTime() + 72 * 3600_000 }, [...t.q.matchAll(/\d+/g)].map((m) => Number(m[0])));

    rows.push({
      case: c.id, group: c.group, world, turn: ti, q: t.q, tap: t.tap, ms, calls: provider?.calls ?? 0, fallback: res.fallback, intent: res.intent,
      headline: hText, text: body, blocks: res.blocks.map((b) => b.type), actions: res.actions.map((a) => a.type),
      place: placeId, time: res.time ?? null, checks, truth, audit,
    });
    process.stdout.write(audit.some((x) => x.status === "unbacked") ? "!" : res.fallback ? "f" : ".");
    if (delay) await new Promise((r) => setTimeout(r, delay));
  }
}
provider?.save();
console.log();

function timeOk(e: Expect, t: { from: string; to?: string | undefined } | null, now: Date): boolean | null {
  if (e.day === undefined && e.fromHour === undefined && e.toHour === undefined) return null;
  if (!t) return e.day === 0 && e.fromHour === undefined; // בלי זמן = עכשיו
  const a = ilParts(new Date(t.from)), today = ilParts(now).date;
  const day = [0, 1, 2, 3, 4, 5, 6].find((d) => addDays(today, d) === a.date) ?? -1;
  if (e.day !== undefined && day !== e.day) return false;
  if (e.fromHour !== undefined && Math.abs(a.hour - e.fromHour) > 1) return false;
  if (e.toHour !== undefined && (!t.to || Math.abs(ilParts(new Date(t.to)).hour - e.toHour) > 1)) return false;
  return true;
}

// ---------- סיכום ----------
const pct = (xs: (boolean | null)[]) => { const v = xs.filter((x): x is boolean => x !== null); return v.length ? `${Math.round((100 * v.filter(Boolean).length) / v.length)}% (${v.filter(Boolean).length}/${v.length})` : "—"; };
const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)]! : 0; };
const p95 = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * 0.95))]! : 0; };
const nums = rows.flatMap((r) => r.audit);
const truthRows = rows.filter((r) => r.truth?.expected && r.truth.expected !== "mixed");
const lines = [
  `# ניסוי: ${armId} · ${mode} · ${new Date().toISOString().slice(0, 16)}`,
  "",
  `| מדד | תוצאה |`, `|---|---|`,
  `| תורות | ${rows.length} |`,
  `| הבנת מקום | ${pct(rows.map((r) => r.checks.place ?? null))} |`,
  `| הבנת זמן | ${pct(rows.map((r) => r.checks.time ?? null))} |`,
  `| הבהרה נכונה | ${pct(rows.map((r) => r.checks.clarify ?? null))} |`,
  `| זיהוי מחוץ לתחום | ${pct(rows.map((r) => r.checks.outOfScope ?? null))} |`,
  `| **סירוב שגוי** (שאלת מזג אוויר שנדחתה) | ${rows.filter((r) => r.checks.falseRefusal === false).length} |`,
  `| תגובת מפה כמצופה | ${pct(rows.map((r) => r.checks.map ?? null))} |`,
  `| כותרת קצרה | ${pct(rows.map((r) => r.checks.short ?? null))} |`,
  `| התאמה לאמת מהעולם (קוטביות, גס) | ${pct(truthRows.map((r) => (r.truth!.got === null ? null : r.truth!.got === r.truth!.expected)))} · לא זוהתה קוטביות: ${truthRows.filter((r) => r.truth!.got === null).length} |`,
  `| מספרים: ok / loose / unbacked | ${nums.filter((x) => x.status === "ok").length} / ${nums.filter((x) => x.status === "loose").length} / ${nums.filter((x) => x.status === "unbacked").length} |`,
  `| נפילה לתבנית | ${pct(rows.map((r) => r.fallback))} |`,
  `| זמן: חציון / p95 | ${med(rows.map((r) => r.ms))}ms / ${p95(rows.map((r) => r.ms))}ms |`,
  `| קריאות AI לתור (ממוצע) | ${(rows.reduce((s, r) => s + r.calls, 0) / Math.max(1, rows.length)).toFixed(2)} |`,
  "",
  "## אותה שאלה, עולמות שונים (האם התשובה מגיבה לנתונים?)",
  "",
];
for (const c of CASES.filter((x) => x.worlds.length > 1)) {
  const rs = rows.filter((r) => r.case === c.id && r.turn === 0);
  if (rs.length < 2) continue;
  const same = new Set(rs.map((r) => r.headline)).size === 1;
  lines.push(`**${c.id} – ${c.turns[0]!.q}**${same ? " ⚠️ אותה כותרת בכל העולמות" : ""}`);
  for (const r of rs) lines.push(`- ${r.world}: ${r.headline}${r.truth?.expected ? ` _(אמת: ${r.truth.expected}, זוהה: ${r.truth.got ?? "?"})_` : ""}`);
  lines.push("");
}
lines.push("## כל התשובות", "", "| מקרה | עולם | שאלה | כותרת | בדיקות שנכשלו | מספרים בעייתיים |", "|---|---|---|---|---|---|");
for (const r of rows) {
  const fails = Object.entries(r.checks).filter(([, v]) => v === false).map(([k]) => k).join(", ");
  const badN = r.audit.filter((x) => x.status !== "ok").map((x) => `${x.n}${x.unit}(${x.status})`).join(" ");
  lines.push(`| ${r.case}.${r.turn} | ${r.world} | ${r.q} | ${r.headline.replace(/\|/g, "/")} | ${fails} | ${badN} |`);
}
const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 16);
const base = join(RUNS, `${stamp}-${armId}-${mode}`);
writeFileSync(`${base}.json`, JSON.stringify({ arm: armId, mode, rows }, null, 1));
writeFileSync(`${base}.md`, lines.join("\n"));
console.log(lines.slice(0, 18).join("\n"));
console.log(`\nדוח מלא: ${base}.md`);
