/**
 * הלקוח של היועץ – שיחה אחת, הקשר אחד (spec 5.5).
 * אם הוגדר שרת יועץ (config.json → apiBase) – שואלים אותו (AI + כלים + מאמת).
 * אחרת, או כשהשרת לא זמין – אותו יועץ רץ כאן בדפדפן במצב הכללים (בלי AI) מעל הקבצים הסטטיים.
 * כך תמיד יש תשובה אמיתית מהנתונים, והשאלות לא יוצאות מהמכשיר.
 */
import { ask, type LocalStore } from "@mabachutz/advisor";
import type { AdvisorResponse, AskRequest } from "@mabachutz/core/contracts";
import { cellIdFor } from "@mabachutz/core/geo";
import { runActions } from "../features/map/actions";
import { he } from "../i18n/he";
import { type CtxPlace, deviceId, uid, useApp } from "../state/store";
import { fetchCell, fetchObs, fetchScan, loadStatic, useData } from "./data";
import { lab, labHeaders } from "./lab-flags";
import { reloadForNewVersion } from "./version";

export function profile(): AskRequest["profile"] {
  try { return JSON.parse(localStorage.getItem("mb.profile") ?? "{}"); } catch { return {}; }
}

function localStore(): LocalStore | null {
  const d = useData.getState();
  if (!d.meta || !d.places.length) return null;
  return {
    now: new Date(),
    places: d.places,
    meta: { run: d.meta.run, sources: d.meta.sources, shabbat: d.meta.shabbat, alerts: d.meta.alerts, alertsOk: d.meta.alertsOk, closed: d.meta.closed },
    getCell: fetchCell,
    scan: fetchScan,
    obs: fetchObs,
  };
}

async function askServer(base: string, body: AskRequest): Promise<AdvisorResponse | null> {
  try {
    const r = await fetch(`${base.replace(/\/$/, "")}/ask`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-device": deviceId(), ...labHeaders() },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    return r.ok ? ((await r.json()) as AdvisorResponse) : null;
  } catch { return null; }
}

async function askLocal(body: AskRequest): Promise<AdvisorResponse | null> {
  const store = localStore();
  if (!store) return null;
  try {
    return await ask(body, { store, ai: null, closed: useData.getState().meta?.closed ?? [] });
  } catch (e) {
    console.warn("local advisor failed", e);
    return null;
  }
}

export async function sendQuestion(q: string, opts: { silent?: boolean } = {}): Promise<void> {
  const text = q.trim().slice(0, 300);
  const s = useApp.getState();
  if (!text || s.busy) return;
  // גרסה חדשה באוויר – הקוד שכאן ישן; טוענים מחדש והשאלה נשלחת שוב אחרי הטעינה
  if (!opts.silent && reloadForNewVersion(text)) return;
  const msgs = opts.silent ? s.msgs : [...s.msgs, { id: uid(), role: "user" as const, text }];
  s.set({ msgs, busy: true, draft: "", sheet: s.sheet < 1 ? 1 : s.sheet, notice: null });
  const askedAt = Date.now();

  const history = msgs
    .filter((m) => !m.error && m.text)
    .slice(-17, -1)
    .map((m) => ({ role: m.role, text: m.text.slice(0, 600) }));

  const body: AskRequest = {
    q: text,
    context: {
      place: s.place ? { cell: s.place.cell, name: s.place.name, lat: s.place.lat, lon: s.place.lon } : null,
      compare: s.compare.map((c) => c.name),
      time: s.askTime ?? (s.time ? { from: s.time.from } : null),
      layer: s.layer,
    },
    history,
    summary: "",
    profile: profile(),
    ...(useData.getState().meta?.run ? { run: useData.getState().meta!.run } : {}),
  };

  // שרת (אם הוגדר) ← יועץ מקומי בכללים. בעולם בדיקה (מעבדה) – השרת המקומי של הפיתוח.
  const base = lab.world ? "/api" : useData.getState().config.apiBase;
  let res = base ? await askServer(base, body) : null;
  res ??= await askLocal(body);
  // התשובה צריכה להרגיש שקולה גם כשהיא מיידית
  const wait = 450 - (Date.now() - askedAt);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));

  const after = useApp.getState();
  if (!res) {
    after.set({ busy: false, msgs: [...after.msgs, { id: uid(), role: "advisor", text: he.advisorDown, error: true }] });
    return;
  }
  // התשובה נבנתה על ריצה חדשה יותר ← מרעננים את הקבצים, כדי שהכרטיסים, המפה והתשובה יסכימו
  if (res.run && res.run !== useData.getState().meta?.run) void loadStatic();
  const headline = res.blocks.find((b) => b.type === "headline" || b.type === "clarify");
  const touched = after.mapTouchedAt > askedAt; // המשתמש מנצח (5.3.2)
  const patch: Parameters<typeof after.set>[0] = {
    busy: false,
    msgs: [...after.msgs, { id: uid(), role: "advisor", text: headline && "text" in headline ? headline.text : "", res, heldActions: touched && res.actions.length > 0, q: text }],
  };
  if (res.time) patch.askTime = res.time;
  if (res.place && !touched) {
    const known = useData.getState().places.find((p) => p.cell === res!.place!.cell && p.name === res!.place!.name);
    patch.place = { ...res.place, ...(known ? { id: known.id } : {}) };
  }
  after.set(patch);
  if (!touched) runActions(res.actions);
}

/** תשובה לשאלת הבהרה (5.6.3) */
export function answerClarify(value: string, q: string): void {
  const s = useApp.getState();
  if (value === "__type") { s.set({ searchOpen: true, pendingQ: q }); return; }
  if (value === "__geo") {
    locate().then((p) => { if (p) { useApp.getState().set({ place: p }); void sendQuestion(q, { silent: true }); } });
    return;
  }
  const p = useData.getState().places.find((x) => x.id === value);
  if (p) { s.set({ place: { lat: p.lat, lon: p.lon, name: p.name, cell: p.cell, id: p.id } }); void sendQuestion(q, { silent: true }); }
}

/** המיקום שלי – רק בלחיצה, אף פעם לא לפי IP (5.6) */
export function locate(): Promise<CtxPlace | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lon } = pos.coords;
        let best: { name: string; d: number; id: string } | null = null;
        for (const p of useData.getState().places) {
          const d = Math.hypot((p.lat - lat) * 111, (p.lon - lon) * 94.5);
          if (!best || d < best.d) best = { name: p.name, d, id: p.id };
        }
        resolve({ lat, lon, cell: cellIdFor(lat, lon), name: best && best.d < 3 ? best.name : best && best.d < 15 ? he.near(best.name) : he.pointName, ...(best && best.d < 3 ? { id: best.id } : {}) });
      },
      () => { useApp.getState().set({ notice: "לא הצלחנו לקבל את המיקום. אפשר להקליד ישוב." }); resolve(null); },
      { timeout: 10_000, maximumAge: 600_000 },
    );
  });
}
