/**
 * FactBook – כל העובדות, ההחלטות והסדרות של שאלה אחת (advisor-design 4.1).
 * המודל רואה אותן כשורות קומפקטיות עם מזהים; השרת משתמש בהן לאימות, לרכיבים ולמפה.
 */
import { type Decision, type Fact, type Series, type Source, addDays, hhmm, ilParts } from "@mabachutz/core";

const METRIC_HE: Record<Fact["metric"], string> = {
  temp: "טמפ'", feel: "מורגש", rain_mm: "גשם", rain_prob: "סיכוי גשם", wind: "רוח", gust: "משבים", wind_dir: "כיוון רוח",
  rh: "לחות", cloud: "עננות", uv: "UV", min: "מינ'", max: "מקס'", time: "שעה", delta: "הפרש", duration: "משך", sky: "מצב", distance: "מרחק",
};
const KIND_HE = { forecast: "תחזית", observation: "מדידה", estimate: "הערכה" } as const;
const CONF_HE = { high: "ביטחון גבוה", medium: "ביטחון בינוני", low: "ביטחון נמוך" } as const;
const HE_DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];

export class FactBook {
  readonly facts = new Map<string, Fact>();
  readonly decisions = new Map<string, Decision>();
  readonly series = new Map<string, Series>();
  private seq = { f: 0, d: 0, s: 0 };
  private keys = new Map<string, string>();
  /** סדר ההוספה – לשורות "מה חדש" שמוחזרות מכלי */
  private order: string[] = [];

  constructor(readonly now: Date) {}

  fact(f: Omit<Fact, "id">): Fact {
    const key = `F|${f.metric}|${f.place}|${f.at ?? ""}|${f.from ?? ""}|${f.to ?? ""}|${f.kind}|${f.value}|${f.note ?? ""}`;
    const had = this.keys.get(key);
    if (had) return this.facts.get(had)!;
    const x = { id: `f${++this.seq.f}`, ...f } as Fact;
    this.facts.set(x.id, x); this.keys.set(key, x.id); this.order.push(x.id);
    return x;
  }

  decision(d: Omit<Decision, "id" | "kind">): Decision {
    const key = `D|${d.type}|${d.place}|${d.from ?? ""}|${d.to ?? ""}|${d.value}|${d.text}|${d.confidence}`;
    const had = this.keys.get(key);
    if (had) return this.decisions.get(had)!;
    const x: Decision = { id: `d${++this.seq.d}`, kind: "estimate", ...d };
    this.decisions.set(x.id, x); this.keys.set(key, x.id); this.order.push(x.id);
    return x;
  }

  addSeries(s: Omit<Series, "id">): Series {
    const key = `S|${s.metric}|${s.place}|${s.points[0]?.at ?? ""}|${s.points.at(-1)?.at ?? ""}|${s.points.length}`;
    const had = this.keys.get(key);
    if (had) return this.series.get(had)!;
    const x: Series = { id: `s${++this.seq.s}`, ...s };
    this.series.set(x.id, x); this.keys.set(key, x.id); this.order.push(x.id);
    return x;
  }

  get(id: string): Fact | Decision | Series | undefined {
    return this.facts.get(id) ?? this.decisions.get(id) ?? this.series.get(id);
  }

  mark(): number { return this.order.length; }
  idsSince(mark: number): string[] { return this.order.slice(mark); }

  /** מקורות – רק של המזהים שנמסרו (תיקון באג ה-IMS: לא מציגים מקור שלא שימש) */
  sourcesFor(ids: string[]): Source[] {
    const by = new Map<string, Source>();
    const add = (source: string, kind: Source["kind"], updated: string) => {
      const k = `${source}|${kind}`;
      const cur = by.get(k);
      if (!cur || updated > cur.updated) by.set(k, { id: source, kind, updated });
    };
    for (const id of ids) {
      const x = this.get(id);
      if (!x) continue;
      if ("because" in x) { add("mabachutz", "estimate", this.now.toISOString()); for (const b of x.because) { const f = this.facts.get(b); if (f) add(f.source, f.kind, f.updated); } }
      else add(x.source, x.kind, x.updated);
    }
    return [...by.values()];
  }

  // ---------- תצוגה למודל ----------

  /** "היום 08:00" · "מחר 14:00" · "רביעי 08:00" */
  when(iso: string, withHour = true): string {
    const today = ilParts(this.now).date;
    const p = ilParts(new Date(iso));
    const day = p.date === today ? "היום" : p.date === addDays(today, 1) ? "מחר" : p.date === addDays(today, -1) ? "אתמול" : HE_DAYS[new Date(`${p.date}T12:00:00Z`).getUTCDay()]!;
    return withHour ? `${day} ${hhmm(iso)}` : day;
  }

  private span(x: { at?: string | undefined; from?: string | undefined; to?: string | undefined }): string {
    if (x.at) return this.when(x.at);
    if (x.from && x.to) {
      const a = this.when(x.from), b = this.when(x.to);
      return a.split(" ")[0] === b.split(" ")[0] ? `${a}–${hhmm(x.to)}` : `${a} עד ${b}`;
    }
    return "";
  }

  line(id: string): string {
    const f = this.facts.get(id);
    if (f) {
      const v = typeof f.value === "number" ? `${f.value}${f.unit.length > 1 ? ` ${f.unit}` : f.unit}` : f.value;
      return [`${f.id} ${f.note ?? METRIC_HE[f.metric]} ${v}${f.label ? ` (${f.label})` : ""}`, f.placeName, this.span(f), KIND_HE[f.kind]].filter(Boolean).join(" · ");
    }
    const d = this.decisions.get(id);
    if (d) return [`${d.id} ${d.type}: ${d.text}`, d.placeName, this.span(d), CONF_HE[d.confidence], d.because.length ? `← ${d.because.join(",")}` : ""].filter(Boolean).join(" · ");
    const s = this.series.get(id);
    if (s) {
      const pts = s.points.map((p) => `${hhmm(p.at).slice(0, 2)}:${p.v}`).join(" ");
      return `${s.id} ${METRIC_HE[s.metric]}${s.unit ? ` (${s.unit})` : ""} · ${s.placeName} · ${this.when(s.points[0]?.at ?? this.now.toISOString(), false)} · ${KIND_HE[s.kind]}: ${pts}`;
    }
    return "";
  }

  /** seen – מזהים שכבר הודפסו (לא מדפיסים פעמיים) */
  lines(ids: string[], seen?: Set<string>): string {
    const out = seen ? ids.filter((i) => !seen.has(i)) : ids;
    if (seen) for (const i of out) seen.add(i);
    return out.map((i) => this.line(i)).filter(Boolean).join("\n");
  }
}
