/** חלון המקום – הרכיב המרכזי (spec 5.4). כל הכרטיסים מחושבים מהקובץ הסטטי, בלי AI. */
import type { Cell, Hour } from "@mabachutz/core/contracts";
import { CLOTHING_LABEL, clothingFor, dayParts, feelExplain } from "@mabachutz/core/rules";
import { ilParts, nearestHourIndex } from "@mabachutz/core/time";
import { lapseCorrect } from "@mabachutz/core/geo";
import type { ReactNode } from "react";
import { profile } from "../../lib/advisor";
import { useCell, useData } from "../../lib/data";
import { dayLabel, deg, hhmm, whenLabel } from "../../lib/format";
import { CODE, he, nightIcon } from "../../i18n/he";
import { displayMs, useApp } from "../../state/store";
import { HourlyChart } from "../advisor/HourlyChart";
import { ShabbatCard, showShabbatCard } from "./ShabbatCard";

export function hourAt(cell: Cell, ms: number): Hour | undefined {
  return cell.hourly[nearestHourIndex(cell.hourly, new Date(ms))];
}

export function PlacePanel({ compact = false }: { compact?: boolean }) {
  const place = useApp((s) => s.place);
  const time = useApp((s) => s.time);
  const home = useApp((s) => s.home);
  const set = useApp((s) => s.set);
  const meta = useData((s) => s.meta);
  const { data: cell, isError, isLoading } = useCell(place?.cell);
  if (!place) return null;
  if (isError) return <p className="text-soft">{he.dataError}</p>;
  if (isLoading || !cell) return <Skeleton />;

  const ms = displayMs({ time });
  const h = hourAt(cell, ms);
  if (!h) return <p className="text-soft">{he.dataError}</p>;
  const isHome = home?.cell === place.cell && home.name === place.name;
  const night = ((x) => x >= 18 || x < 6)(ilParts(new Date(ms)).hour);
  const date = ilParts(new Date(ms)).date;
  const today = ilParts(new Date()).date;
  const isToday = date === today;
  const next12 = cell.hourly.filter((x) => { const t = Date.parse(x.at); return t >= ms - 1800_000 && t <= ms + 11 * 3600_000; });
  const clothing = isToday && !time ? { ...cell.derived.clothing, ...clothingFor(next12, profile()) } : clothingFor(next12, profile());
  const feelNote = feelExplain(h);

  return (
    <article className="space-y-4" aria-label={`מזג האוויר ב${place.name}`}>
      {/* 1. כותרת */}
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display truncate text-xl font-semibold">{place.name}</h2>
          <p className="text-xs text-soft">{meta ? he.forecastAt(hhmm(meta.run)) : ""}{time ? ` · ${whenLabel(ms)}` : ""}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" className="chip !min-h-0 !px-3 !py-1 text-sm" aria-pressed={isHome}
            onClick={() => set({ home: isHome ? null : place })}>{isHome ? `★ ${he.isHome}` : `☆ ${he.saveHome}`}</button>
        </div>
      </header>

      {/* 2. עכשיו */}
      <div className="flex items-center gap-4">
        <span className="text-5xl" aria-hidden>{night ? nightIcon(h.code) : CODE[h.code][0]}</span>
        <div>
          <div className="font-display num text-7xl leading-none font-semibold">{deg(lapse(h.t, cell, place))}</div>
          <div className="mt-1 text-[20px]">{he.feels} <span className="num">{deg(lapse(h.feel, cell, place))}</span> · {CODE[h.code][1]}</div>
          {feelNote && <div className="text-sm text-soft">{feelNote}</div>}
        </div>
      </div>
      {isToday && <p className="font-display text-lg leading-snug">{cell.derived.sentence}</p>}

      {showShabbatCard() && !compact && <ShabbatCard cell={cell} />}

      {/* 3. ההמלצה המרכזית */}
      <Card title={he.recommendation} tag={he.estimate}>
        <p className="font-display text-lg font-semibold">
          {CLOTHING_LABEL[clothing.level]}
          {clothing.items.length > 0 && <span className="font-normal"> + {clothing.items.map((i) => he.clothingItems[i]).join(", ")}</span>}
        </p>
        <p className="text-sm text-soft">{clothing.reason}</p>
      </Card>

      {compact ? null : (
        <>
          {/* 4. לעומת אתמול */}
          {isToday && cell.derived.vsYesterday && (
            <Card title={he.vsYesterday}><p>{cell.derived.vsYesterday.label}{Math.abs(cell.derived.vsYesterday.diffMax) >= 1.5 ? <> (<span className="num">{cell.derived.vsYesterday.diffMax > 0 ? "+" : ""}{Math.round(cell.derived.vsYesterday.diffMax)}°</span> במקסימום)</> : null}</p></Card>
          )}

          {/* 6. הגשם הבא */}
          {isToday && cell.derived.rainNext && (
            <Card title={he.rainNext} tag={he.estimate}>
              <p className="font-semibold">🌧️ {he.rainWindow(hhmm(cell.derived.rainNext.from), hhmm(cell.derived.rainNext.to))}</p>
              <p className="text-xs text-soft">{he.rainNote}</p>
            </Card>
          )}

          {/* 5. היום לפי חלקים + פס שעתי */}
          <Card title={`${dayLabel(date)} – ${he.dayParts}`}>
            <div className="grid grid-cols-4 gap-2 text-center">
              {dayParts(cell.hourly, date).map((p) => (
                <div key={p.id} className="rounded-xl bg-[color-mix(in_srgb,var(--atm-ink)_5%,transparent)] py-2">
                  <div className="text-xs text-soft">{p.label}</div>
                  <div className="text-2xl" aria-hidden>{CODE[p.code][0]}</div>
                  <div className="num font-semibold">{deg(p.t)}</div>
                  {p.rainProb >= 30 && <div className="num text-xs text-accent">{p.rainProb}%</div>}
                </div>
              ))}
            </div>
            <div className="mt-3"><HourlyChart hours={next12} /></div>
          </Card>

          {/* 7. השבוע */}
          <Card title={he.week}>
            <ul className="divide-y divide-[color-mix(in_srgb,var(--atm-ink)_8%,transparent)]">
              {cell.daily.map((d) => (
                <li key={d.date}>
                  <button type="button" className="flex w-full items-center gap-3 py-2 text-start hover:bg-[color-mix(in_srgb,var(--atm-ink)_4%,transparent)]"
                    onClick={() => set({ time: { from: new Date(Date.parse(`${d.date}T10:00:00Z`)).toISOString() } })}>
                    <span className="w-20 shrink-0">{dayLabel(d.date)}</span>
                    <span className="text-xl" aria-hidden>{CODE[d.code][0]}</span>
                    <span className="flex-1 text-sm text-soft">{d.rainProb >= 40 ? <span className="num">💧{d.rainProb}%</span> : CODE[d.code][1]}</span>
                    <span className="num text-soft">{deg(d.min)}</span>
                    <span className="num w-10 font-semibold">{deg(d.max)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          <p className="text-xs text-soft">{he.alertsUnavailable}</p>
        </>
      )}
    </article>
  );
}

/** תיקון גובה בין הנקודה לתא (16.3) – באבטיפוס רק כשהנקודה היא ישוב מוכר; בשלב 1 – לפי מודל הגובה */
function lapse(t: number, _cell: Cell, _p: { lat: number }) {
  return lapseCorrect(t, 0, 0);
}

function Card({ title, tag, children }: { title: string; tag?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-[color-mix(in_srgb,var(--glass)_50%,white_20%)] p-3 dark:bg-white/5">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-soft">{title}</h3>
        {tag && <span className="text-[11px] text-soft">{tag}</span>}
      </div>
      {children}
    </section>
  );
}

function Skeleton() {
  return (
    <div className="animate-pulse space-y-3" aria-busy>
      <div className="h-6 w-40 rounded bg-black/10" />
      <div className="h-20 w-56 rounded bg-black/10" />
      <div className="h-16 rounded-2xl bg-black/10" />
    </div>
  );
}
