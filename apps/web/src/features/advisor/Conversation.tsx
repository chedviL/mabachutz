/** השיחה – בתוך חלון המקום (spec 5.4.10). קצרה כברירת מחדל, עשירה לפי בקשה (9.15). בלוקים לפי 17.4. */
import type { AdvisorResponse, Block, MapAction } from "@mabachutz/core/contracts";
import { ilParts } from "@mabachutz/core/time";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { CODE_LABEL, he } from "../../i18n/he";
import { answerClarify, sendQuestion } from "../../lib/advisor";
import { useCell, useData } from "../../lib/data";
import { dayLabel, hhmm, whenLabel } from "../../lib/format";
import { type Msg, useApp } from "../../state/store";
import { Ic, WxIcon } from "../../ui/Icons";
import { Deg, KindTag, Mark, Words, enter } from "../../ui/parts";
import { AlertCard } from "../alerts/Alerts";
import { runActions } from "../map/actions";
import { HourlyChart } from "./HourlyChart";

export function Conversation() {
  const msgs = useApp((s) => s.msgs);
  const busy = useApp((s) => s.busy);
  const end = useRef<HTMLDivElement>(null);
  const [slow, setSlow] = useState(false);
  const lastId = msgs[msgs.length - 1]?.id;

  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [msgs.length, busy]);
  useEffect(() => {
    if (!busy) { setSlow(false); return; }
    const t = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(t);
  }, [busy]);

  if (msgs.length === 0 && !busy) return null;
  return (
    <section aria-label="שיחה" className="flex flex-col gap-4 px-5 pb-4 pt-4">
      <AnimatePresence initial={false}>
        {msgs.map((m) => (
          <motion.div key={m.id} {...enter}>
            {m.role === "user" ? <QBubble q={m.text} /> : <AdvisorMsg m={m} fresh={m.id === lastId} />}
          </motion.div>
        ))}
      </AnimatePresence>
      {busy && (
        <div className="flex items-center gap-3" role="status">
          <Mark thinking />
          <span className="l-soft text-[15.5px]">{slow ? he.stillThinking : he.thinking}</span>
          <span className="l-dots" aria-hidden><i /><i /><i /></span>
        </div>
      )}
      <div ref={end} />
    </section>
  );
}

function QBubble({ q }: { q: string }) {
  return (
    <div className="flex justify-end">
      <div className="l-bubble max-w-[85%] px-4 py-2.5 text-[16px]"><span className="sr-only">{he.you}: </span>{q}</div>
    </div>
  );
}

