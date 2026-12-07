/** חלון המקום ותתי־הרכיבים שלו (spec 5.4, 10) */
import { useState } from "react";
import { type DayRow, type HourRow, type Scenario, hhmm } from "../fixtures";
import { t as T } from "../texts";
import { CODE_LABEL, Ic, WxIcon } from "./Icons";
import { Deg, KindTag, Seg } from "./parts";

export function PlaceHeader({ sc, onClose }: { sc: Scenario; onClose?: () => void }) {
  return (
    <header className="flex items-start gap-2 ps-5 pe-3 pt-5">
      <div className="min-w-0 flex-1">
        <h2 className="l-title m-0 text-[22px] leading-tight">{sc.place.name}</h2>
        <div className="mt-1"><KindTag kind="forecast">{T.ui.updated(sc.updated)}</KindTag></div>
      </div>
      <button type="button" className="l-icon-btn" aria-label={T.ui.save}><Ic.star size={20} /></button>
      {onClose && <button type="button" className="l-icon-btn" aria-label={T.ui.close} onClick={onClose}><Ic.close size={20} /></button>}
    </header>
  );
}

export function PlaceHero({ sc }: { sc: Scenario }) {
  const n = sc.now;
  return (
    <div className="px-5">
      <div className="mt-3 flex items-end gap-4">
        <div className="l-hero l-num" aria-label={`${Math.round(n.t)} מעלות`}>{Math.round(n.t)}<sup>°</sup></div>
        <div className="flex flex-col gap-1 pb-2">
          <span className="text-accent"><WxIcon code={n.code} size={34} animated /></span>
          <span className="text-[15px]">{CODE_LABEL[n.code]} · {T.ui.feels} <Deg v={n.feel} className="text-[20px]" /></span>
        </div>
      </div>
      <p className="mt-3 mb-0 text-[17px] leading-snug">{sc.sentence}</p>
    </div>
  );
}

export function Wear({ sc }: { sc: Scenario }) {
  return (
    <div className="l-card-accent mx-5 mt-4 flex items-center gap-3 p-4">
      <span className="text-accent"><Ic.shirt size={28} /></span>
      <div className="min-w-0">
        <div className="l-label">{T.ui.whatToWear}</div>
        <div className="l-strong text-[17px] leading-snug">{sc.wear.title}</div>
        <div className="l-soft text-[14px]">{sc.wear.detail}</div>
      </div>
    </div>
  );
}

export function MiniCards({ sc }: { sc: Scenario }) {
  const items = [
    { k: T.ui.vsYesterday, v: sc.vsYesterday.text, icon: <Ic.thermo size={18} /> },
    { k: T.ui.nextRain, v: sc.nextRain, icon: <Ic.drop size={18} /> },
    { k: T.ui.bestWindow, v: sc.window.label, icon: <Ic.clock size={18} />, num: true },
  ];
  return (
    <div className="mx-5 mt-3 grid grid-cols-3 gap-2">
      {items.map((it) => (
        <div key={it.k} className="l-card p-3">
          <div className="l-label flex items-center gap-1.5"><span className="text-accent">{it.icon}</span>{it.k}</div>
          <div className={`mt-1 text-[15px] leading-snug l-strong ${it.num ? "l-num" : ""}`}>{it.v}</div>
        </div>
      ))}
    </div>
  );
}

/** גרף שעתי – הזמן זורם מימין לשמאל כמו הקריאה. טמפרטורה (קו) וגשם (עמודות). */
export function HourlyChart({ rows, highlight, band }: { rows: HourRow[]; highlight?: [number, number]; band?: [number, number] }) {
  const W = 360, H = 132, top = 26, bottom = 100;
  const ts = rows.map((r) => r.t);
  const lo = Math.min(...ts) - 1, hi = Math.max(...ts) + 1;
  const x = (i: number) => W - 12 - (i / (rows.length - 1)) * (W - 24);
  const y = (v: number) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
  const line = rows.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(r.t).toFixed(1)}`).join("");
  const area = `${line}L${x(rows.length - 1)},${bottom}L${x(0)},${bottom}Z`;
  const bw = (W - 24) / rows.length * 0.55;
  return (
    <svg className="l-chart block w-full" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${T.ui.hourly}: ${rows.filter((_, i) => i % 3 === 0).map((r) => `${r.label} ${Math.round(r.t)}°`).join(", ")}`}>
      <defs>
        <linearGradient id="l-area" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0.22" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {band && <rect className="band" x={0} width={W} y={y(Math.min(hi, band[1]))} height={Math.max(0, y(Math.max(lo, band[0])) - y(Math.min(hi, band[1])))} />}
      {highlight && <rect className="win" rx={6} x={x(highlight[1])} width={x(highlight[0]) - x(highlight[1])} y={top - 14} height={bottom - top + 18} />}
      <line className="grid" x1={0} x2={W} y1={bottom} y2={bottom} />
      {rows.map((r, i) => r.rain > 0.05 && (
        <rect key={r.off} className="rain" x={x(i) - bw / 2} width={bw} y={bottom - Math.min(26, r.rain * 9)} height={Math.min(26, r.rain * 9)} rx={1.5} />
      ))}
      <path className="t-area" d={area} />
      <path className="t-line" d={line} />
      <line className="now" x1={x(0)} x2={x(0)} y1={top - 10} y2={bottom} />
      {rows.map((r, i) => i % 3 === 0 && (
        <g key={r.off}>
          <text x={x(i)} y={y(r.t) - 8} textAnchor="middle" style={{ fill: "var(--ink)", fontWeight: 600 }}>{Math.round(r.t)}°</text>
          <text x={x(i)} y={H - 10} textAnchor="middle">{i === 0 ? T.ui.now : r.label}</text>
        </g>
      ))}
    </svg>
  );
}

