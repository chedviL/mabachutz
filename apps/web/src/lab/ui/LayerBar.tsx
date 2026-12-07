/** סרגל שכבות המפה + מקרא במילים (spec 8.4) */
import type { LayerId } from "../state";
import { t as T } from "../texts";
import { Ic } from "./Icons";
import { Seg } from "./parts";

const ICON: Record<LayerId, (p: { size?: number }) => React.ReactNode> = {
  rain: Ic.drop, temperature: Ic.thermo, clouds: Ic.cloud, wind: Ic.wind, dust: Ic.dust,
};
const ORDER: LayerId[] = ["rain", "temperature", "clouds", "wind", "dust"];

export function LayerBar({ value, onChange, compact }: { value: LayerId; onChange: (l: LayerId) => void; compact?: boolean }) {
  return (
    <div className="l-panel inline-flex p-1" style={{ borderRadius: "calc(var(--r-control) + 6px)" }}>
      <Seg
        label={T.ui.layers}
        value={value}
        onChange={(k) => k !== "wind" && onChange(k)}
        options={ORDER.map((k) => {
          const I = ICON[k];
          return {
            k,
            label: (
              <span className="flex items-center gap-1.5" title={T.layers[k]} aria-label={compact ? T.layers[k] : undefined}>
                <I size={18} />
                {!compact && <span>{T.layers[k]}</span>}
                {k === "wind" && !compact && <span className="text-[11.5px] opacity-70">· {T.ui.windSoon}</span>}
              </span>
            ),
          };
        })}
      />
    </div>
  );
}

export function Legend({ layer }: { layer: LayerId }) {
  const spec: Record<LayerId, { bg: string; words: readonly string[] }> = {
    temperature: { bg: "linear-gradient(to left, var(--ramp-t1), var(--ramp-t2), var(--ramp-t3), var(--ramp-t4), var(--ramp-t5))", words: [T.ui.tempWord[0], T.ui.tempWord[2], T.ui.tempWord[4]] },
    rain: { bg: "linear-gradient(to left, color-mix(in oklab, var(--ramp-r1) 40%, transparent), var(--ramp-r1), var(--ramp-r2), var(--ramp-r3))", words: T.ui.rainWord.slice(1) },
    clouds: { bg: "linear-gradient(to left, color-mix(in oklab, var(--ramp-cloud) 10%, var(--map-land)), color-mix(in oklab, var(--ramp-cloud) 85%, var(--ink) 15%))", words: [T.ui.cloudWord[0], T.ui.cloudWord[2]] },
    dust: { bg: "linear-gradient(to left, color-mix(in oklab, var(--ramp-dust) 15%, var(--map-land)), var(--ramp-dust))", words: T.ui.dustWord.slice(1) },
    wind: { bg: "none", words: [T.ui.windSoon] },
  };
  const s = spec[layer];
  return (
    <div className="l-panel inline-flex flex-col gap-1.5 px-3.5 py-2.5" style={{ borderRadius: "var(--r-card)" }} aria-label={`${T.layers[layer]}: ${s.words.join(", ")}`}>
      <span className="l-label">{T.layers[layer]}</span>
      {layer !== "wind" && <span style={{ display: "block", width: 168, height: 6, borderRadius: 6, background: s.bg }} />}
      <span className="flex justify-between gap-3 text-[12.5px] l-soft">{s.words.map((w) => <span key={w}>{w}</span>)}</span>
    </div>
  );
}
