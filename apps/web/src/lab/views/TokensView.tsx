/** הטוקנים כפי שהם מחושבים עכשיו + בדיקת ניגודיות חיה (spec 15.2: AA על כל אווירה) */
import { useEffect, useRef, useState } from "react";
import { DIRS, type Dir, effectiveTod, useLab } from "../state";
import { t as T } from "../texts";
import { type RGBA, color, contrast, hex, over } from "../tokens";
import { Wordmark } from "../ui/parts";

const SWATCHES = ["--sky", "--sky-2", "--surface", "--surface-2", "--ink", "--ink-soft", "--ink-faint", "--line", "--accent", "--on-accent", "--accent-soft",
  "--map-land", "--map-outside", "--map-water", "--map-shadow", "--map-coast"];
const RAMPS = [["--ramp-t1", "--ramp-t2", "--ramp-t3", "--ramp-t4", "--ramp-t5"], ["--ramp-r1", "--ramp-r2", "--ramp-r3"], ["--ramp-cloud", "--ramp-dust"]];

type Check = { label: string; fg: RGBA; bg: RGBA; text: boolean };

function Column({ dir }: { dir: Dir }) {
  const s = useLab();
  const ref = useRef<HTMLDivElement>(null);
  const [res, setRes] = useState<{ sw: [string, RGBA][]; checks: Check[] } | null>(null);
  const etod = effectiveTod(s);

  useEffect(() => {
    const r = ref.current;
    if (!r) return;
    const read = () => {
      const c = (n: string) => color(r, n);
      const land = c("--map-land");
      const glass = over(c("--glass"), land);
      const sw = SWATCHES.map((n) => [n, c(n)] as [string, RGBA]);
      const checks: Check[] = [
        { label: "ink / surface", fg: c("--ink"), bg: c("--surface"), text: true },
        { label: "ink-soft / surface", fg: c("--ink-soft"), bg: c("--surface"), text: true },
        { label: "ink / זכוכית על המפה", fg: c("--ink"), bg: glass, text: true },
        { label: "ink-soft / זכוכית על המפה", fg: c("--ink-soft"), bg: glass, text: true },
        { label: "ink-soft / surface-2 (כרטיס)", fg: c("--ink-soft"), bg: c("--surface-2"), text: true },
        { label: "ink-soft / accent-soft", fg: c("--ink-soft"), bg: c("--accent-soft"), text: true },
        { label: "on-accent / accent", fg: c("--on-accent"), bg: c("--accent"), text: true },
        { label: "ink / map-land (שמות ערים)", fg: c("--ink"), bg: land, text: true },
        { label: "accent / surface (אייקונים)", fg: c("--accent"), bg: c("--surface"), text: false },
      ];
      setRes({ sw, checks });
    };
    read();
    const id = window.setTimeout(read, 1700); // אחרי מעבר האווירה
    return () => clearTimeout(id);
  }, [s.wx, etod, s.season]);

  return (
    <div ref={ref} className="lab-theme rounded-2xl p-5" data-dir={dir} data-wx={s.wx} data-tod={etod} data-season={s.season}
      style={{ background: "linear-gradient(180deg, var(--sky-2), var(--sky))" }} dir="rtl" lang="he">
      <div className="mb-4 flex items-baseline justify-between"><Wordmark size={26} /><span className="l-label">{T.dirs[dir].name}</span></div>

      <div className="l-panel p-4">
        <div className="l-label mb-2">{T.tokensView.type}</div>
        <div className="l-hero l-num">23<sup>°</sup></div>
        <div className="l-display mt-2 text-[30px] leading-tight">בסביבות 16:30</div>
        <div className="l-title mt-1 text-[19px]">ירושלים</div>
        <p className="m-0 mt-1">גשום וקריר. הגשם נחלש אחר הצהריים ומתבהר.</p>
        <p className="m-0 text-[14px] l-soft">אתמול: מדידה · היום: תחזית</p>
        <div className="mt-2 text-[12px]" style={{ color: "var(--ink-faint)" }}>display: {getFont(ref.current, "--face-display")} · text: {getFont(ref.current, "--face-text")}</div>
      </div>

      <div className="l-panel mt-3 p-4">
        <div className="l-label mb-2">{T.tokensView.contrast}</div>
        <table className="w-full text-[13.5px]"><tbody>
          {res?.checks.map((ch) => {
            const r = contrast(ch.fg, ch.bg);
            const ok = ch.text ? r >= 4.5 : r >= 3;
            const large = ch.text && r >= 3 && r < 4.5;
            return (
              <tr key={ch.label}>
                <td className="py-1"><span className="inline-block h-4 w-6 rounded align-middle" style={{ background: hex(ch.bg), color: hex(ch.fg), fontSize: 11, textAlign: "center", lineHeight: "16px" }}>א</span> {ch.label}</td>
                <td className="py-1 text-end l-num">{r.toFixed(2)}</td>
                <td className="py-1 ps-2 text-end" style={{ color: ok ? "var(--ink)" : "var(--warn-red)", fontWeight: 600 }}>{ok ? T.tokensView.pass : large ? T.tokensView.passLarge : T.tokensView.fail}</td>
              </tr>
            );
          })}
        </tbody></table>
      </div>

      <div className="l-panel mt-3 p-4">
        <div className="grid grid-cols-4 gap-2">
          {res?.sw.map(([n, c]) => (
            <div key={n} className="text-[11.5px]">
              <div className="h-10 rounded-lg" style={{ background: hex(c), boxShadow: "inset 0 0 0 1px rgb(0 0 0 / .08)" }} />
              <div className="mt-1 truncate" dir="ltr">{n.slice(2)}</div>
              <div className="l-soft l-num">{hex(c)}</div>
            </div>
          ))}
        </div>
        <div className="l-label mb-1 mt-4">{T.tokensView.ramps}</div>
        {RAMPS.map((row) => (
          <div key={row[0]} className="mb-1.5 flex h-5 overflow-hidden rounded-md">{row.map((n) => <div key={n} className="flex-1" style={{ background: `var(${n})` }} />)}</div>
        ))}
      </div>

      <div className="l-panel mt-3 p-4">
        <div className="l-label mb-2">{T.tokensView.shape}</div>
        <div className="flex items-end gap-3">
          <div className="h-16 w-20 bg-surface shadow-e2" style={{ borderRadius: "var(--r-panel)" }} />
          <div className="h-12 w-16 bg-surface-2 shadow-e1" style={{ borderRadius: "var(--r-card)" }} />
          <div className="h-10 w-14 bg-accent" style={{ borderRadius: "var(--r-control)" }} />
          <div className="l-chip">שבב</div>
        </div>
      </div>
    </div>
  );
}

function getFont(el: HTMLElement | null, v: string): string {
  if (!el) return "";
  return getComputedStyle(el).getPropertyValue(v).split(",")[0]?.replace(/"/g, "").trim() ?? "";
}

export function TokensView() {
  return (
    <div className="lab-chrome h-full overflow-y-auto p-6" dir="rtl">
      <p className="m-0 mb-5 text-[15px] text-[#b9bcc2]">{T.tokensView.intro}</p>
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))" }}>
        {DIRS.map((d) => <Column key={d} dir={d} />)}
      </div>
    </div>
  );
}
