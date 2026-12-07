/**
 * מעטפת: במה אחת (המפה) + פס היועץ + חלון המקום (spec 5, 7).
 * מחשב: חלון צף מימין. טלפון: גיליון תחתון בשלושה גבהים, שדה השאלה תמיד גלוי.
 */
import { isClosed } from "@mabachutz/core/time";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { AdvisorBar } from "../features/advisor/AdvisorBar";
import { Conversation } from "../features/advisor/Conversation";
import { legendGradient } from "../features/map/wx";
import { hourAt, PlacePanel } from "../features/place/PlacePanel";
import { PlaceSearch } from "../features/search/PlaceSearch";
import { NotNowBar, Timeline } from "../features/timeline/Timeline";
import { applyAtmosphere, atmosphere } from "../lib/atmosphere";
import { useCell, useData } from "../lib/data";
import { hhmm } from "../lib/format";
import { reducedMotion, useMobile, useNow } from "../lib/hooks";
import { greeting, suggestions } from "../lib/suggest";
import { he } from "../i18n/he";
import { displayMs, type Layer, useApp } from "../state/store";
import { Closed } from "./Closed";

/** המפה נטענת בנפרד – המבט הראשון לא מחכה לה (כלל 10, spec 8.8) */
const MapStage = lazy(() => import("../features/map/MapStage").then((m) => ({ default: m.MapStage })));

export function App() {
  const meta = useData((s) => s.meta);
  const error = useData((s) => s.error);
  const now = useNow(30_000);
  const place = useApp((s) => s.place);
  const home = useApp((s) => s.home);
  const time = useApp((s) => s.time);
  const msgs = useApp((s) => s.msgs);
  const compare = useApp((s) => s.compare);
  const notice = useApp((s) => s.notice);
  const set = useApp((s) => s.set);
  const mobile = useMobile();
  const ctxCell = place?.cell ?? home?.cell;
  const { data: cell } = useCell(ctxCell);

  // כניסה חוזרת: ישר על הבית (7.4)
  useEffect(() => { if (!useApp.getState().place && home) set({ place: home }); }, []); // eslint-disable-line

  // אווירה לפי מזג האוויר והשעה המוצגים
  const ms = displayMs({ time }, now);
  useEffect(() => { applyAtmosphere(atmosphere(ms, cell ? hourAt(cell, ms) : undefined)); }, [ms, cell]);

  const sug = useMemo(() => suggestions(cell, compare.length, now), [cell, compare.length, now]);

  // שבת וחג – לפי שעון המכשיר וגם לפי זמן הריצה בקובץ (13)
  const closed = meta ? isClosed(new Date(now), meta.closed) ?? isClosed(new Date(Math.max(now, Date.parse(meta.run))), meta.closed) : null;
  if (closed) return <Closed kind={closed.kind} />;
  const entry = !place && msgs.length === 0; // מסך הכניסה (7.0)

  return (
    <div className="relative h-full overflow-hidden">
      <Suspense fallback={null}><MapStage /></Suspense>
      <TopBar />
      <StatusBanner />
      {notice && (
        <div role="status" className="glass absolute top-20 left-1/2 z-30 -translate-x-1/2 rounded-full px-4 py-2 text-sm">
          {notice} <button type="button" className="ms-2 text-soft" aria-label={he.close} onClick={() => set({ notice: null })}>✕</button>
        </div>
      )}
      <LayoutGroup>
        {entry ? (
          <EntryBar sug={sug} cellGreeting={greeting(cell)} mobile={mobile} />
        ) : mobile ? (
          <MobileSheet sug={sug} />
        ) : (
          <DesktopPanel sug={sug} />
        )}
      </LayoutGroup>
      {!mobile && (
        <div className="absolute inset-x-4 bottom-4 z-10 flex flex-col items-center gap-2 lg:start-[470px] md:start-[420px]">
          <NotNowBar />
          <div className="w-full"><Timeline /></div>
        </div>
      )}
      <PlaceSearch />
      {error && !meta && <div className="glass absolute inset-x-4 top-24 z-40 rounded-2xl p-4 text-center">{he.dataError}</div>}
    </div>
  );
}

