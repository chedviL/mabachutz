/** חלון המקום – הרכיב המרכזי (spec 5.4). כל הכרטיסים מחושבים מהקובץ הסטטי, בלי AI. */
import { alertsFor, nearestObs } from "@mabachutz/advisor";
import type { Alert, Cell, Day, Hour } from "@mabachutz/core/contracts";
import { CLOTHING_LABEL, clothingFor } from "@mabachutz/core/rules";
import { ilParts, nearestHourIndex } from "@mabachutz/core/time";
import { useState } from "react";
import { he, CODE_LABEL } from "../../i18n/he";
import { profile } from "../../lib/advisor";
import { todOf } from "../../lib/atmosphere";
import { useCell, useData, useObs } from "../../lib/data";
import { dayLabel, hhmm, whenLabel } from "../../lib/format";
import { type CtxPlace, displayMs, useApp } from "../../state/store";
import { Ic, WxIcon } from "../../ui/Icons";
import { Deg, KindTag, Seg } from "../../ui/parts";
import { AlertCard } from "../alerts/Alerts";
import { HourlyChart, tempColor } from "../advisor/HourlyChart";
import { ShabbatCard, showShabbatCard } from "./ShabbatCard";

export function hourAt(cell: Cell, ms: number): Hour | undefined {
  return cell.hourly[nearestHourIndex(cell.hourly, new Date(ms))];
}
const isNight = (ms: number) => todOf(ms) === "night";

export function usePlaceAlerts(place: CtxPlace | null): Alert[] {
  const meta = useData((s) => s.meta);
  if (!meta?.alerts?.length || !place) return [];
  return alertsFor({ id: place.id ?? `pt_${place.cell}`, name: place.name, lat: place.lat, lon: place.lon, alt: [], kind: "city", cell: place.cell }, meta.alerts, new Date(), false);
}

export function PlacePanel({ onClose }: { onClose: () => void }) {
  const place = useApp((s) => s.place);
  const time = useApp((s) => s.time);
  const { data: cell, isError, refetch } = useCell(place?.cell);
  const alerts = usePlaceAlerts(place);
  if (!place) return null;
  if (isError) return <><PlaceHeader place={place} onClose={onClose} /><ErrorNote onRetry={() => void refetch()} /></>;
  if (!cell) return <PlaceSkeleton />;
  const ms = displayMs({ time });
  const h = hourAt(cell, ms);
  if (!h) return <><PlaceHeader place={place} onClose={onClose} /><ErrorNote onRetry={() => void refetch()} /></>;
  const isNow = !time;
  const today = ilParts(new Date()).date;
  const date = ilParts(new Date(ms)).date;

  return (
    <article aria-label={`מזג האוויר ב${place.name}`}>
      <PlaceHeader place={place} onClose={onClose} />
      {alerts.length > 0 && <div className="mx-5 mt-3 flex flex-col gap-2">{alerts.slice(0, 2).map((a) => <AlertCard key={a.id} a={a} compact />)}{alerts.length > 2 && <span className="text-[13px] l-soft">{he.alerts.more(alerts.length - 2)}</span>}</div>}
      <PlaceHero cell={cell} h={h} ms={ms} isNow={isNow} place={place} />
      <Wear cell={cell} ms={ms} isNow={isNow} />
      {date === today && <MiniCards cell={cell} h={h} />}
      {showShabbatCard() && <div className="mx-5 mt-3"><ShabbatCard cell={cell} /></div>}
      <PlaceTabs cell={cell} ms={ms} />
      <Footnote />
    </article>
  );
}

function ErrorNote({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="mx-5 mt-4 l-card p-4">
      <p className="m-0">{he.dataError}</p>
      <button type="button" className="l-chip mt-3" onClick={onRetry}>{he.retry}</button>
    </div>
  );
}

export function PlaceHeader({ place, onClose }: { place: CtxPlace; onClose?: () => void }) {
  const home = useApp((s) => s.home);
  const time = useApp((s) => s.time);
  const set = useApp((s) => s.set);
  const meta = useData((s) => s.meta);
  const isHome = home?.cell === place.cell && home.name === place.name;
  return (
    <header className="flex items-start gap-1 ps-5 pe-2 pt-4">
      <div className="min-w-0 flex-1 pt-1">
        <h2 className="l-title m-0 truncate text-[23px] leading-tight">{place.name}</h2>
        <div className="mt-1 flex flex-wrap items-center gap-x-3">
          <KindTag kind="forecast">{meta ? he.updated(hhmm(meta.run)) : ""}</KindTag>
          {time && <span className="text-[13px] l-soft">{he.showing}: {whenLabel(Date.parse(time.from))}</span>}
        </div>
      </div>
      <button type="button" className="l-icon-btn" aria-pressed={isHome} aria-label={isHome ? he.isHome : he.saveHome} title={isHome ? he.isHome : he.saveHome}
        onClick={() => set({ home: isHome ? null : place })}>
        <Ic.star size={20} style={isHome ? { fill: "currentColor", color: "var(--accent)" } : undefined} />
      </button>
      {onClose && <button type="button" className="l-icon-btn" aria-label={he.close} onClick={onClose}><Ic.close size={20} /></button>}
    </header>
  );
}

