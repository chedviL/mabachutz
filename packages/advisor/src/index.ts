import { type AdvisorResponse, type AskRequest, type Block, type Place, ilParts, isClosed, type ClosedWindow } from "@mabachutz/core";
import { detectIntent, type Intent } from "./intents.js";
import { hasWord, norm } from "./hebrew.js";
import { findPlaces } from "./places.js";
import { systemPrompt } from "./prompt.js";
import { type AIProvider, QuotaError, type Turn } from "./provider.js";
import { type LocalStore, alertsFor, localAnswer } from "./local.js";
import { OUT_OF_SCOPE } from "./templates.js";
import { TOOL_DEFS, Tools, sourcesUsed } from "./tools.js";
import { validateAnswer } from "./validate.js";
import { isWeekSpan, parseWhen, type When } from "./when.js";

export * from "./provider.js";
export * from "./hebrew.js";
export * from "./intents.js";
export * from "./places.js";
export * from "./when.js";
export { localAnswer, alertsFor, dayPhrase, sunsetAt, nearestObs, type LocalStore } from "./local.js";
export * from "./validate.js";
export { Tools, Ledger, TOOL_DEFS, type DataStore, type ToolDef } from "./tools.js";
export { FactBook } from "./v2/book.js";
export { buildBrief, type Brief, type BriefInput } from "./v2/brief.js";
export { ToolsV2, TOOL_DEFS_V2 } from "./v2/tools.js";
export type { StoreV2 } from "./v2/store.js";

const MAX_ROUNDS = 4;

export type AskDeps = { store: LocalStore; ai: AIProvider | null; closed: ClosedWindow[]; timeoutMs?: number };

const toCtxPlace = (p: Place) => ({ cell: p.cell, name: p.name, lat: p.lat, lon: p.lon, id: p.id });

