/** תשובות היועץ – קצרה כברירת מחדל, עשירה לפי בקשה (spec 9.5, 9.15) */
import type { Scenario } from "../fixtures";
import { t as T } from "../texts";
import { HourlyChart, shortTime } from "./Place";
import { Chips, Deg, KindTag, Mark, Words } from "./parts";

export function QBubble({ q }: { q: string }) {
  return (
    <div className="flex justify-end">
      <div className="l-card max-w-[85%] px-4 py-2.5 text-[16px]" aria-label={`${T.ui.you}: ${q}`}>{q}</div>
    </div>
  );
}

function Actions({ items }: { items: string[] }) {
  return <>{items.map((a) => <span key={a} className="l-action"><span className="pulse" aria-hidden />{T.ui.mapDid}: {a}</span>)}</>;
}

export function ShortAnswer({ sc, onAsk, animate = true }: { sc: Scenario; onAsk?: (q: string) => void; animate?: boolean }) {
  const s = sc.short;
  return (
    <div className="flex gap-3" aria-live="polite">
      <Mark />
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[17px] leading-relaxed">{animate ? <Words text={s.a} /> : s.a}</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <KindTag kind={s.kind}>{T.ui.updated(sc.updated)}</KindTag>
          <Actions items={s.actions} />
        </div>
        <div className="mt-3"><Chips items={s.followUps} onPick={onAsk} /></div>
      </div>
    </div>
  );
}

/** המחשת גשם: עמודות לפי שעה, ומתי מתייבש */
export function RainViz({ sc }: { sc: Scenario }) {
  const rows = sc.next24.slice(0, 9);
  const word = (r: number) => (r >= 2 ? 3 : r >= 0.6 ? 2 : r >= 0.12 ? 1 : 0);
  const dryFrom = rows.findIndex((r) => r.rain < 0.12);
  return (
    <div className="l-card p-4" role="img" aria-label={rows.map((r) => `${r.label} ${T.ui.rainWord[word(r.rain)]}`).join(", ")}>
      <div className="flex h-[92px] items-end gap-1.5">
        {rows.map((r, i) => {
          const w = word(r.rain);
          return (
            <div key={r.off} className="relative flex flex-1 flex-col items-center justify-end" style={{ height: "100%" }}>
              {i === dryFrom && <span className="absolute -top-0.5 whitespace-nowrap text-[12.5px] text-accent l-strong">{T.ui.rainWord[0]}</span>}
              <div
                style={{
                  width: "100%", maxWidth: 22, borderRadius: 6,
                  height: w === 0 ? 4 : 18 + w * 20,
                  background: w === 0 ? "color-mix(in oklab, var(--ink) 14%, transparent)" : `var(--ramp-r${w})`,
                  opacity: w === 0 ? 1 : 0.9,
                  transition: "height var(--t-slow) var(--ease-out)",
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-1.5">
        {rows.map((r, i) => <div key={r.off} className="flex-1 text-center text-[12px] l-soft l-num">{i === 0 ? T.ui.now : r.label.slice(0, 2)}</div>)}
      </div>
      <div className="mt-3 flex items-center gap-4 text-[12.5px] l-soft">
        {[1, 2, 3].map((w) => <span key={w} className="flex items-center gap-1.5"><i style={{ width: 10, height: 10, borderRadius: 3, background: `var(--ramp-r${w})` }} />{T.ui.rainWord[w]}</span>)}
      </div>
    </div>
  );
}

export function ComfortViz({ sc }: { sc: Scenario }) {
  const from = Math.max(0, sc.rich.range[0] - 2);
  const rows = sc.hours.filter((r) => r.off >= from && r.off < from + 14);
  return (
    <div className="l-card px-3 pb-1 pt-3">
      <HourlyChart rows={rows} highlight={[sc.rich.range[0] - from, sc.rich.range[1] - from - 1]} band={[18, 24]} />
    </div>
  );
}

export function RichAnswer({ sc, onAsk, animate = true }: { sc: Scenario; onAsk?: (q: string) => void; animate?: boolean }) {
  const r = sc.rich;
  return (
    <div className="flex gap-3" aria-live="polite">
      <Mark />
      <div className="min-w-0 flex-1">
        <div className="l-display text-[30px] leading-tight">{r.headline}</div>
        <p className="mb-0 mt-1.5 text-[16.5px] leading-relaxed">{animate ? <Words text={r.detail} delay={150} /> : r.detail}</p>
        <div className="mt-3">{r.viz === "rain" ? <RainViz sc={sc} /> : <ComfortViz sc={sc} />}</div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <KindTag kind="forecast">{T.ui.updated(sc.updated)}</KindTag>
          <Actions items={r.actions} />
        </div>
        <div className="mt-3"><Chips items={r.followUps} onPick={onAsk} /></div>
      </div>
    </div>
  );
}

export function MarksAnswer({ sc }: { sc: Scenario }) {
  return (
    <div className="flex gap-3">
      <Mark />
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[17px] leading-relaxed"><Words text={sc.marks.a} /></p>
        <div className="mt-3"><CompareTable sc={sc} /></div>
        <div className="mt-2.5 flex flex-wrap gap-2"><KindTag kind="forecast" /><Actions items={[T.ui.highlight, T.ui.compare]} /></div>
      </div>
    </div>
  );
}

export function CompareTable({ sc }: { sc: Scenario }) {
  const c = sc.marks.compare;
  const rows: [string, (x: (typeof c)[number]) => React.ReactNode][] = [
    [T.ui.now, (x) => <Deg v={x.t} className="text-[20px]" />],
    [T.ui.feels, (x) => <Deg v={x.feel} />],
    [T.ui.rainProb, (x) => <span className="l-num">{x.rainProb}%</span>],
  ];
  return (
    <table className="w-full border-collapse text-[15px]">
      <caption className="sr-only">{T.ui.compare}</caption>
      <thead>
        <tr>
          <th className="w-[34%]" />
          {c.map((x, i) => (
            <th key={x.p.name} scope="col" className="pb-2 text-start font-normal">
              <span className="inline-flex items-center gap-2"><span className="l-cmp l-num" style={{ width: 22, height: 22, fontSize: 12, boxShadow: "none" }}>{i + 1}</span><span className="l-strong">{x.p.name}</span></span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([k, f]) => (
          <tr key={k} className="l-rule" style={{ borderTop: "1px solid var(--line)" }}>
            <th scope="row" className="py-2 text-start font-normal l-soft">{k}</th>
            {c.map((x) => <td key={x.p.name} className="py-2">{f(x)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Thinking() {
  return (
    <div className="flex items-center gap-3" role="status">
      <Mark thinking />
      <span className="l-soft text-[15.5px]">{T.ui.thinking}</span>
      <span className="l-dots" aria-hidden><i /><i /><i /></span>
    </div>
  );
}

export const timeAt = shortTime;
