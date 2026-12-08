/**
 * מעטפת: במה אחת (המפה) + פס היועץ + חלון המקום (spec 5, 7).
 * מחשב: חלון צף מימין, ציר זמן לרוחב. טלפון: גיליון תחתון בשלושה גבהים, שדה השאלה תמיד גלוי.
 */
import { isClosed } from "@mabachutz/core/time";
import { AnimatePresence, motion } from "motion/react";
import { lazy, Suspense, useEffect, useMemo, useRef } from "react";
import { AlertBanner } from "../features/alerts/Alerts";
import { AskField, Chips, EntryAdvisor } from "../features/advisor/AdvisorBar";
import { Conversation } from "../features/advisor/Conversation";
import { MailFeature } from "../features/mail/MailFeature";
import { CompactPlace, hourAt, PlacePanel } from "../features/place/PlacePanel";
import { PlaceSearch } from "../features/search/PlaceSearch";
import { Timeline } from "../features/timeline/Timeline";
import { he } from "../i18n/he";
import { applyAtmosphere } from "../lib/atmosphere";
import { loadStatic, useCell, useData } from "../lib/data";
import { reducedMotion, useMobile, useNow } from "../lib/hooks";
import { greeting, suggestions } from "../lib/suggest";
import { displayMs, useApp } from "../state/store";
import { Ic } from "../ui/Icons";
import { enter } from "../ui/parts";
import { MapControls, StatusLine, TopBar } from "./Chrome";
import { Closed } from "./Closed";

/** המפה נטענת בנפרד – המבט הראשון לא מחכה לה (כלל 5) */
const MapStage = lazy(() => import("../features/map/MapStage").then((m) => ({ default: m.MapStage })));