function AdvisorMsg({ m, fresh }: { m: Msg; fresh: boolean }) {
  const set = useApp((s) => s.set);
  if (m.error || !m.res) {
    return (
      <div className="flex gap-3" aria-live="polite">
        <Mark />
        <div className="min-w-0 flex-1">
          <p className="m-0 l-soft">{m.text}</p>
          {m.q && <button type="button" className="l-chip mt-2" onClick={() => { set({ msgs: useApp.getState().msgs.filter((x) => x.id !== m.id) }); void sendQuestion(m.q!, { silent: true }); }}>{he.retry}</button>}
        </div>
      </div>
    );
  }
  const { res } = m;
  // אזהרה רשמית – ראשונה (כלל 7)
  const blocks = [...res.blocks.filter((b) => b.type === "alert"), ...res.blocks.filter((b) => b.type !== "alert")];
  return (
    <div className="flex gap-3" aria-live={fresh ? "polite" : undefined}>
      <Mark />
      <div className="min-w-0 flex-1 space-y-2.5">
        {blocks.map((b, i) => <BlockView key={i} b={b} q={m.q ?? ""} fresh={fresh} res={res} />)}
        <div className="flex flex-wrap items-center gap-2">
          <Provenance res={res} />
          {!m.heldActions && fresh && <ActionNotes actions={res.actions} />}
          {m.heldActions && (
            <button type="button" className="l-chip" style={{ minHeight: 32, fontSize: 13.5 }}
              onClick={() => { runActions(res.actions); set({ msgs: useApp.getState().msgs.map((x) => (x.id === m.id ? { ...x, heldActions: false } : x)) }); }}>
              <Ic.pin size={15} />{he.showOnMap}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** תחזית / הערכה – במילים, בלי מונחים טכניים */
function Provenance({ res }: { res: AdvisorResponse }) {
  const meta = useData((s) => s.meta);
  if (res.intent === "out_of_scope" || res.blocks.some((b) => b.type === "clarify")) return null;
  const estimate = ["clothing", "activity", "shabbat", "compare", "where"].includes(res.intent);
  return <KindTag kind={estimate ? "estimate" : "forecast"}>{meta ? he.updated(hhmm(meta.run)) : null}</KindTag>;
}

function ActionNotes({ actions }: { actions: MapAction[] }) {
  const places = useData((s) => s.places);
  const notes = actions.flatMap((a): string[] => {
    switch (a.type) {
      case "show_layer": return a.layer === "rain" || a.layer === "temperature" || a.layer === "clouds" ? [`שכבת ${he.layers[a.layer]}`] : [];
      case "fly_to": { const p = places.find((x) => x.id === a.place); return p ? [p.name] : []; }
      case "compare": return ["השוואה"];
      case "set_time": return [whenLabel(Date.parse(a.from))];
      case "fit": return a.israel ? ["כל הארץ"] : [];
      default: return [];
    }
  });
  if (!notes.length) return null;
  return <span className="l-action"><span className="pulse" aria-hidden />{he.mapDid}: {notes.join(" · ")}</span>;
}

function BlockView({ b, q, fresh, res }: { b: Block; q: string; fresh: boolean; res: AdvisorResponse }) {
  const busy = useApp((s) => s.busy);
  switch (b.type) {
    case "headline": return <p className="l-answer-head m-0">{b.text}</p>;
    case "text": return <p className="m-0 text-[16px] leading-relaxed">{fresh ? <Words text={b.text} delay={120} /> : b.text}</p>;
    case "recommendation": return <p className="l-card-accent m-0 p-3">{b.text}</p>;
    case "alert": return <AlertCard a={b} compact />;
    case "clarify": return (
      <div>
        <p className="l-answer-head m-0">{b.text}</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {b.options.map((o) => (
            <button key={o.value} type="button" className="l-chip" onClick={() => answerClarify(o.value, q)}>
              {o.value === "__geo" ? <><Ic.locate size={16} />{he.myLocation}</> : o.label}
            </button>
          ))}
        </div>
      </div>
    );
    case "hourly_chart": return <More><ChartBlock cell={b.cell} from={b.from} to={b.to} range={res.time ?? null} /></More>;
    case "compare_table": return <CompareTable b={b} />;
    case "day_cards": return <DayCards cell={b.cell} dates={b.dates} />;
    case "sources": return null;
    case "followups": return (
      <div className="flex flex-wrap gap-2 pt-1">
        {b.items.map((f) => <button key={f} type="button" disabled={busy} className="l-chip" style={{ minHeight: 36, fontSize: 14.5 }} onClick={() => void sendQuestion(f)}>{f}</button>)}
      </div>
    );
  }
}

function More({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" className="l-link inline-flex items-center gap-1 text-[14px]" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? he.lessDetails : he.moreDetails}
        <Ic.chevron size={14} style={{ transform: open ? "rotate(90deg)" : "rotate(-90deg)", transition: "transform var(--t-fast)" }} />
      </button>
      <AnimatePresence initial={false}>
        {open && <motion.div {...enter} className="l-card mt-2 px-2 pt-2">{children}</motion.div>}
      </AnimatePresence>
    </div>
  );
}

function ChartBlock({ cell, from, to, range }: { cell: string; from: string; to: string; range: { from: string; to?: string | undefined } | null }) {
  const { data } = useCell(cell);
  if (!data) return null;
  const a = Date.parse(from) - 1800_000, z = Date.parse(to) + 1800_000;
  const hs = data.hourly.filter((h) => { const t = Date.parse(h.at); return t >= a && t <= z; });
  return <HourlyChart hours={hs} highlight={range} height={120} />;
}

function CompareTable({ b }: { b: Extract<Block, { type: "compare_table" }> }) {
  const rows: [string, (x: (typeof b.rows)[number]) => React.ReactNode][] = [
    [he.compare.t, (x) => <Deg v={x.t} className="text-[19px]" />],
    [he.compare.feel, (x) => <Deg v={x.feel} />],
    [he.compare.rain, (x) => <span className="l-num">{Math.round(x.rainProb)}%</span>],
    [he.compare.wind, (x) => <span><span className="l-num">{Math.round(x.wind)}</span> קמ"ש</span>],
  ];
  return (
    <div className="l-card px-3 py-2">
      <table className="w-full border-collapse text-[15px]">
        <caption className="sr-only">השוואה · {whenLabel(Date.parse(b.at))}</caption>
        <thead>
          <tr>
            <th className="w-[30%]" />
            {b.rows.map((x, i) => (
              <th key={x.id} scope="col" className="pb-2 text-start font-normal">
                <span className="inline-flex items-center gap-1.5">
                  <span className="l-cmp l-num" style={{ width: 22, height: 22, fontSize: 12, boxShadow: "none" }}>{i + 1}</span>
                  <span className="l-strong">{x.name}</span>
                </span>
                {b.best === x.id && <div className="mt-0.5 text-[12px] text-accent">{he.compare.best}</div>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, f]) => (
            <tr key={k} style={{ borderTop: "1px solid var(--line)" }}>
              <th scope="row" className="py-1.5 text-start font-normal l-soft text-[14px]">{k}</th>
              {b.rows.map((x) => <td key={x.id} className="py-1.5">{f(x)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DayCards({ cell, dates }: { cell: string; dates: string[] }) {
  const { data } = useCell(cell);
  const set = useApp((s) => s.set);
  if (!data) return null;
  const days = dates.map((d) => data.daily.find((x) => x.date === d)).filter((d): d is NonNullable<typeof d> => !!d);
  if (!days.length) return null;
  const today = ilParts(new Date()).date;
  const n = Math.min(4, days.length);
  return (
    <div className="l-scroll-x -mx-1 px-1">
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(${days.length > n ? "84px" : "0"}, 1fr))` }}>
        {days.map((d) => (
          <button key={d.date} type="button" className={`l-daycard p-2.5 text-center ${d.date === today ? "l-card-accent" : "l-card"}`}
            onClick={() => set({ time: d.date === today ? null : { from: new Date(Date.parse(`${d.date}T10:00:00Z`)).toISOString() } })}
            aria-label={`${dayLabel(d.date)}: ${CODE_LABEL[d.code]}, ${Math.round(d.min)}–${Math.round(d.max)} מעלות`}>
            <div className={`text-[13.5px] ${d.date === today ? "l-strong" : "l-soft"}`}>{dayLabel(d.date)}</div>
            <div className="my-1.5 flex justify-center text-accent"><WxIcon code={d.code} size={28} /></div>
            <div className="flex items-baseline justify-center gap-1.5"><Deg v={d.max} className="text-[19px]" /><Deg v={d.min} className="l-soft text-[14px]" /></div>
            <div className="mt-0.5 h-[17px] text-[12px] l-soft">{d.rainProb >= 30 ? <><Ic.drop size={11} className="inline align-[-1px]" /> <span className="l-num">{d.rainProb}%</span></> : ""}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
