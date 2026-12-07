/** גרף שעתי קטן (spec 9.5 hourly_chart) – SVG, הזמן זורם מימין לשמאל */
import type { Hour } from "@mabachutz/core/contracts";
import { hhmm } from "@mabachutz/core/time";

export function HourlyChart({ hours, height = 110 }: { hours: Hour[]; height?: number }) {
  if (hours.length < 2) return null;
  const W = 320, H = height, padT = 22, padB = 22;
  const ts = hours.map((h) => h.feel);
  const lo = Math.min(...ts) - 1, hi = Math.max(...ts) + 1;
  const x = (i: number) => W - 12 - (i * (W - 24)) / (hours.length - 1);
  const y = (v: number) => padT + ((hi - v) * (H - padT - padB)) / (hi - lo || 1);
  const line = hours.map((h, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(h.feel).toFixed(1)}`).join(" ");
  const every = Math.ceil(hours.length / 6);
  const bw = Math.max(3, (W - 24) / hours.length - 3);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`מורגש שעה אחר שעה, ${hhmm(hours[0]!.at)} עד ${hhmm(hours[hours.length - 1]!.at)}`}>
      {hours.map((h, i) => h.rainProb >= 20 && (
        <rect key={`r${h.at}`} x={x(i) - bw / 2} y={H - padB - (h.rainProb / 100) * 26} width={bw} height={(h.rainProb / 100) * 26} rx={2} fill="var(--atm-accent)" opacity={0.25} />
      ))}
      <path d={line} fill="none" stroke="var(--atm-accent)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      {hours.map((h, i) => i % every === 0 && (
        <g key={h.at}>
          <circle cx={x(i)} cy={y(h.feel)} r={3} fill="var(--atm-accent)" />
          <text x={x(i)} y={y(h.feel) - 8} textAnchor="middle" fontSize={12} fill="currentColor" fontWeight={600}>{Math.round(h.feel)}°</text>
          <text x={x(i)} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--atm-soft)">{hhmm(h.at)}</text>
        </g>
      ))}
    </svg>
  );
}
