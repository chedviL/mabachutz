/** השיחה – בתוך חלון המקום (spec 5.4.10), בלוקים לפי 17.4 */
import type { Block, Hour } from "@mabachutz/core/contracts";
import { useEffect, useRef, useState } from "react";
import { answerClarify, sendQuestion } from "../../lib/advisor";
import { useCell } from "../../lib/data";
import { hhmm } from "../../lib/format";
import { he } from "../../i18n/he";
import { type Msg, useApp } from "../../state/store";
import { runActions } from "../map/actions";
import { HourlyChart } from "./HourlyChart";
import { Mark } from "./Mark";

export function Conversation() {
  const msgs = useApp((s) => s.msgs);
  const busy = useApp((s) => s.busy);
  const set = useApp((s) => s.set);
  const end = useRef<HTMLDivElement>(null);
  const [slow, setSlow] = useState(false);

  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [msgs.length, busy]);
  useEffect(() => {
    if (!busy) { setSlow(false); return; }
    const t = setTimeout(() => setSlow(true), 8000); // 9.12
    return () => clearTimeout(t);
  }, [busy]);

  if (msgs.length === 0 && !busy) return null;
  return (
    <section aria-label="שיחה" aria-live="polite" className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-soft">שיחה</h2>
        <button type="button" className="text-sm text-soft hover:underline" onClick={() => set({ msgs: [], askTime: null, range: null })}>{he.newChat}</button>
      </div>
      {msgs.map((m) => (m.role === "user" ? <UserMsg key={m.id} text={m.text} /> : <AdvisorMsg key={m.id} m={m} />))}
      {busy && (
        <div className="flex items-center gap-2 text-soft">
          <Mark size={22} thinking />
          <span>{slow ? he.stillThinking : he.thinking}</span>
          <span aria-hidden><span className="dot">•</span><span className="dot">•</span><span className="dot">•</span></span>
        </div>
      )}
      <div ref={end} />
    </section>
  );
}

function UserMsg({ text }: { text: string }) {
  return <div className="max-w-[85%] self-start rounded-2xl rounded-ss-md bg-accent px-4 py-2 text-white">{text}</div>;
}

function AdvisorMsg({ m }: { m: Msg }) {
  const set = useApp((s) => s.set);
  if (m.error || !m.res) return <div className="flex gap-2"><Mark size={22} /><p className="text-soft">{m.text}</p></div>;
  const { res } = m;
  return (
    <div className="flex items-start gap-2">
      <Mark size={22} />
      <div className="min-w-0 flex-1 space-y-2">
        {res.blocks.map((b, i) => <BlockView key={i} b={b} q={m.q ?? ""} />)}
        <div className="flex flex-wrap items-center gap-3 text-xs text-soft">
          {res.fallback && <span>{he.fallbackNote}</span>}
          {m.heldActions && (
            <button type="button" className="chip !min-h-0 !py-1 text-xs" onClick={() => { runActions(res.actions); set({ msgs: useApp.getState().msgs.map((x) => (x.id === m.id ? { ...x, heldActions: false } : x)) }); }}>
              🗺️ {he.showOnMap}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function BlockView({ b, q }: { b: Block; q: string }) {
  const busy = useApp((s) => s.busy);
  switch (b.type) {
    case "headline": return <p className="font-display text-lg font-semibold leading-snug">{b.text}</p>;
    case "text": return <p className="leading-relaxed">{b.text}</p>;
    case "recommendation": return <p className="rounded-xl bg-[color-mix(in_srgb,var(--atm-accent)_10%,transparent)] p-3">{b.text}</p>;
    case "clarify": return (
      <div>
        <p className="font-display text-lg font-semibold">{b.text}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {b.options.map((o) => <button key={o.value} type="button" className="chip ring-accent" onClick={() => answerClarify(o.value, q)}>{o.label}</button>)}
        </div>
      </div>
    );
    case "hourly_chart": return <ChartBlock cell={b.cell} from={b.from} to={b.to} />;
    case "sources": return <p className="text-xs text-soft">{b.items.map((s) => (s.id === "mabachutz" ? he.sourceName.mabachutz : `${he.sourceName[s.id] ?? s.id} · ${he.kindName[s.kind] ?? ""} · עודכן ${hhmm(s.updated)}`)).join(" · ")}</p>;
    case "followups": return (
      <div className="flex flex-wrap gap-2">
        {b.items.map((f) => <button key={f} type="button" disabled={busy} className="chip ring-accent !min-h-0 !py-1.5 text-sm" onClick={() => void sendQuestion(f)}>{f}</button>)}
      </div>
    );
  }
}

function ChartBlock({ cell, from, to }: { cell: string; from: string; to: string }) {
  const { data } = useCell(cell);
  if (!data) return null;
  const a = Date.parse(from) - 1800_000, z = Date.parse(to);
  const hs: Hour[] = data.hourly.filter((h) => { const t = Date.parse(h.at); return t >= a && t <= z; });
  return <HourlyChart hours={hs} height={100} />;
}