function PlaceHero({ cell, h, ms, isNow, place }: { cell: Cell; h: Hour; ms: number; isNow: boolean; place: CtxPlace }) {
  const { data: obs } = useObs();
  const ob = isNow ? nearestObs(obs, place, new Date()) : null;
  return (
    <div className="px-5">
      <div className="mt-3 flex items-end gap-4">
        <div className="l-hero l-num" aria-label={`${Math.round(h.t)} מעלות`}>{Math.round(h.t)}<sup>°</sup></div>
        <div className="flex flex-col gap-1 pb-2">
          <span className="text-accent"><WxIcon code={h.code} night={isNight(ms)} size={34} animated /></span>
          <span className="text-[15px]">{CODE_LABEL[h.code]} · {he.feels} <Deg v={h.feel} className="text-[19px]" /></span>
        </div>
      </div>
      {ob && (
        <p className="mt-2 mb-0 flex flex-wrap items-center gap-x-2 text-[14px]">
          <KindTag kind="observation"><Deg v={ob.o.t} /></KindTag>
          <span className="l-soft">{he.measured(Math.max(1, Math.round(ob.ageMin)), Math.round(ob.km))}</span>
        </p>
      )}
      {isNow && <p className="mt-3 mb-0 text-[17px] leading-snug">{cell.derived.sentence}</p>}
    </div>
  );
}

function Wear({ cell, ms, isNow }: { cell: Cell; ms: number; isNow: boolean }) {
  const next = cell.hourly.filter((x) => { const t = Date.parse(x.at); return t >= ms - 1800_000 && t <= ms + 11 * 3600_000; });
  const c = isNow ? { ...cell.derived.clothing, ...clothingFor(next, profile()) } : clothingFor(next, profile());
  return (
    <div className="l-card-accent mx-5 mt-4 flex items-center gap-3 p-4">
      <span className="text-accent"><Ic.shirt size={28} /></span>
      <div className="min-w-0">
        <div className="l-label">{he.whatToWear}</div>
        <div className="l-strong text-[17px] leading-snug">
          {CLOTHING_LABEL[c.level]}
          {c.items.length > 0 && <span className="font-normal"> + {c.items.map((i) => he.clothingItems[i]).join(" ו")}</span>}
        </div>
        <div className="l-soft text-[14px] leading-snug">{c.reason}</div>
      </div>
    </div>
  );
}

function MiniCards({ cell, h }: { cell: Cell; h: Hour }) {
  const vs = cell.derived.vsYesterday;
  const rn = cell.derived.rainNext;
  const items = [
    { k: he.vsYesterday, v: vs ? vs.label : "—", icon: <Ic.thermo size={17} /> },
    { k: he.nextRain, v: rn ? `${hhmm(rn.from)}–${hhmm(rn.to)}` : he.noRainSoon, icon: <Ic.drop size={17} />, num: !!rn, small: !rn },
    { k: he.wind, v: `${Math.round(h.wind)} קמ"ש`, icon: <Ic.windArrow deg={h.windDir} size={17} /> },
  ];
  return (
    <div className="mx-5 mt-3 grid grid-cols-3 gap-2">
      {items.map((it) => (
        <div key={it.k} className="l-card p-3">
          <div className="l-label flex items-center gap-1.5"><span className="text-accent">{it.icon}</span>{it.k}</div>
          <div className={`mt-1 leading-snug l-strong ${it.small ? "text-[13.5px]" : "text-[15px]"} ${it.num ? "l-num" : ""}`}>{it.v}</div>
        </div>
      ))}
    </div>
  );
}

function PlaceTabs({ cell, ms }: { cell: Cell; ms: number }) {
  const [tab, setTab] = useState<"today" | "week">("today");
  const rows = cell.hourly.filter((x) => { const t = Date.parse(x.at); return t >= ms - 1800_000 && t <= ms + 24 * 3600_000; });
  return (
    <div className="mx-5 mt-5">
      <Seg label={he.hourly} value={tab} onChange={setTab} options={[{ k: "today", label: he.hourly }, { k: "week", label: he.week }]} />
      <div className="mt-3">
        {tab === "today" ? <HourlyChart hours={rows} /> : <WeekList days={cell.daily} />}
      </div>
    </div>
  );
}

