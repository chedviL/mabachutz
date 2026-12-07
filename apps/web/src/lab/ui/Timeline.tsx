/**
 * ציר הזמן (spec 8.5): אתמול ← עכשיו ← קדימה. הזמן זורם מימין לשמאל, כמו הקריאה.
 * סמן עכשיו, חצות, כניסת שבת, טווח מודגש מהיועץ, ניגון. נגיש כ-slider (חיצים, PageUp/Down, Home).
 */
import { useEffect, useRef } from "react";
import { dayLabel, hhmm } from "../fixtures";
import { RANGE } from "../state";
import { t as T } from "../texts";
import { Ic } from "./Icons";

type Props = {
  offset: number; setOffset: (o: number) => void; nowH: number;
  playing: boolean; setPlaying: (p: boolean) => void;
  range?: [number, number] | null; shabbatOff?: number; compact?: boolean; panel?: boolean;
};

const SPAN = RANGE.to - RANGE.from;
const pct = (off: number) => ((off - RANGE.from) / SPAN) * 100;

export function describe(nowH: number, off: number): string {
  const a = nowH + off;
  return `${dayLabel(Math.floor(a / 24))} ${hhmm(a)}`;
}

export function Timeline({ offset, setOffset, nowH, playing, setPlaying, range, shabbatOff, compact, panel = true }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const off = useRef(offset); off.current = offset;

  // ניגון – שעה בכל 420ms, עוצר בסוף הטווח
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      const n = Math.round(off.current) + 1;
      if (n > RANGE.to) { setPlaying(false); return; }
      setOffset(n);
    }, 420);
    return () => clearInterval(id);
  }, [playing]);

  const fromPointer = (x: number) => {
    const r = track.current!.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (r.right - x) / r.width));
    setOffset(Math.round(RANGE.from + f * SPAN));
  };
  const days = [];
  for (let d = -1; d <= 4; d++) {
    const mid = d * 24 + 12 - nowH, start = d * 24 - nowH;
    days.push({ d, mid, start });
  }

  return (
    <div className={panel ? "l-panel px-4 pb-2 pt-3" : ""} style={panel ? { borderRadius: "var(--r-card)" } : undefined}>
      <div className="flex items-center gap-3">
        <button type="button" className="l-icon-btn" style={{ width: 36, height: 36 }} aria-label={playing ? T.ui.pause : T.ui.play} onClick={() => setPlaying(!playing)}>
          {playing ? <Ic.pause size={18} /> : <Ic.play size={16} />}
        </button>
        <div className="flex min-w-0 flex-1 items-baseline gap-2 text-[15px]">
          {offset === 0
            ? <><span className="l-strong">{T.ui.now}</span><span className="l-soft l-num">{describe(nowH, 0)}</span></>
            : <><span className="l-soft">{T.ui.showing}:</span><span className="l-strong">{describe(nowH, offset)}</span></>}
        </div>
        {offset !== 0 && <button type="button" className="l-chip" style={{ minHeight: 32, fontSize: 13.5 }} onClick={() => { setPlaying(false); setOffset(0); }}>{T.ui.backToNow}</button>}
      </div>
      <div
        ref={track}
        className="l-tl-track mt-1"
        role="slider" tabIndex={0}
        aria-label="ציר הזמן" aria-valuemin={RANGE.from} aria-valuemax={RANGE.to} aria-valuenow={offset}
        aria-valuetext={describe(nowH, offset)}
        onPointerDown={(e) => { dragging.current = true; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); setPlaying(false); fromPointer(e.clientX); }}
        onPointerMove={(e) => dragging.current && fromPointer(e.clientX)}
        onPointerUp={() => { dragging.current = false; }}
        onKeyDown={(e) => {
          const k = e.key;
          const step = k === "ArrowLeft" ? 1 : k === "ArrowRight" ? -1 : k === "PageUp" ? 24 : k === "PageDown" ? -24 : 0;
          if (step) { e.preventDefault(); setOffset(Math.max(RANGE.from, Math.min(RANGE.to, offset + step))); }
          if (k === "Home") { e.preventDefault(); setOffset(0); }
        }}
      >
        <div className="l-tl-rail" />
        <div className="l-tl-past" style={{ insetInlineStart: 0, width: `${pct(0)}%` }} />
        {range && <div className="l-tl-range" style={{ insetInlineStart: `${pct(range[0])}%`, width: `${pct(range[1]) - pct(range[0])}%` }} />}
        {days.map(({ d, mid, start }) => (
          <div key={d}>
            {start > RANGE.from && <div className="l-tl-tick" style={{ insetInlineStart: `${pct(start)}%` }} />}
            {mid > RANGE.from + 4 && mid < RANGE.to - 4 && (
              <div className={`l-tl-day ${d === 0 ? "is-today" : ""}`} style={{ insetInlineStart: `${pct(mid)}%` }}>
                {compact && d > 1 ? dayLabel(d).slice(0, 1) + "׳" : dayLabel(d)}
              </div>
            )}
          </div>
        ))}
        {shabbatOff != null && shabbatOff < RANGE.to && (
          <div className="l-tl-shabbat" style={{ insetInlineStart: `${pct(shabbatOff)}%` }} title={T.ui.shabbatIn} aria-hidden />
        )}
        <div className="l-tl-now" style={{ insetInlineStart: `${pct(0)}%` }} aria-hidden />
        <div className="l-tl-thumb" style={{ insetInlineStart: `${pct(offset)}%`, transition: dragging.current ? "none" : "inset-inline-start 380ms var(--ease-out)" }} aria-hidden />
      </div>
    </div>
  );
}
