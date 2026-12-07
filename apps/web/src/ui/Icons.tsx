/**
 * סט אייקונים אחיד (spec 15.4): רשת 24, קו 1.5, קצוות מעוגלים, צבע מהטקסט.
 * תנועה עדינה ומשמעותית בלבד (קרניים מסתובבות לאט, טיפות יורדות, רוח זורמת),
 * ונכבית בהפחתת תנועה דרך CSS.
 */
import type { SVGProps } from "react";
import type { WeatherCode } from "@mabachutz/core/contracts";
import { CODE_LABEL } from "../i18n/he";

type P = { size?: number; animated?: boolean; title?: string } & Omit<SVGProps<SVGSVGElement>, "children">;

function Svg({ size = 24, animated, title, className, children, ...rest }: P & { children: React.ReactNode }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}
      strokeLinecap="round" strokeLinejoin="round"
      className={`l-ic ${animated ? "is-anim" : ""} ${className ?? ""}`}
      role={title ? "img" : undefined} aria-hidden={title ? undefined : true} {...rest}
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

const CLOUD = "M7.2 18.5h9.9a3.6 3.6 0 0 0 .35-7.18 5.2 5.2 0 0 0-10-1.05A4.15 4.15 0 0 0 7.2 18.5Z";
const CLOUD_HI = "M7.2 15h9.9a3.6 3.6 0 0 0 .35-7.18 5.2 5.2 0 0 0-10-1.05A4.15 4.15 0 0 0 7.2 15Z";
const Rays = ({ cx, cy, r1, r2, n = 8 }: { cx: number; cy: number; r1: number; r2: number; n?: number }) => (
  <g className="ic-rays" style={{ transformOrigin: `${cx}px ${cy}px` }}>
    {Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return <line key={i} x1={cx + Math.cos(a) * r1} y1={cy + Math.sin(a) * r1} x2={cx + Math.cos(a) * r2} y2={cy + Math.sin(a) * r2} />;
    })}
  </g>
);
const Drops = ({ n, long }: { n: number; long?: boolean }) => (
  <g>
    {Array.from({ length: n }, (_, i) => {
      const x = 8.5 + i * (7 / Math.max(1, n - 1)) - (n === 1 ? -3.5 : 0);
      return <line key={i} className="ic-drop" style={{ animationDelay: `${i * 0.25}s` }} x1={x} y1={17.5} x2={x - 1} y2={long ? 21.5 : 20} />;
    })}
  </g>
);

