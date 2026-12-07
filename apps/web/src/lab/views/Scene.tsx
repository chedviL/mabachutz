/**
 * הבמה החיה – המוצר כפי שייראה: מפה + יועץ + חלון מקום, בכל מסך ובכל כיוון.
 * מחשב: חלון צף מימין, ציר זמן לרוחב. טלפון: גיליון תחתון בשלושה גבהים, שדה השאלה תמיד גלוי.
 */
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { build } from "../fixtures";
import { LabMap, mapControl } from "../map/LabMap";
import { type Screen, effectiveTod, useLab } from "../state";
import { t as T } from "../texts";
import { EntryAdvisor } from "../ui/Advisor";
import { MarksAnswer, QBubble, RichAnswer, ShortAnswer, Thinking } from "../ui/Answers";
import { Ic } from "../ui/Icons";
import { LayerBar, Legend } from "../ui/LayerBar";
import { CompactPlace, MiniCards, PlaceHeader, PlaceHero, PlaceSkeleton, PlaceTabs, Wear } from "../ui/Place";
import { Timeline } from "../ui/Timeline";
import { AskField, Wordmark, enter } from "../ui/parts";

function useNarrow(ref: React.RefObject<HTMLElement | null>): boolean {
  const [n, setN] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setN((e?.contentRect.width ?? 1000) < 768));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return n;
}

/** זרימת שאלה: חושב ← תשובה. בוחר את סוג התשובה לפי השאלה (הדגמה בלבד). */
export function useAsk() {
  const set = useLab((s) => s.set);
  const timer = useRef(0);
  return (q: string) => {
    const s = useLab.getState();
    const sc = build(s.wx, s.season, s.tod, s.place);
    const next: Screen = /איפה/.test(q) ? "marks" : /מתי/.test(q) ? "rich" : "short";
    set({ screen: "loading", sheet: s.sheet === 0 ? 1 : s.sheet });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const extra = next === "rich"
        ? (sc.rich.viz === "rain" ? { layer: "rain" as const } : { offset: sc.rich.range[0] })
        : next === "marks" ? { layer: "temperature" as const } : {};
      set({ screen: next, ...extra });
    }, 1500);
  };
}