export function WeekList({ days }: { days: Day[] }) {
  const set = useApp((s) => s.set);
  if (!days.length) return null;
  const lo = Math.min(...days.map((d) => d.min)), hi = Math.max(...days.map((d) => d.max));
  const pct = (v: number) => ((v - lo) / Math.max(1, hi - lo)) * 100;
  const today = ilParts(new Date()).date;
  return (
    <ul className="m-0 list-none p-0" aria-label={he.week}>
      {days.map((d, i) => (
        <li key={d.date} style={{ borderTop: i ? "1px solid var(--line)" : "none" }}>
          <button type="button" className="l-row flex w-full items-center gap-3 py-2.5 text-start"
            onClick={() => set({ time: d.date === today ? null : { from: new Date(Date.parse(`${d.date}T10:00:00Z`)).toISOString() } })}
            aria-label={`${dayLabel(d.date)}: ${CODE_LABEL[d.code]}, ${Math.round(d.min)} עד ${Math.round(d.max)} מעלות${d.rainProb >= 30 ? `, סיכוי לגשם ${d.rainProb}%` : ""}`}>
            <span className={`w-[70px] shrink-0 ${d.date === today ? "l-strong" : ""}`}>{dayLabel(d.date)}</span>
            <span className="text-accent"><WxIcon code={d.code} size={24} /></span>
            <span className="w-[42px] text-[13px] l-soft">{d.rainProb >= 30 && <span className="l-num">{d.rainProb}%</span>}</span>
            <Deg v={d.min} className="w-[30px] l-soft text-[15px]" />
            <span className="l-range-bar flex-1" aria-hidden>
              <i style={{ right: `${pct(d.min)}%`, left: `${100 - pct(d.max)}%`, background: `linear-gradient(to left, ${tempColor(d.min)}, ${tempColor(d.max)})` }} />
            </span>
            <Deg v={d.max} className="w-[30px] text-[15px] l-strong" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Footnote() {
  const meta = useData((s) => s.meta);
  if (!meta) return null;
  return (
    <p className="mx-5 mt-4 mb-5 text-[12.5px] l-soft">
      {he.sourceName["open-meteo"]} · {he.kinds.forecast} · {he.updated(hhmm(meta.run))}
      {meta.alertsOk === false && <><br />{he.alerts.unavailable}</>}
    </p>
  );
}

/** שורת תקציר – בראש החלון כשיש שיחה */
export function CompactPlace({ onClose }: { onClose?: () => void }) {
  const place = useApp((s) => s.place);
  const time = useApp((s) => s.time);
  const set = useApp((s) => s.set);
  const { data: cell } = useCell(place?.cell);
  if (!place) return null;
  const ms = displayMs({ time });
  const h = cell ? hourAt(cell, ms) : undefined;
  return (
    <header className="flex items-center gap-3 ps-5 pe-2 pt-3 pb-3">
      {h && <span className="text-accent"><WxIcon code={h.code} night={isNight(ms)} size={30} /></span>}
      <button type="button" className="min-w-0 flex-1 text-start" onClick={() => set({ msgs: [], askTime: null, range: null })} title={he.back}>
        <div className="flex items-baseline gap-2">
          <h2 className="l-title m-0 truncate text-[18px]">{place.name}</h2>
          {h && <Deg v={h.t} className="text-[21px]" />}
          {h && <span className="l-soft text-[14px] whitespace-nowrap">{he.feels} <Deg v={h.feel} /></span>}
        </div>
        {cell && !time && <div className="l-soft truncate text-[14px]">{cell.derived.sentence}</div>}
        {time && <div className="l-soft truncate text-[14px]">{he.showing}: {whenLabel(ms)}</div>}
      </button>
      {onClose && <button type="button" className="l-icon-btn" aria-label={he.close} onClick={onClose}><Ic.close size={20} /></button>}
    </header>
  );
}

export function PlaceSkeleton() {
  return (
    <div className="px-5 pt-5" aria-busy="true" aria-label="טוענים את התחזית למקום">
      <div className="l-skel h-[22px] w-[45%]" />
      <div className="l-skel mt-2 h-[14px] w-[30%]" />
      <div className="mt-5 flex items-end gap-4"><div className="l-skel h-[72px] w-[110px]" style={{ borderRadius: 14 }} /><div className="l-skel mb-2 h-[16px] w-[38%]" /></div>
      <div className="l-skel mt-4 h-[16px] w-[90%]" /><div className="l-skel mt-2 h-[16px] w-[70%]" />
      <div className="l-skel mt-5 h-[76px] w-full" style={{ borderRadius: "var(--r-card)" }} />
      <div className="mt-3 grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <div key={i} className="l-skel h-[64px]" style={{ borderRadius: "var(--r-card)" }} />)}</div>
    </div>
  );
}