export const Ic = {
  sun: (p: P) => <Svg {...p}><circle cx="12" cy="12" r="3.8" /><Rays cx={12} cy={12} r1={6.4} r2={8.6} /></Svg>,
  moon: (p: P) => <Svg {...p}><path className="ic-drift" d="M18.6 14.6A7.2 7.2 0 0 1 9.4 5.4a7.2 7.2 0 1 0 9.2 9.2Z" /></Svg>,
  partly: (p: P) => (
    <Svg {...p}>
      <circle cx="8.6" cy="8.4" r="2.8" /><Rays cx={8.6} cy={8.4} r1={4.6} r2={6} n={6} />
      <path className="ic-drift" d="M9.2 19.5h8.4a3 3 0 0 0 .3-5.98 4.4 4.4 0 0 0-8.4-.9A3.45 3.45 0 0 0 9.2 19.5Z" fill="var(--ic-fill, transparent)" />
    </Svg>
  ),
  partlyNight: (p: P) => (
    <Svg {...p}>
      <path d="M11.4 9.2A4.4 4.4 0 0 1 5.8 3.6a4.4 4.4 0 1 0 5.6 5.6Z" />
      <path className="ic-drift" d="M9.2 19.5h8.4a3 3 0 0 0 .3-5.98 4.4 4.4 0 0 0-8.4-.9A3.45 3.45 0 0 0 9.2 19.5Z" fill="var(--ic-fill, transparent)" />
    </Svg>
  ),
  cloud: (p: P) => <Svg {...p}><path className="ic-drift" d={CLOUD} /></Svg>,
  overcast: (p: P) => (
    <Svg {...p}>
      <path d="M10.5 8.6a4.3 4.3 0 0 1 8 1.2 3 3 0 0 1 1.7 5.2" opacity=".55" />
      <path className="ic-drift" d="M6.2 19.5h9a3.3 3.3 0 0 0 .3-6.58 4.7 4.7 0 0 0-9.05-.95A3.8 3.8 0 0 0 6.2 19.5Z" fill="var(--ic-fill, transparent)" />
    </Svg>
  ),
  drizzle: (p: P) => (
    <Svg {...p}><path d={CLOUD_HI} />
      {[8.5, 12, 15.5].map((x, i) => <circle key={x} className="ic-drop" style={{ animationDelay: `${i * 0.3}s` }} cx={x} cy={19} r={0.6} fill="currentColor" stroke="none" />)}
    </Svg>
  ),
  rain: (p: P) => <Svg {...p}><path d={CLOUD_HI} /><Drops n={3} /></Svg>,
  heavyRain: (p: P) => <Svg {...p}><path d={CLOUD_HI} /><Drops n={4} long /></Svg>,
  thunder: (p: P) => (
    <Svg {...p}><path d={CLOUD_HI} /><path className="ic-flash" d="M12.6 15.5 10.6 19h2.8l-1.6 3.2" /></Svg>
  ),
  fog: (p: P) => (
    <Svg {...p}>
      <path d="M7.5 11.5a4.6 4.6 0 0 1 9 0" />
      <g className="ic-flow"><line x1="4" y1="14.5" x2="20" y2="14.5" /><line x1="6" y1="17.5" x2="18" y2="17.5" /><line x1="8" y1="20.5" x2="16" y2="20.5" /></g>
    </Svg>
  ),
  dust: (p: P) => (
    <Svg {...p}>
      <g className="ic-flow"><path d="M3.5 9.5c2.5-1.6 5-1.6 7.5 0s5 1.6 7.5 0" /><path d="M5.5 14c2.2-1.4 4.4-1.4 6.6 0s4.4 1.4 6.6 0" /></g>
      {[[6, 18.5], [10.5, 19.8], [15, 18.6], [18.5, 20], [8.5, 5.5], [14.5, 5]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={0.65} fill="currentColor" stroke="none" />)}
    </Svg>
  ),
  wind: (p: P) => (
    <Svg {...p}><g className="ic-flow">
      <path d="M3.5 9h10.2a2.6 2.6 0 1 0-2.6-2.6" /><path d="M3.5 13h14.3a2.8 2.8 0 1 1-2.8 2.8" /><path d="M3.5 17h6" />
    </g></Svg>
  ),
  eastWind: (p: P) => (
    <Svg {...p}><g className="ic-flow">
      <path d="M20.5 9H8.8" /><path d="M20.5 13H6" /><path d="M20.5 17h-9" />
    </g><path d="M6.5 6.2 3.6 9l2.9 2.8" /></Svg>
  ),
  hot: (p: P) => (
    <Svg {...p}>
      <circle cx="12" cy="8.5" r="3.2" /><Rays cx={12} cy={8.5} r1={5.2} r2={6.8} n={8} />
      <g className="ic-flow"><path d="M5 17.2c1.2-.9 2.4-.9 3.5 0s2.3.9 3.5 0 2.3-.9 3.5 0 2.3.9 3.5 0" /><path d="M7 20.5c1-.7 2-.7 3 0s2 .7 3 0 2-.7 3 0" /></g>
    </Svg>
  ),
  frost: (p: P) => (
    <Svg {...p}><g className="ic-rays slow" style={{ transformOrigin: "12px 12px" }}>
      {[0, 60, 120].map((a) => (
        <g key={a} transform={`rotate(${a} 12 12)`}><line x1="12" y1="3.5" x2="12" y2="20.5" /><path d="M10 5.5l2 1.8 2-1.8M10 18.5l2-1.8 2 1.8" /></g>
      ))}
    </g></Svg>
  ),
  // ── ממשק ──
  search: (p: P) => <Svg {...p}><circle cx="11" cy="11" r="6" /><path d="m19.5 19.5-4.2-4.2" /></Svg>,
  layers: (p: P) => <Svg {...p}><path d="m12 4 8.5 4.5L12 13 3.5 8.5Z" /><path d="m3.5 12.5 8.5 4.5 8.5-4.5" /><path d="m3.5 16.2 8.5 4.3 8.5-4.3" opacity=".6" /></Svg>,
  menu: (p: P) => <Svg {...p}><path d="M5 8h14M5 12h14M9 16h10" /></Svg>,
  alert: (p: P) => <Svg {...p}><path d="M12 4.5 20.5 19h-17Z" /><path d="M12 10v4" /><circle cx="12" cy="16.6" r=".6" fill="currentColor" /></Svg>,
  locate: (p: P) => <Svg {...p}><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="2" fill="currentColor" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" /></Svg>,
  umbrella: (p: P) => <Svg {...p}><path d="M3.5 12a8.5 8.5 0 0 1 17 0Z" /><path d="M12 12v6.5a2 2 0 0 1-4 0" /></Svg>,
  arrow: (p: P) => <Svg {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>,
  external: (p: P) => <Svg {...p}><path d="M14 5h5v5M19 5l-8 8" /><path d="M17 14v4.5a1 1 0 0 1-1 1H6.5a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1H11" /></Svg>,
  info: (p: P) => <Svg {...p}><circle cx="12" cy="12" r="8" /><path d="M12 11v5" /><circle cx="12" cy="8" r=".6" fill="currentColor" /></Svg>,
  windArrow: ({ deg = 0, ...p }: P & { deg?: number }) => <Svg {...p}><g transform={`rotate(${deg} 12 12)`}><path d="M12 4v14M7.5 13.5 12 18l4.5-4.5" /></g></Svg>,
  send: (p: P) => <Svg {...p}><path d="M12 19V5.5M6.5 11 12 5.5l5.5 5.5" /></Svg>,
  play: (p: P) => <Svg {...p}><path d="M8.5 6.2v11.6L18 12Z" fill="currentColor" /></Svg>,
  pause: (p: P) => <Svg {...p}><path d="M9 6.5v11M15 6.5v11" strokeWidth={2} /></Svg>,
  star: (p: P) => <Svg {...p}><path d="m12 4.2 2.3 4.9 5.3.6-4 3.6 1.1 5.3L12 15.9l-4.7 2.7 1.1-5.3-4-3.6 5.3-.6Z" /></Svg>,
  close: (p: P) => <Svg {...p}><path d="M7 7l10 10M17 7 7 17" /></Svg>,
  reset: (p: P) => <Svg {...p}><circle cx="12" cy="12" r="7.5" /><path d="M12 7.5v2M12 14.5v2M7.5 12h2M14.5 12h2" /><circle cx="12" cy="12" r="1" fill="currentColor" /></Svg>,
  plus: (p: P) => <Svg {...p}><path d="M12 6v12M6 12h12" /></Svg>,
  minus: (p: P) => <Svg {...p}><path d="M6 12h12" /></Svg>,
  pin: (p: P) => <Svg {...p}><path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 0 0-13 0c0 5.4 6.5 11 6.5 11Z" /><circle cx="12" cy="10" r="2.2" /></Svg>,
  thermo: (p: P) => <Svg {...p}><path d="M10 13.6V5.5a2 2 0 0 1 4 0v8.1a3.8 3.8 0 1 1-4 0Z" /><path d="M12 9v6.2" /></Svg>,
  drop: (p: P) => <Svg {...p}><path d="M12 3.8s5.8 6.3 5.8 10.4a5.8 5.8 0 0 1-11.6 0C6.2 10.1 12 3.8 12 3.8Z" /></Svg>,
  chevron: (p: P) => <Svg {...p}><path d="m14.5 6.5-5.5 5.5 5.5 5.5" /></Svg>,
  clock: (p: P) => <Svg {...p}><circle cx="12" cy="12" r="7.5" /><path d="M12 8v4.3l2.8 1.7" /></Svg>,
  shirt: (p: P) => <Svg {...p}><path d="M9 4.5 4.5 7l1.8 3.6 1.9-.9V19.5h7.6V9.7l1.9.9L19.5 7 15 4.5a3 3 0 0 1-6 0Z" /></Svg>,
};

export type IconKey = keyof typeof Ic;

const CODE_ICON: Record<WeatherCode, [day: IconKey, night: IconKey]> = {
  clear: ["sun", "moon"], "partly-cloudy": ["partly", "partlyNight"], cloudy: ["overcast", "overcast"],
  fog: ["fog", "fog"], drizzle: ["drizzle", "drizzle"], "light-rain": ["rain", "rain"], rain: ["rain", "rain"],
  "heavy-rain": ["heavyRain", "heavyRain"], thunder: ["thunder", "thunder"], snow: ["frost", "frost"], dust: ["dust", "dust"],
};

export function WxIcon({ code, night = false, ...p }: P & { code: WeatherCode; night?: boolean }) {
  const C = Ic[CODE_ICON[code][night ? 1 : 0]];
  return <C title={CODE_LABEL[code]} {...p} />;
}