export function Scene() {
  const s = useLab();
  const etod = effectiveTod(s);
  const sc = useMemo(() => build(s.wx, s.season, s.tod, s.place), [s.wx, s.season, s.tod, s.place]);
  const ref = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(ref);
  const ask = useAsk();
  const [layersOpen, setLayersOpen] = useState(false);
  const panelOpen = s.screen !== "entry";
  const range = s.screen === "rich" ? sc.rich.range : null;

  const body: Record<Screen, ReactNode> = {
    entry: null,
    place: <><PlaceHeader sc={sc} onClose={() => s.set({ screen: "entry" })} /><PlaceHero sc={sc} /><Wear sc={sc} /><MiniCards sc={sc} /><PlaceTabs sc={sc} /><div className="h-4" /></>,
    short: <><CompactPlace sc={sc} onClose={() => s.set({ screen: "entry" })} /><hr className="l-sep mx-5" /><div className="flex flex-col gap-4 p-5"><QBubble q={sc.short.q} /><ShortAnswer sc={sc} onAsk={ask} /></div></>,
    rich: <><CompactPlace sc={sc} onClose={() => s.set({ screen: "entry" })} /><hr className="l-sep mx-5" /><div className="flex flex-col gap-4 p-5"><QBubble q={sc.rich.q} /><RichAnswer sc={sc} onAsk={ask} /></div></>,
    marks: <><CompactPlace sc={sc} onClose={() => s.set({ screen: "entry" })} /><hr className="l-sep mx-5" /><div className="flex flex-col gap-4 p-5"><QBubble q={sc.marks.q} /><MarksAnswer sc={sc} /></div></>,
    loading: <><PlaceSkeleton /><div className="flex flex-col gap-4 p-5"><QBubble q={sc.short.q} /><Thinking /></div></>,
  };

  const timeline = (
    <Timeline
      offset={s.offset} setOffset={(o) => s.set({ offset: o })} nowH={sc.ctx.nowH}
      playing={s.playing} setPlaying={(p) => s.set({ playing: p })}
      range={range} shabbatOff={sc.shabbatOff} compact={narrow}
    />
  );

  const sheetH = ["32%", "56%", "88%"][s.sheet];

  return (
    <div
      ref={ref}
      className="lab-theme l-stage h-full w-full"
      data-dir={s.dir} data-wx={s.wx} data-tod={etod} data-season={s.season}
      dir="rtl" lang="he"
    >
      <LabMap
        sc={sc} layer={s.layer} offset={s.offset} screen={s.screen} tod={etod}
        themeKey={`${s.dir}|${s.wx}|${etod}|${s.season}`} place={s.place} narrow={narrow} panelOpen={panelOpen}
        onSelect={(p) => s.set({ place: p, screen: "place", offset: 0 })}
      />

      {/* ── סרגל עליון ── */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start gap-3 p-3 sm:p-4">
        <div className="pointer-events-auto flex h-11 items-center gap-3 ps-1"><Wordmark size={narrow ? 20 : 22} /></div>
        {!narrow && panelOpen && (
          <button type="button" className="l-panel pointer-events-auto flex h-11 items-center gap-2 px-4 text-[15px] l-soft" style={{ borderRadius: "var(--r-control)" }}>
            <Ic.search size={18} />{T.ui.search}
          </button>
        )}
        <div className="flex-1" />
        {narrow ? (
          <div className="pointer-events-auto flex gap-2">
            <button type="button" className="l-icon-btn on-glass" aria-label={T.ui.search}><Ic.search size={20} /></button>
            <button type="button" className="l-icon-btn on-glass" aria-label={T.ui.layers} aria-expanded={layersOpen} onClick={() => setLayersOpen(!layersOpen)}><Ic.layers size={20} /></button>
            <button type="button" className="l-icon-btn on-glass" aria-label={T.ui.menu}><Ic.menu size={20} /></button>
          </div>
        ) : (
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <div className="flex items-center gap-2">
              <LayerBar value={s.layer} onChange={(l) => s.set({ layer: l })} />
              <button type="button" className="l-icon-btn on-glass" aria-label={T.ui.menu}><Ic.menu size={20} /></button>
            </div>
            <Legend layer={s.layer} />
          </div>
        )}
      </div>
      <AnimatePresence>
        {narrow && layersOpen && (
          <motion.div {...enter} className="absolute inset-x-3 top-16 z-20 flex flex-col items-end gap-2">
            <LayerBar compact value={s.layer} onChange={(l) => s.set({ layer: l })} />
            <Legend layer={s.layer} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── פקדי מפה ── */}
      {!narrow && (
        <div className="absolute bottom-[118px] left-4 z-10 flex flex-col gap-2">
          <button type="button" className="l-icon-btn on-glass" aria-label={T.ui.zoomIn} onClick={() => mapControl("in")}><Ic.plus size={20} /></button>
          <button type="button" className="l-icon-btn on-glass" aria-label={T.ui.zoomOut} onClick={() => mapControl("out")}><Ic.minus size={20} /></button>
          <button type="button" className="l-icon-btn on-glass" aria-label={T.ui.reset} onClick={() => mapControl("reset")}><Ic.reset size={20} /></button>
        </div>
      )}

      {/* ── מסך כניסה ── */}
      <AnimatePresence>
        {!panelOpen && (
          <motion.div
            key="entry" {...enter}
            className={narrow
              ? "absolute inset-x-0 bottom-0 z-10 flex flex-col gap-2 p-3"
              : "pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-6 pt-10"}
          >
            {narrow && timeline}
            <div className="pointer-events-auto w-full" style={{ maxWidth: 640 }}><EntryAdvisor sc={sc} onAsk={ask} /></div>
            <p className="m-0 text-center text-[14.5px] l-soft" style={{ textShadow: "0 0 8px var(--map-halo)" }}>{T.ui.orMap}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── חלון המקום / שיחה ── */}
      <AnimatePresence>
        {panelOpen && (narrow ? (
          <motion.section
            key="sheet"
            initial={{ y: "100%" }} animate={{ y: 0, height: sheetH }} exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 40 }}
            className="l-panel absolute inset-x-0 bottom-0 z-20 flex flex-col"
            style={{ borderEndStartRadius: 0, borderEndEndRadius: 0 }}
            aria-label={sc.place.name}
          >
            <button type="button" className="mx-auto mt-1.5 grid h-6 w-16 shrink-0 place-items-center" aria-label="שינוי גובה" onClick={() => s.set({ sheet: ((s.sheet + 1) % 3) as 0 | 1 | 2 })}>
              <span className="block h-1 w-10 rounded-full" style={{ background: "var(--line-strong)" }} />
            </button>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <AnimatePresence mode="wait"><motion.div key={s.screen} {...enter}>{body[s.screen]}</motion.div></AnimatePresence>
            </div>
            <div className="shrink-0 p-3 pt-2"><AskField compact onAsk={ask} placeholder={T.ui.askShort} /></div>
          </motion.section>
        ) : (
          <motion.section
            key="panel"
            initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="l-panel absolute right-4 top-[76px] bottom-[112px] z-20 flex flex-col"
            style={{ width: s.screen === "rich" || s.screen === "marks" ? 460 : 420 }}
            aria-label={sc.place.name}
          >
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <AnimatePresence mode="wait"><motion.div key={s.screen} {...enter}>{body[s.screen]}</motion.div></AnimatePresence>
            </div>
            <div className="shrink-0 p-4 pt-2"><AskField compact onAsk={ask} /></div>
          </motion.section>
        ))}
      </AnimatePresence>

      {/* ── ציר הזמן ── */}
      {!narrow && <div className="absolute inset-x-4 bottom-4 z-10">{timeline}</div>}
      {narrow && panelOpen && (
        <div className="absolute inset-x-3 z-10" style={{ bottom: `calc(${sheetH} + 8px)`, transition: "bottom 400ms var(--ease-out)" }}>{timeline}</div>
      )}

      <div className="pointer-events-none absolute z-10 text-[12px]" style={{ left: 16, bottom: narrow ? undefined : 86, top: narrow ? 64 : undefined, color: "var(--ink-faint)", display: narrow ? "none" : "block" }}>
        {T.demoBadge} · {T.lab.reliefNote}
      </div>
    </div>
  );
}