function TopBar() {
  const set = useApp((s) => s.set);
  const layer = useApp((s) => s.layer);
  const mobile = useMobile();
  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3 md:p-4">
      <div className="glass pointer-events-auto flex items-center gap-2 rounded-2xl px-4 py-2">
        <h1 className="font-display text-xl font-bold tracking-tight">{he.appName}</h1>
      </div>
      <div className="pointer-events-auto flex items-start gap-2">
        <button type="button" className="glass ring-accent h-11 rounded-2xl px-4" onClick={() => set({ searchOpen: true })} aria-label={he.search}>
          🔍{!mobile && <span className="ms-2 text-soft">{he.searchPlaceholder}</span>}
        </button>
        <LayerPicker value={layer} onChange={(l) => set({ layer: l })} />
      </div>
    </header>
  );
}

function LayerPicker({ value, onChange }: { value: Layer; onChange: (l: Layer) => void }) {
  const ls: Layer[] = ["temperature", "rain", "clouds"];
  return (
    <div className="glass rounded-2xl p-1">
      <div role="radiogroup" aria-label={he.layersTitle} className="flex gap-1">
        {ls.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={value === l} onClick={() => onChange(l)}
            className={`ring-accent h-9 rounded-xl px-3 text-sm ${value === l ? "bg-accent text-white" : ""}`}>{he.layers[l]}</button>
        ))}
      </div>
      <div className="mt-1 px-1 pb-1">
        <div className="h-1.5 rounded-full" style={{ background: legendGradient(value) }} />
        <div className="mt-0.5 flex justify-between text-[11px] text-soft">{he.legend[value].map((w, i) => <span key={i}>{w}</span>)}</div>
      </div>
    </div>
  );
}

function StatusBanner() {
  const meta = useData((s) => s.meta);
  const now = useNow();
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    addEventListener("online", on); addEventListener("offline", off);
    return () => { removeEventListener("online", on); removeEventListener("offline", off); };
  }, []);
  if (!meta) return null;
  const age = now - Date.parse(meta.run);
  const msg = !online ? he.offline(hhmm(meta.run)) : age > 6 * 3600_000 ? he.staleBad(hhmm(meta.run)) : age > 3.5 * 3600_000 ? he.stale(hhmm(meta.run)) : null;
  if (!msg) return null;
  return <div role="status" className={`absolute top-16 left-1/2 z-20 -translate-x-1/2 rounded-full px-4 py-1.5 text-sm ${age > 6 * 3600_000 ? "bg-amber-200 text-amber-950" : "glass"}`}>{msg}</div>;
}

const spring = { type: "spring", stiffness: 380, damping: 36 } as const;

/** מסך הכניסה: פס היועץ במרכז (מחשב) / בתחתית קרוב לאגודל (טלפון) */
function EntryBar({ sug, cellGreeting, mobile }: { sug: string[]; cellGreeting: string; mobile: boolean }) {
  return (
    <div className={`pointer-events-none absolute inset-x-0 z-20 flex flex-col items-center px-3 ${mobile ? "bottom-3" : "top-1/2 -translate-y-1/2"}`}>
      <motion.div layoutId="advisor" transition={reducedMotion() ? { duration: 0 } : spring}
        className="glass pointer-events-auto w-full max-w-[640px] rounded-3xl p-4 md:p-5">
        <AdvisorBar greeting={cellGreeting} suggestions={sug} autoFocus={!mobile} />
      </motion.div>
      <p className="glass pointer-events-auto mt-3 rounded-full px-4 py-1.5 text-sm text-soft">{he.orClickMap}</p>
      {mobile && <div className="pointer-events-auto mt-2 w-full"><Timeline thin /></div>}
    </div>
  );
}

