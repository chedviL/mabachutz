/**
 * ציר הזמן (spec 8.5, 5.3.4) – משותף למפה ולחלון המקום. אתמול ← עכשיו ← שבוע קדימה.
 * הזמן זורם מימין לשמאל, כמו הקריאה. סמן עכשיו, חצות, כניסת שבת, טווח מהיועץ, ניגון.
 * נגיש כ-slider: חיצים (שעה), PageUp/Down (יום), Home (עכשיו).
 */
import { ilParts, ilToDate } from "@mabachutz/core/time";
import { useEffect, useRef } from "react";
import { he } from "../../i18n/he";
import { useData } from "../../lib/data";
import { dayLabel, whenLabel } from "../../lib/format";
import { useNow } from "../../lib/hooks";
import { displayMs, useApp } from "../../state/store";
import { Ic } from "../../ui/Icons";

const HOUR = 3600_000;
const SHORT_DAYS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];

export function Timeline({ compact = false }: { compact?: boolean }) {
  const grid = useData((s) => s.grid);
  const meta = useData((s) => s.meta);
  const time = useApp((s) => s.time);
  const range = useApp((s) => s.range);
  const playing = useApp((s) => s.playing);
  const set = useApp((s) => s.set);
  const now = useNow();
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const t0 = Math.max(grid ? Date.parse(grid.times[0]!) : now - 24 * HOUR, now - 24 * HOUR);
  const t1 = grid ? Date.parse(grid.times[grid.times.length - 1]!) : now + 72 * HOUR;
  const cur = Math.min(Math.max(displayMs({ time }, now), t0), t1);
  const span = Math.max(HOUR, t1 - t0);
  const pct = (ms: number) => ((ms - t0) / span) * 100;

  const setMs = (ms: number) => {
    const v = Math.min(t1, Math.max(t0, Math.round(ms / HOUR) * HOUR));
    set({ time: Math.abs(v - now) < 40 * 60_000 ? null : { from: new Date(v).toISOString() } });
  };

  // ניגון: שעה כל 260ms, עד היעד או סוף הציר
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const s = useApp.getState();
      const at = displayMs(s) + HOUR;
      const end = Math.min(playing.to, t1);
      if (at >= end) { s.set({ playing: null, time: { from: new Date(end).toISOString() } }); return; }
      s.set({ time: { from: new Date(at).toISOString() } });
    }, 260);
    return () => clearInterval(id);
  }, [playing, t1]);

  const fromPointer = (x: number) => {
    const r = track.current!.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (r.right - x) / r.width));
    setMs(t0 + f * span);
  };

  // ימים: תווית באמצע כל יום, קו בחצות
  const days: { date: string; mid: number; start: number }[] = [];
  for (let d = ilParts(new Date(t0)).date; ; ) {
    const start = ilToDate(d, 0).getTime();
    if (start > t1) break;
    days.push({ date: d, mid: ilToDate(d, 12).getTime(), start });
    const next = new Date(Date.parse(`${d}T12:00:00Z`) + 24 * HOUR).toISOString().slice(0, 10);
    d = next;
  }
  const today = ilParts(new Date(now)).date;
  const shabbatIn = meta?.shabbat?.[0]?.in ? Date.parse(meta.shabbat[0].in) : null;
  const label = (date: string) => {
    if (!compact || date === today) return dayLabel(date, now);
    const wd = new Date(`${date}T12:00:00Z`).getUTCDay();
    return SHORT_DAYS[wd]!;
  };

  return (
    <div className="l-panel px-3 pb-1.5 pt-2 sm:px-4" style={{ borderRadius: "var(--r-card)" }}>
      <div className="flex items-center gap-2">
        <button type="button" className="l-icon-btn" style={{ width: 36, height: 36 }} aria-label={playing ? he.pause : he.play}
          onClick={() => (playing ? set({ playing: null }) : set({ playing: { to: Math.min(cur + 24 * HOUR, t1) }, time: { from: new Date(cur >= t1 - HOUR ? now : cur).toISOString() } }))}>
          {playing ? <Ic.pause size={18} /> : <Ic.play size={16} />}
        </button>
        <div className="flex min-w-0 flex-1 items-baseline gap-2 text-[15px]" aria-live="polite">
          {!time
            ? <><span className="l-strong">{he.now}</span><span className="l-soft l-num">{whenLabel(now, now).split(" ").pop()}</span></>
            : <><span className="l-soft">{he.showing}:</span><span className="l-strong truncate">{whenLabel(cur, now)}</span></>}
        </div>
        {time && <button type="button" className="l-chip" style={{ minHeight: 32, fontSize: 13.5, padding: "0 12px" }} onClick={() => set({ time: null, playing: null })}>{he.backToNow}</button>}
      </div>
      <div
        ref={track}
        className="l-tl-track"
        role="slider" tabIndex={0}
        aria-label={he.timeline} aria-valuemin={t0} aria-valuemax={t1} aria-valuenow={cur}
        aria-valuetext={time ? whenLabel(cur, now) : he.now}
        onPointerDown={(e) => { dragging.current = true; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); set({ playing: null }); fromPointer(e.clientX); }}
        onPointerMove={(e) => dragging.current && fromPointer(e.clientX)}
        onPointerUp={() => { dragging.current = false; }}
        onPointerCancel={() => { dragging.current = false; }}
        onKeyDown={(e) => {
          const k = e.key;
          const step = k === "ArrowLeft" ? 1 : k === "ArrowRight" ? -1 : k === "PageUp" ? 24 : k === "PageDown" ? -24 : 0;
          if (step) { e.preventDefault(); set({ playing: null }); setMs(cur + step * HOUR); }
          if (k === "Home" || k === "Escape") { e.preventDefault(); set({ time: null, playing: null }); }
        }}
      >
        <div className="l-tl-rail" />
        <div className="l-tl-past" style={{ insetInlineStart: 0, width: `${pct(now)}%` }} />
        {range && <div className="l-tl-range" style={{ insetInlineStart: `${pct(Math.max(t0, Date.parse(range.from)))}%`, width: `${Math.max(0.8, pct(Math.min(t1, Date.parse(range.to ?? range.from) || Date.parse(range.from) + HOUR)) - pct(Math.max(t0, Date.parse(range.from))))}%` }} />}
        {days.map(({ date, mid, start }) => (
          <div key={date}>
            {start > t0 && <div className="l-tl-tick" style={{ insetInlineStart: `${pct(start)}%` }} />}
            {mid > t0 + 3 * HOUR && mid < t1 - 3 * HOUR && (
              <div className={`l-tl-day ${date === today ? "is-today" : ""}`} style={{ insetInlineStart: `${pct(mid)}%` }}>{label(date)}</div>
            )}
          </div>
        ))}
        {shabbatIn && shabbatIn > t0 && shabbatIn < t1 && <div className="l-tl-shabbat" style={{ insetInlineStart: `${pct(shabbatIn)}%` }} title="כניסת שבת" aria-hidden />}
        <div className="l-tl-now" style={{ insetInlineStart: `${pct(now)}%` }} aria-hidden />
        <div className="l-tl-thumb" style={{ insetInlineStart: `${pct(cur)}%`, transition: dragging.current || playing ? "none" : "inset-inline-start 320ms var(--ease-out)" }} aria-hidden />
      </div>
    </div>
  );
}
