/** גרף שעתי – הזמן זורם מימין לשמאל כמו הקריאה. טמפרטורה (קו ושטח) וגשם (עמודות). ציר X לפי זמן אמיתי. */
import type { Hour } from "@mabachutz/core/contracts";
import { hhmm } from "@mabachutz/core/time";
import { useId } from "react";
import { he } from "../../i18n/he";

export function HourlyChart({ hours, highlight, height = 132 }: { hours: Hour[]; highlight?: { from: string; to?: string | undefined } | null; height?: number }) {
  const gid = useId().replace(/:/g, "");
  if (hours.length < 2) return null;
  const W = 360, H = height, top = 26, bottom = H - 32;
  const t0 = Date.parse(hours[0]!.at), t1 = Date.parse(hours[hours.length - 1]!.at);
  const ts = hours.map((r) => r.t);
  const lo = Math.min(...ts) - 1, hi = Math.max(...ts) + 1;
  const x = (at: string | number) => W - 14 - ((typeof at === "number" ? at : Date.parse(at)) - t0) / Math.max(1, t1 - t0) * (W - 28);
  const y = (v: number) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
  const line = hours.map((r, i) => `${i ? "L" : "M"}${x(r.at).toFixed(1)},${y(r.t).toFixed(1)}`).join("");
  const area = `${line}L${x(hours[hours.length - 1]!.at)},${bottom}L${x(hours[0]!.at)},${bottom}Z`;
  const bw = Math.max(3, ((W - 28) / hours.length) * 0.55);
  const every = Math.max(1, Math.ceil(hours.length / 7));
  const hl = highlight ? [Date.parse(highlight.from), Date.parse(highlight.to ?? highlight.from) || Date.parse(highlight.from) + 3600_000] as const : null;
  return (
    <svg className="l-chart block w-full" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`${he.hourly}: ${hours.filter((_, i) => i % every === 0).map((r) => `${hhmm(r.at)} ${Math.round(r.t)}°${r.rainProb >= 40 ? ` גשם ${r.rainProb}%` : ""}`).join(", ")}`}>
      <defs>
        <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0.22" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {hl && hl[1] > t0 && hl[0] < t1 && (
        <rect className="win" rx={6} x={x(Math.min(t1, hl[1]))} width={Math.max(6, x(Math.max(t0, hl[0])) - x(Math.min(t1, hl[1])))} y={top - 16} height={bottom - top + 20} />
      )}
      <line className="grid" x1={0} x2={W} y1={bottom} y2={bottom} />
      {hours.map((r) => r.rainProb >= 20 && r.rain >= 0.05 && (
        <rect key={`r${r.at}`} className="rain" x={x(r.at) - bw / 2} width={bw} y={bottom - Math.min(28, 4 + r.rain * 8)} height={Math.min(28, 4 + r.rain * 8)} rx={1.5} opacity={0.35 + (r.rainProb / 100) * 0.55} />
      ))}
      <path d={area} fill={`url(#${gid})`} />
      <path className="t-line" d={line} />
      {hours.map((r, i) => i % every === 0 && (
        <g key={r.at}>
          <text x={x(r.at)} y={y(r.t) - 8} textAnchor="middle" style={{ fill: "var(--ink)", fontWeight: 600 }}>{Math.round(r.t)}°</text>
          <text x={x(r.at)} y={H - 10} textAnchor="middle">{hhmm(r.at)}</text>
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
