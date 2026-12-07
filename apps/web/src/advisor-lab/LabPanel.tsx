/**
 * דף המעבדה (advisor-design 12.1, 17.10): האפליקציה האמיתית על עולם בדיקה, עם תרחישים שמורצים בממשק עצמו –
 * כדי לראות את התשובה המעוצבת, את המפה ואת ההמשך בעיניים של משתמשת רגילה.
 */
import type { AdvisorResponse } from "@mabachutz/core/contracts";
import { useEffect, useState } from "react";
import { he } from "../i18n/he";
import { sendQuestion } from "../lib/advisor";
import { useData } from "../lib/data";
import { labHeaders } from "../lib/lab-flags";
import { type CtxPlace, useApp } from "../state/store";

type WorldInfo = { id: string; label: string; description: string; clock: string };
type Turn = { q: string; tap?: string };
type Case = { id: string; group: string; worlds: string[]; home?: string | null; turns: Turn[] };

const L = he.lab;
const info = () => (window as unknown as { __lab: { world: WorldInfo; worlds: WorldInfo[] } }).__lab;

function placeCtx(id: string): CtxPlace | null {
  const p = useData.getState().places.find((x) => x.id === id);
  return p ? { id: p.id, name: p.name, lat: p.lat, lon: p.lon, cell: p.cell } : null;
}

async function runCase(c: Case, onStep: (i: number) => void): Promise<void> {
  const homeId = c.home === undefined ? "jerusalem" : c.home;
  const home = homeId ? placeCtx(homeId) : null;
  useApp.getState().set({ msgs: [], askTime: null, range: null, compare: [], time: null, place: home, home, playing: null, sheet: 1 });
  for (const [i, t] of c.turns.entries()) {
    onStep(i);
    if (t.tap) { const p = placeCtx(t.tap); if (p) useApp.getState().set({ place: p }); await new Promise((r) => setTimeout(r, 900)); }
    await sendQuestion(t.q);
    await new Promise((r) => setTimeout(r, 2200)); // זמן לראות את המפה מגיבה
  }
  onStep(-1);
}

export function LabPanel() {
  const { world, worlds } = info();
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState<"cases" | "brief">("cases");
  const [cases, setCases] = useState<Case[]>([]);
  const [running, setRunning] = useState<{ id: string; step: number } | null>(null);
  const [clock, setClock] = useState(() => new Date());
  const place = useApp((s) => s.place);
  const msgs = useApp((s) => s.msgs);
  const last = [...msgs].reverse().find((m) => m.res)?.res as AdvisorResponse | undefined;

  useEffect(() => { fetch("/lab-data/cases.json").then((r) => r.json()).then(setCases, () => setCases([])); }, []);
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 15_000); return () => clearInterval(t); }, []);

  const mine = cases.filter((c) => c.worlds.includes(world.id));
  const others = cases.filter((c) => !c.worlds.includes(world.id));

  if (!open) return <button type="button" className="glass fixed top-28 left-3 z-[60] rounded-full px-3 py-2 text-sm" onClick={() => setOpen(true)}>🧪 {L.title}{running ? ` · ${running.id} …` : ""}</button>;

  return (
    <aside dir="rtl" className="glass fixed top-3 left-3 z-[60] flex max-h-[85vh] w-[min(360px,92vw)] flex-col gap-2 rounded-2xl p-3 text-sm shadow-xl">
      <div className="flex items-center justify-between">
        <strong>🧪 {L.title}</strong>
        <button type="button" className="text-soft" aria-label={he.close} onClick={() => setOpen(false)}>✕</button>
      </div>
      <label className="flex items-center gap-2">
        <span className="text-soft">{L.world}</span>
        <select className="flex-1 rounded-lg bg-transparent p-1 ring-1 ring-black/10" value={world.id}
          onChange={(e) => { const u = new URL(location.href); u.searchParams.set("world", e.target.value); u.hash = ""; location.href = u.toString(); }}>
          {worlds.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
        </select>
      </label>
      <p className="text-xs text-soft">{world.description}</p>
      <p className="text-xs">{L.clock}: {clock.toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", weekday: "long", hour: "2-digit", minute: "2-digit", day: "numeric", month: "numeric" })} · {L.synthetic}</p>

      <div className="flex gap-1">
        {(["cases", "brief"] as const).map((t) => (
          <button key={t} type="button" className={`chip !min-h-0 !py-1 text-xs ${tab === t ? "ring-accent" : ""}`} onClick={() => setTab(t)}>{t === "cases" ? L.cases : L.brief}</button>
        ))}
        <button type="button" disabled className="chip !min-h-0 !py-1 text-xs opacity-50" title={L.compareSoon}>{L.compare}</button>
      </div>

      {tab === "cases" ? (
        <div className="min-h-0 flex-1 space-y-1 overflow-auto">
          {[...mine, ...others].map((c) => {
            const here = c.worlds.includes(world.id);
            return (
              <button key={c.id} type="button" disabled={!!running}
                className={`block w-full rounded-lg px-2 py-1.5 text-start hover:bg-black/5 disabled:opacity-60 ${running?.id === c.id ? "ring-2 ring-[var(--atm-accent)]" : ""} ${here ? "" : "opacity-60"}`}
                onClick={() => { setRunning({ id: c.id, step: 0 }); if (window.matchMedia("(max-width: 767px)").matches) setOpen(false); void runCase(c, (i) => setRunning(i < 0 ? null : { id: c.id, step: i })); }}>
                <span className="text-xs text-soft">{c.id}{here ? "" : ` · ${L.notThisWorld}`}{c.turns.length > 1 ? ` · ${c.turns.length} ${L.turns}` : ""}</span>
                <span className="block">{c.turns.map((t) => (t.tap ? `[${L.tap}] ${t.q}` : t.q)).join(" ← ")}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <BriefView placeId={place?.id ?? null} cell={place?.cell ?? null} />
      )}

      {last && (
        <div className="border-t border-black/10 pt-2 text-xs text-soft">
          <div>{L.intent}: {last.intent}{last.fallback ? ` · ${L.fallback}` : ""}</div>
          <div>{L.mapActions}: {last.actions.length ? last.actions.map((a) => a.type).join(", ") : L.none}</div>
          <div>{L.blocks}: {last.blocks.map((b) => b.type).join(", ")}</div>
        </div>
      )}
    </aside>
  );
}

function BriefView({ placeId, cell }: { placeId: string | null; cell: string | null }) {
  const [text, setText] = useState<string>("");
  useEffect(() => {
    if (!placeId && !cell) { setText(L.pickPlace); return; }
    const q = placeId ? `place=${encodeURIComponent(placeId)}` : `cell=${encodeURIComponent(cell!)}`;
    fetch(`/api/lab/brief?${q}`, { headers: labHeaders() }).then((r) => r.json()).then((j) => setText(j.text ? `${j.text}\n\n— ${j.items} · ${j.chars}` : L.noBrief), () => setText(L.noBrief));
  }, [placeId, cell]);
  return <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-lg bg-black/5 p-2 font-mono text-[11px] leading-snug">{text}</pre>;
}
