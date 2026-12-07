/** ציר הזמן – משותף למפה ולחלון המקום (spec 8.5, 5.3.4). אבטיפוס: אתמול ← 3 ימים קדימה. */
import { ilParts } from "@mabachutz/core/time";
import { useEffect } from "react";
import { useData } from "../../lib/data";
import { useNow } from "../../lib/hooks";
import { whenLabel } from "../../lib/format";
import { he } from "../../i18n/he";
import { displayMs, useApp } from "../../state/store";

const HOUR = 3600_000;

export function Timeline({ thin = false }: { thin?: boolean }) {
  const grid = useData((s) => s.grid);
  const time = useApp((s) => s.time);
  const range = useApp((s) => s.range);
  const playing = useApp((s) => s.playing);
  const set = useApp((s) => s.set);
  const now = useNow();

  const t0 = grid ? Date.parse(grid.times[0]!) : now - 24 * HOUR;
  const t1 = grid ? Date.parse(grid.times[grid.times.length - 1]!) : now + 72 * HOUR;
  const cur = displayMs({ time }, now);

  // ניגון (8.5): קדימה בקצב קבוע, עצירה בסוף
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const s = useApp.getState();
      const at = displayMs(s) + HOUR / 2;
      if (at >= Math.min(playing.to, t1)) { s.set({ playing: null, time: { from: new Date(Math.min(playing.to, t1)).toISOString() } }); return; }
      s.set({ time: { from: new Date(at).toISOString() } });
    }, 140);
    return () => clearInterval(id);
  }, [playing, t1]);

  const setMs = (ms: number) => set({ time: Math.abs(ms - now) < 30 * 60_000 ? null : { from: new Date(ms).toISOString() }, playing: null });
  const pct = (ms: number) => ((ms - t0) / (t1 - t0)) * 100;
  const midnights: number[] = [];
  for (let m = Date.parse(`${ilParts(new Date(t0)).date}T22:00:00Z`); m < t1; m += 24 * HOUR) if (m > t0) midnights.push(m);

  return (
    <div className={`glass flex items-center gap-3 rounded-2xl px-3 ${thin ? "py-1" : "py-2"}`} role="group" aria-label={he.timeline}>
      <button type="button" className="chip ring-accent !min-h-0 shrink-0 !px-3 !py-1.5" aria-label={playing ? he.pause : he.play}
        onClick={() => (playing ? set({ playing: null }) : set({ playing: { to: Math.min(cur + 24 * HOUR, t1) }, time: { from: new Date(cur >= t1 - HOUR ? now : cur).toISOString() } }))}>
        {playing ? "❚❚" : "▶"}
      </button>
      <div className="relative min-w-0 flex-1">
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-0" dir="ltr">
          {range && (
            <div className="absolute -top-[5px] h-[10px] rounded bg-[color-mix(in_srgb,var(--atm-accent)_35%,transparent)]"
              style={{ left: `${pct(Date.parse(range.from))}%`, width: `${Math.max(1, pct(Date.parse(range.to ?? range.from)) - pct(Date.parse(range.from)))}%` }} />
          )}
          {midnights.map((m) => <div key={m} className="absolute -top-2 h-4 w-px bg-[color-mix(in_srgb,var(--atm-ink)_25%,transparent)]" style={{ left: `${pct(m)}%` }} />)}
          <div className="absolute -top-3 h-6 w-0.5 rounded bg-[var(--atm-accent)] opacity-60" style={{ left: `${pct(now)}%` }} title={he.now} />
        </div>
        {/* הזמן זורם קדימה משמאל לימין – כמו כל ציר זמן ומספרים, גם ב-RTL */}
        <input type="range" dir="ltr" className="tl relative" min={t0} max={t1} step={HOUR} value={Math.min(Math.max(cur, t0), t1)}
          onChange={(e) => setMs(Number(e.target.value))} aria-label={he.timeline} aria-valuetext={whenLabel(cur, now)}
          onKeyDown={(e) => { if (e.key === "Escape") setMs(now); }} />
      </div>
      <span className="num w-[7.5rem] shrink-0 text-center text-sm font-semibold" aria-hidden>{time ? whenLabel(cur, now) : he.now}</span>
    </div>
  );
}

/** spec 5.3.5 – פס "לא עכשיו" תמיד גלוי */
export function NotNowBar() {
  const time = useApp((s) => s.time);
  const set = useApp((s) => s.set);
  if (!time) return null;
  return (
    <div className="glass flex items-center gap-2 rounded-full px-3 py-1 text-sm">
      <span>{he.showing}: <b>{whenLabel(Date.parse(time.from))}</b></span>
      <button type="button" className="text-accent font-semibold hover:underline" onClick={() => set({ time: null, playing: null })}>{he.backToNow}</button>
    </div>
  );
}