/** הלב: POST /ask (spec 17.3 → 17.4) */
export async function ask(req: AskRequest, deps: AskDeps): Promise<AdvisorResponse> {
  const { store } = deps;
  const now = store.now;
  if (isClosed(now, deps.closed)) return { blocks: [{ type: "headline", text: "האתר אינו פעיל בשבת ובחג." }], actions: [], intent: "closed", fallback: true, closed: true };

  const lastUser = [...req.history].reverse().find((h) => h.role === "user")?.text ?? "";
  let intent: Intent = detectIntent(req.q);
  const isFollowup = req.history.length > 0 && /^\s*(ו|ומה|ואם|ומתי|ואיך|ופה|ושם)/.test(req.q);
  if (intent === "out_of_scope" && isFollowup) intent = detectIntent(lastUser);
  // ---- מקום (5.6): מהשאלה ← מההקשר ← הבהרה ----
  const matches = findPlaces(req.q, store.places);
  // שם מקום או ביטוי זמן בלי מילת מפתח ("ירושלים מחר") – זו שאלת תחזית, לא מחוץ לתחום
  // תשובה קצרה לשאלה קודמת ("בירושלים", "ומחר?") – ממשיכים את אותה שאלה
  const shortReply = req.history.length > 0 && norm(req.q).split(" ").length <= 3 && (intent === "out_of_scope" || intent === "forecast")
    && (matches.length > 0 || !!parseWhen(req.q, now, null) || isWeekSpan(req.q) || /^\s*ו/.test(req.q));
  const lastIntent: Intent = lastUser ? detectIntent(lastUser) : "out_of_scope";
  if (shortReply && lastIntent !== "out_of_scope") intent = lastIntent;
  // "מתי אני יכולה?" אחרי שאלה על פעילות (צילומים, טיול...) – ממשיכים את אותה פעילות
  if (lastIntent === "activity" && (intent === "forecast" || intent === "out_of_scope") && hasWord(norm(req.q), ["מתי", "איזה יום", "באיזה יום", "אפשר", "יכול", "יכולה", "יכולים"])) intent = "activity";
  if (intent === "out_of_scope" && (matches.length || parseWhen(req.q, now, null))) intent = "forecast";
  // "ומה שם?" אחרי "איפה הכי..." – על המקום שבהקשר
  if (intent === "where" && isFollowup && hasWord(norm(req.q), ["שם", "פה", "כאן"])) intent = "forecast";
  if (intent === "out_of_scope" && !isFollowup) return { blocks: OUT_OF_SCOPE, actions: [], intent, fallback: false };
  const amb = matches.find((m) => "ambiguous" in m);
  const chosen = amb && "ambiguous" in amb && req.context.place ? amb.ambiguous.find((p) => p.cell === req.context.place!.cell) : undefined;
  if (chosen) matches.splice(matches.indexOf(amb!), 1, { place: chosen });
  else if (amb && "ambiguous" in amb) {
    return {
      blocks: [{ type: "clarify", text: `לאיזה ${amb.text} הכוונה?`, options: amb.ambiguous.map((p) => ({ label: p.name, value: p.id })) }],
      actions: [], intent, fallback: false,
    };
  }
  const named = matches.flatMap((m) => ("place" in m ? [m.place] : []));
  const ctxPlace = req.context.place
    ? store.places.find((p) => p.cell === req.context.place!.cell && p.name === req.context.place!.name) ??
      { id: `pt_${req.context.place.cell}`, name: req.context.place.name, alt: [], lat: req.context.place.lat, lon: req.context.place.lon, kind: "neighborhood" as const, cell: req.context.place.cell }
    : null;
  const mainPlace = named[0] ?? ctxPlace;
  if (!mainPlace && intent !== "where") {
    return {
      blocks: [{ type: "clarify", text: "איפה אתם?", options: [{ label: "📍 המיקום שלי", value: "__geo" }, { label: "הקלדת ישוב", value: "__type" }] }],
      actions: [], intent, fallback: false,
    };
  }

  // ---- זמן ----
  const ctxWhen: When | null = req.context.time ? { from: req.context.time.from, to: req.context.time.to, label: "" } : null;
  // "מה ללבוש באותו יום?" – הזמן שבהקשר
  const sameTime = hasWord(norm(req.q), ["באותו יום", "באותו זמן", "באותה שעה", "ביום הזה"]);
  // "ומה צפוי בשבוע הקרוב?" – טווח של ימים; לא יורשים את הזמן של התשובה הקודמת
  const when = parseWhen(req.q, now, ctxWhen) ?? ((isFollowup || sameTime) && !isWeekSpan(req.q) ? ctxWhen : null);

  const tools = new Tools(store, req.profile);
  if (ctxPlace) tools.usedPlaces.set(ctxPlace.id, ctxPlace);
  for (const p of named) tools.usedPlaces.set(p.id, p);

  const allowed = numbersIn(req.q);
  const results: Record<string, any> = {};
  const runTool = async (name: string, args: Record<string, any>) => { const r = await tools.run(name, args); results[name] = r; return r; };

  // ---- AI ----
  let answer: { blocks: Block[]; actions: unknown[] } | null = null;
  let fallback = false;
  if (deps.ai) {
    try {
      answer = await withTimeout(runAI(), deps.timeoutMs ?? 12_000);
    } catch (e) {
      console.warn("advisor AI failed:", (e as Error).message);
      if (e instanceof QuotaError) fallback = true;
    }
  }

  async function runAI() {
    const ai = deps.ai!;
    const ctxDesc = [
      mainPlace ? `מקום: ${mainPlace.name} (id=${mainPlace.id})` : "אין מקום",
      named.length > 1 ? `מקומות נוספים בשאלה: ${named.slice(1).map((p) => `${p.name} (id=${p.id})`).join(", ")}` : "",
      when ? `זמן: ${when.label || ""} ${when.from}${when.to ? ` עד ${when.to}` : ""}` : "זמן: עכשיו",
      req.context.layer ? `שכבה: ${req.context.layer}` : "",
    ].filter(Boolean).join(" · ");
    const prof = [req.profile.cold === "sensitive" ? "קר להם בקלות" : req.profile.cold === "warm" ? "חם להם בקלות" : "", req.profile.kids ? "יש ילדים" : ""].filter(Boolean).join(", ") || "אין";
    const nowP = ilParts(now);
    const sys = systemPrompt({ nowLabel: `${String(nowP.hour).padStart(2, "0")}:${String(nowP.minute).padStart(2, "0")}`, today: nowP.date, context: ctxDesc, profile: prof, summary: req.summary });
    const turns: Turn[] = [];
    for (const h of req.history.slice(-8)) turns.push(h.role === "user" ? { role: "user", text: h.text } : { role: "model", text: h.text });
    turns.push({ role: "user", text: req.q });

    for (let round = 0; round < MAX_ROUNDS; round++) {
      const reply = await ai.generate(sys, turns, TOOL_DEFS, { json: true });
      if (reply.calls?.length) {
        turns.push({ role: "model", calls: reply.calls });
        const rs = [];
        for (const c of reply.calls) rs.push({ name: c.name, result: await runTool(c.name, c.args as Record<string, any>) });
        turns.push({ role: "tool", results: rs });
        continue;
      }
      const parsed = parseJson(reply.text ?? "");
      if (!parsed) throw new Error("bad JSON from model");
      const blocks: Block[] = [{ type: "headline", text: String(parsed.headline ?? "") }];
      if (parsed.text) blocks.push({ type: "text", text: String(parsed.text) });
      const v = validateAnswer(blocks, Array.isArray(parsed.actions) ? parsed.actions : [], tools.ledger, allowed);
      if (!v.ok) {
        if (round + 1 < MAX_ROUNDS && !(turns.at(-1) as any)?.retry) {
          turns.push({ role: "model", text: reply.text ?? "" });
          turns.push({ role: "user", text: `התשובה נפסלה: ${v.problems.join("; ")}. נסחו שוב, רק עם מספרים מתוצאות הכלים. JSON בלבד.` });
          (turns.at(-1) as any).retry = true;
          continue;
        }
        throw new Error(`validation: ${v.problems.join("; ")}`);
      }
      const fu = Array.isArray(parsed.followups) ? parsed.followups.slice(0, 2).map(String) : [];
      return { blocks: [...v.blocks, ...(fu.length ? [{ type: "followups" as const, items: fu }] : [])], actions: v.actions };
    }
    throw new Error("too many rounds");
  }

  // ---- נפילה ליועץ הדטרמיניסטי (9.8 / 9.12) ----
  let localTime: { from: string; to?: string } | undefined;
  if (!answer) {
    fallback = true;
    const loc = await localAnswer({ q: req.q, intent, place: mainPlace, named, ctxPlace, when, prev: lastIntent === "activity" ? lastUser : undefined, profile: req.profile, store });
    for (const n of loc.ran) tools.ran.add(n);
    localTime = loc.time;
    const blocks = [...loc.blocks];
    if (loc.chart) {
      const at = blocks.findIndex((x) => x.type === "text");
      blocks.splice(at >= 0 ? at + 1 : blocks.length, 0, { type: "hourly_chart", ...loc.chart });
    }
    answer = { blocks, actions: loc.actions };
  } else {
    // אזהרה רשמית בתוקף לאזור – השרת מוסיף גם אם ה-AI לא הוסיף (9.8.5)
    const al = alertsFor(mainPlace, store.meta.alerts, now).slice(0, 2);
    if (al.length) answer.blocks.unshift(...al.map((x) => ({ type: "alert" as const, title: x.title, text: x.text, level: x.level, url: x.url })));
  }

  const blocks = [...answer.blocks];
  const usedHourly = tools.hourlyAsked;
  if (usedHourly && when?.to && !blocks.some((x) => x.type === "hourly_chart")) blocks.splice(1, 0, { type: "hourly_chart", cell: usedHourly.cell, from: usedHourly.from, to: usedHourly.to });
  const sources = sourcesUsed(tools.ran, store.meta.sources, now);
  if (sources.length) blocks.push({ type: "sources", items: sources });

  const newPlace = named[0] && named[0].cell !== req.context.place?.cell ? toCtxPlace(named[0]) : null;
  let actions = answer.actions as AdvisorResponse["actions"];
  // השרת מבטיח את הבסיס של 8.6 גם אם ה-AI שכח: מקום חדש ← fly_to, זמן חדש ← set_time
  if (newPlace && !actions.some((a) => a.type === "fly_to" || a.type === "fit" || a.type === "compare") && named.length === 1) actions = [{ type: "fly_to", place: newPlace.id }, ...actions];
  if (when && parseWhen(req.q, now, ctxWhen) && !actions.some((a) => a.type === "set_time")) actions = [...actions, { type: "set_time", from: when.from, ...(when.to ? { to: when.to } : {}) }];

  return {
    blocks, actions, intent, fallback, run: store.meta.run,
    place: newPlace ? { cell: newPlace.cell, name: newPlace.name, lat: newPlace.lat, lon: newPlace.lon } : null,
    // טווח מפורש מהשאלה קודם; נקודת זמן ("מעכשיו") – הטווח שהתשובה חישבה בפועל, אם יש
    ...(when?.to ? { time: { from: when.from, to: when.to } } : localTime ? { time: localTime } : when ? { time: { from: when.from } } : {}),
  } as AdvisorResponse;
}

function numbersIn(s: string): number[] {
  return [...s.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
}

function parseJson(t: string): Record<string, any> | null {
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
}