export function App() {
  const meta = useData((s) => s.meta);
  const error = useData((s) => s.error);
  const now = useNow(30_000);
  const place = useApp((s) => s.place);
  const home = useApp((s) => s.home);
  const time = useApp((s) => s.time);
  const msgs = useApp((s) => s.msgs);
  const busy = useApp((s) => s.busy);
  const compare = useApp((s) => s.compare);
  const notice = useApp((s) => s.notice);
  const set = useApp((s) => s.set);
  const sheet = useApp((s) => s.sheet);
  const narrow = useMobile();
  const { data: cell } = useCell(place?.cell ?? home?.cell);

  // כניסה חוזרת: ישר על המקום השמור (7.4)
  useEffect(() => { if (!useApp.getState().place && home) set({ place: home }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // אווירה לפי מזג האוויר, השעה והעונה של הזמן המוצג
  const ms = displayMs({ time }, now);
  useEffect(() => { applyAtmosphere(ms, cell ? hourAt(cell, ms) : undefined); }, [ms, cell]);

  // הודעה זמנית נעלמת לבד
  useEffect(() => { if (!notice) return; const t = setTimeout(() => set({ notice: null }), 6000); return () => clearTimeout(t); }, [notice, set]);

  const sug = useMemo(() => suggestions(cell, compare.length, now), [cell, compare.length, now]);

  // שבת וחג – לפי שעון המכשיר וגם לפי זמן הריצה בקובץ (13)
  const closed = meta ? isClosed(new Date(now), meta.closed) ?? isClosed(new Date(Math.max(now, Date.parse(meta.run))), meta.closed) : null;
  if (closed) return <Closed kind={closed.kind} />;

  const panelOpen = !!place || msgs.length > 0 || busy;
  const reset = () => set({ place: null, compare: [], msgs: [], askTime: null, range: null, time: null, sheet: 0 });

  const body = (
    <>
      {place && msgs.length === 0 && !busy ? <PlacePanel onClose={reset} /> : (
        <>
          {place ? <CompactPlace onClose={reset} /> : <ChatHeader onClose={reset} />}
          <hr className="l-sep mx-5" />
          <Conversation />
          {msgs.length > 0 && !busy && (
            <div className="px-5 pb-4"><button type="button" className="l-link text-[14px]" onClick={() => set({ msgs: [], askTime: null, range: null })}>{he.newChat}</button></div>
          )}
        </>
      )}
    </>
  );
  const askArea = (
    <div className="shrink-0 px-4 pb-3 pt-2 sm:pb-4" style={{ paddingBottom: narrow ? "max(12px, env(safe-area-inset-bottom))" : undefined }}>
      {msgs.length === 0 && !busy && !narrow && <div className="mb-2.5"><Chips items={sug} /></div>}
      <AskField compact />
    </div>
  );

  const sheetH = ["38dvh", "58dvh", "90dvh"][sheet];

  return (
    <div className="l-stage relative h-full w-full overflow-hidden">
      <Suspense fallback={null}><MapStage panelOpen={panelOpen} /></Suspense>
      <TopBar narrow={narrow} />

      {/* אזהרות, מצב נתונים והודעות – במרכז העליון */}
      <div className="pointer-events-none absolute inset-x-0 z-20 flex flex-col items-center gap-2 px-3" style={{ top: narrow ? 64 : 72, paddingRight: !narrow && panelOpen ? (msgs.length ? 492 : 452) : undefined, paddingLeft: !narrow ? 220 : undefined }}>
        <div className="pointer-events-auto flex w-full max-w-[560px] flex-col gap-2"><AlertBanner /><StatusLine /></div>
        <AnimatePresence>
          {notice && (
            <motion.div {...enter} role="status" className="l-banner pointer-events-auto">
              <span>{notice}</span>
              <button type="button" className="l-icon-btn" style={{ width: 30, height: 30 }} aria-label={he.close} onClick={() => set({ notice: null })}><Ic.close size={15} /></button>
            </motion.div>
          )}
        </AnimatePresence>
        {error && !meta && (
          <div className="l-banner is-warn pointer-events-auto" role="alert">
            <span>{he.dataError}</span>
            <button type="button" className="l-chip" style={{ minHeight: 32 }} onClick={() => void loadStatic()}>{he.retry}</button>
          </div>
        )}
      </div>

      {!narrow && <div className="absolute bottom-[118px] left-4 z-10"><MapControls /></div>}

      {/* מסך כניסה */}
      <AnimatePresence>
        {!panelOpen && (
          <motion.div key="entry" {...enter}
            className={narrow ? "absolute inset-x-0 bottom-0 z-10 flex flex-col gap-2 p-3" : "pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-6 pt-10"}
            style={narrow ? { paddingBottom: "max(12px, env(safe-area-inset-bottom))" } : undefined}>
            {narrow && <Timeline compact />}
            <div className="pointer-events-auto w-full" style={{ maxWidth: 640 }}>
              <EntryAdvisor greeting={greeting(cell)} suggestions={sug} autoFocus={!narrow} />
            </div>
            <p className="m-0 text-center text-[14.5px] l-soft" style={{ textShadow: "0 0 8px var(--map-halo)" }}>{he.orClickMap}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* חלון המקום / השיחה */}
      <AnimatePresence>
        {panelOpen && (narrow ? (
          <MobileSheet key="sheet" height={sheetH!} footer={askArea}>{body}</MobileSheet>
        ) : (
          <motion.section key="panel"
            initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }}
            transition={{ duration: reducedMotion() ? 0 : 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="l-panel absolute right-4 top-[76px] bottom-[112px] z-20 flex flex-col"
            style={{ width: msgs.length ? 460 : 420, maxWidth: "calc(100vw - 32px)", transition: "width 320ms var(--ease-out)" }}
            aria-label={place?.name ?? "שיחה"}>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{body}</div>
            {askArea}
          </motion.section>
        ))}
      </AnimatePresence>

      {/* ציר הזמן */}
      {!narrow && <div className="absolute inset-x-4 bottom-4 z-10">{<Timeline />}</div>}
      {narrow && panelOpen && (
        <div className="absolute inset-x-3 z-10" style={{ bottom: `calc(${sheetH} + 8px)`, transition: "bottom 400ms var(--ease-out)" }}><Timeline compact /></div>
      )}

      <PlaceSearch />
      <MailFeature />
    </div>
  );
}

function ChatHeader({ onClose }: { onClose: () => void }) {
  return (
    <header className="flex items-center gap-2 ps-5 pe-2 pt-3 pb-3">
      <h2 className="l-title m-0 flex-1 text-[18px]">{he.appName}</h2>
      <button type="button" className="l-icon-btn" aria-label={he.close} onClick={onClose}><Ic.close size={20} /></button>
    </header>
  );
}

/** טלפון: גיליון תחתון בשלושה גבהים (7.2) – גרירה או הקשה על הידית */
function MobileSheet({ height, children, footer }: { height: string; children: React.ReactNode; footer: React.ReactNode }) {
  const sheet = useApp((s) => s.sheet);
  const set = useApp((s) => s.set);
  const drag = useRef<{ y0: number; dy: number } | null>(null);
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (Math.abs(d.dy) < 8) { set({ sheet: ((sheet + 1) % 3) as 0 | 1 | 2 }); return; }
    set({ sheet: (d.dy < -40 ? Math.min(2, sheet + 1) : d.dy > 40 ? Math.max(0, sheet - 1) : sheet) as 0 | 1 | 2 });
  };
  return (
    <motion.section
      initial={{ y: "100%" }} animate={{ y: 0, height }} exit={{ y: "100%" }}
      transition={{ type: "spring", stiffness: 380, damping: 40 }}
      className="l-panel absolute inset-x-0 bottom-0 z-20 flex flex-col"
      style={{ borderEndStartRadius: 0, borderEndEndRadius: 0 }}
    >
      <button type="button" className="mx-auto grid h-7 w-20 shrink-0 touch-none place-items-center" aria-label="שינוי גובה החלון"
        onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = { y0: e.clientY, dy: 0 }; }}
        onPointerMove={(e) => { if (drag.current) drag.current.dy = e.clientY - drag.current.y0; }}
        onPointerUp={end} onPointerCancel={() => { drag.current = null; }}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); set({ sheet: ((sheet + 1) % 3) as 0 | 1 | 2 }); } }}>
        <span className="block h-1 w-10 rounded-full" style={{ background: "var(--line-strong)" }} />
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      {footer}
    </motion.section>
  );
}