function PanelBody({ compact }: { compact?: boolean }) {
  const place = useApp((s) => s.place);
  const msgs = useApp((s) => s.msgs);
  return (
    <>
      {place && <PlacePanel compact={compact || msgs.length > 0} />}
      {msgs.length > 0 && <div className={place ? "divide mt-4 pt-4" : ""}><Conversation /></div>}
    </>
  );
}

function DesktopPanel({ sug }: { sug: string[] }) {
  const set = useApp((s) => s.set);
  const msgs = useApp((s) => s.msgs);
  return (
    <aside className={`glass absolute top-20 bottom-24 start-4 z-20 flex flex-col rounded-[20px] transition-[width] duration-300 ${msgs.length ? "w-[560px]" : "w-[420px]"} max-w-[calc(100vw-2rem)] md:max-lg:w-[380px]`}>
      <div className="flex justify-end px-3 pt-2">
        <button type="button" className="h-8 w-8 rounded-full text-soft hover:bg-black/5" aria-label={he.close}
          onClick={() => set({ place: null, compare: [], msgs: [], askTime: null, range: null })}>✕</button>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 pb-3"><PanelBody /></div>
      <motion.div layoutId="advisor" transition={reducedMotion() ? { duration: 0 } : spring} className="divide shrink-0 p-4">
        <AdvisorBar suggestions={sug} compact />
      </motion.div>
    </aside>
  );
}

/** טלפון: גיליון תחתון בשלושה גבהים (7.2): תקציר · חצי · מלא */
function MobileSheet({ sug }: { sug: string[] }) {
  const sheet = useApp((s) => s.sheet);
  const set = useApp((s) => s.set);
  const heights = ["34dvh", "58dvh", "90dvh"];
  const [drag, setDrag] = useState<{ y0: number; dy: number } | null>(null);
  const end = () => {
    if (!drag) return;
    const next = drag.dy < -50 ? Math.min(2, sheet + 1) : drag.dy > 50 ? Math.max(0, sheet - 1) : sheet;
    setDrag(null);
    if (drag.dy > 50 && sheet === 0) set({ place: null, msgs: [], compare: [] });
    else set({ sheet: next as 0 | 1 | 2 });
  };
  return (
    <>
      <div className="absolute inset-x-2 z-10" style={{ bottom: `calc(${heights[sheet]} + 8px)` }}>
        <div className="flex flex-col items-center gap-1"><NotNowBar /><div className="w-full"><Timeline thin /></div></div>
      </div>
      <AnimatePresence>
        <motion.section
          layoutId="advisor"
          transition={reducedMotion() ? { duration: 0 } : spring}
          className="glass absolute inset-x-0 bottom-0 z-20 flex flex-col rounded-t-[24px]"
          style={{ height: heights[sheet], transform: drag ? `translateY(${Math.max(-60, drag.dy)}px)` : undefined, transition: drag ? "none" : "height .3s ease" }}
        >
          <div className="flex shrink-0 cursor-grab touch-none justify-center py-2"
            onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); setDrag({ y0: e.clientY, dy: 0 }); }}
            onPointerMove={(e) => drag && setDrag({ ...drag, dy: e.clientY - drag.y0 })}
            onPointerUp={end} onPointerCancel={end}
            onClick={() => !drag && set({ sheet: ((sheet + 1) % 3) as 0 | 1 | 2 })}
            role="button" aria-label="שינוי גובה החלון" tabIndex={0}
            onKeyDown={(e) => { if (e.key === "Enter") set({ sheet: ((sheet + 1) % 3) as 0 | 1 | 2 }); }}>
            <span className="h-1.5 w-12 rounded-full bg-[color-mix(in_srgb,var(--atm-ink)_25%,transparent)]" />
          </div>
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4"><PanelBody compact={sheet === 0} /></div>
          <div className="divide shrink-0 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"><AdvisorBar suggestions={sheet === 0 ? [] : sug} compact /></div>
        </motion.section>
      </AnimatePresence>
    </>
  );
}