/** צבע לטמפרטורה מתוך סולם הטוקנים */
export function tempColor(v: number): string {
  const stops = [2, 11, 19, 27, 35];
  if (v <= stops[0]!) return "var(--ramp-t1)";
  for (let i = 1; i < stops.length; i++) if (v <= stops[i]!) {
    const f = Math.round(((v - stops[i - 1]!) / (stops[i]! - stops[i - 1]!)) * 100);
    return `color-mix(in oklab, var(--ramp-t${i + 1}) ${f}%, var(--ramp-t${i}))`;
  }
  return "var(--ramp-t5)";
}

export function WeekList({ days }: { days: DayRow[] }) {
  const lo = Math.min(...days.map((d) => d.min)), hi = Math.max(...days.map((d) => d.max));
  const pct = (v: number) => ((v - lo) / Math.max(1, hi - lo)) * 100;
  return (
    <ul className="m-0 list-none p-0" aria-label={T.ui.week}>
      {days.map((d) => (
        <li key={d.d} className="flex items-center gap-3 py-2.5 l-rule first:border-t-0" style={{ borderTop: d.d === 0 ? "none" : undefined }}>
          <div className="w-[64px] shrink-0">
            <div className={d.d === 0 ? "l-strong" : ""}>{d.label}</div>
            {d.shabbat && <div className="l-soft text-[12.5px] leading-tight">{d.shabbat}</div>}
          </div>
          <span className="text-accent"><WxIcon code={d.code} size={24} /></span>
          <span className="w-[42px] text-[13px] l-soft">{d.rainProb >= 30 && <><span className="l-num">{d.rainProb}%</span></>}</span>
          <Deg v={d.min} className="w-[30px] l-soft text-[15px]" />
          <div className="l-range-bar flex-1">
            <i style={{ right: `${pct(d.min)}%`, left: `${100 - pct(d.max)}%`, background: `linear-gradient(to left, ${tempColor(d.min)}, ${tempColor(d.max)})` }} />
          </div>
          <Deg v={d.max} className="w-[30px] text-[15px] l-strong" />
        </li>
      ))}
    </ul>
  );
}

export function DayCards({ days, n = 4 }: { days: DayRow[]; n?: number }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
      {days.slice(0, n).map((d) => (
        <div key={d.d} className={`p-3 text-center ${d.d === 0 ? "l-card-accent" : "l-card"}`}>
          <div className={`text-[14px] ${d.d === 0 ? "l-strong" : "l-soft"}`}>{d.label}</div>
          <div className="my-2 flex justify-center text-accent"><WxIcon code={d.code} size={30} animated={d.d === 0} /></div>
          <div className="flex items-baseline justify-center gap-1.5">
            <Deg v={d.max} className="text-[22px]" /><Deg v={d.min} className="l-soft text-[15px]" />
          </div>
          <div className="mt-1 h-[18px] text-[12.5px] l-soft">{d.rainProb >= 30 ? <><Ic.drop size={12} className="inline align-[-1px]" /> <span className="l-num">{d.rainProb}%</span></> : d.shabbat ? d.shabbat.replace(T.ui.shabbatIn, "שבת") : ""}</div>
        </div>
      ))}
    </div>
  );
}

export function PlaceTabs({ sc }: { sc: Scenario }) {
  const [tab, setTab] = useState<"today" | "week">("today");
  return (
    <div className="mx-5 mt-4">
      <Seg label={T.ui.hourly} value={tab} onChange={setTab} options={[{ k: "today", label: T.ui.today }, { k: "week", label: T.ui.week }]} />
      <div className="mt-3">
        {tab === "today" ? <HourlyChart rows={sc.next24} /> : <WeekList days={sc.days} />}
      </div>
    </div>
  );
}

/** שורת תקציר – בראש החלון כשיש שיחה */
export function CompactPlace({ sc, onClose }: { sc: Scenario; onClose?: () => void }) {
  return (
    <header className="flex items-center gap-3 ps-5 pe-3 pt-4 pb-3">
      <span className="text-accent"><WxIcon code={sc.now.code} size={30} /></span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <h2 className="l-title m-0 text-[18px]">{sc.place.name}</h2>
          <Deg v={sc.now.t} className="text-[22px]" />
          <span className="l-soft text-[14px]">{T.ui.feels} <Deg v={sc.now.feel} /></span>
        </div>
        <div className="l-soft truncate text-[14px]">{sc.sentence}</div>
      </div>
      {onClose && <button type="button" className="l-icon-btn" aria-label={T.ui.close} onClick={onClose}><Ic.close size={20} /></button>}
    </header>
  );
}

export function PlaceSkeleton() {
  return (
    <div className="px-5 pt-5" aria-busy="true" aria-label={T.ui.loadingPlace}>
      <div className="l-skel h-[22px] w-[45%]" />
      <div className="l-skel mt-2 h-[14px] w-[30%]" />
      <div className="mt-5 flex items-end gap-4"><div className="l-skel h-[72px] w-[110px]" style={{ borderRadius: 14 }} /><div className="l-skel mb-2 h-[16px] w-[38%]" /></div>
      <div className="l-skel mt-4 h-[16px] w-[90%]" /><div className="l-skel mt-2 h-[16px] w-[70%]" />
      <div className="l-skel mt-5 h-[76px] w-full" style={{ borderRadius: "var(--r-card)" }} />
      <div className="mt-3 grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <div key={i} className="l-skel h-[64px]" style={{ borderRadius: "var(--r-card)" }} />)}</div>
    </div>
  );
}

export const shortTime = (sc: Scenario, off: number) => hhmm(sc.ctx.nowH + off);
