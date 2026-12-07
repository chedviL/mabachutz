/** מעטפת המעבדה: לוח בקרה ניטרלי (משמאל) + התצוגה הנבחרת */
import { useEffect } from "react";
import {
  DIRS, type Device, type Dir, SCREENS, SEASONS, type Screen, type Season, TODS, type Tod, type View, WXS, type Wx,
  defaultLayer, useLab,
} from "./state";
import { t as T } from "./texts";
import { Gallery } from "./views/Gallery";
import { Scene } from "./views/Scene";
import { TokensView } from "./views/TokensView";

function Opts<K extends string>({ title, value, items, onPick, label, sub, cols = 2 }: {
  title: string; value: K; items: readonly K[]; onPick: (k: K) => void; label: (k: K) => string; sub?: (k: K) => string; cols?: number;
}) {
  return (
    <div>
      <h3>{title}</h3>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
        {items.map((k) => (
          <button key={k} type="button" className="opt" aria-pressed={value === k} onClick={() => onPick(k)}>
            {label(k)}{sub && <small>{sub(k)}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

const cycle = <K,>(arr: readonly K[], v: K) => arr[(arr.indexOf(v) + 1) % arr.length]!;

export function LabApp() {
  const s = useLab();
  const setWx = (wx: Wx) => s.set({ wx, layer: defaultLayer(wx) });

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.getAttribute("role") === "slider" || e.ctrlKey || e.metaKey || e.altKey) return;
      const st = useLab.getState();
      const k = e.key.toLowerCase();
      if (k === "1" || k === "2" || k === "3") st.set({ dir: DIRS[Number(k) - 1]! });
      else if (k === "w") st.set({ wx: cycle(WXS, st.wx), layer: defaultLayer(cycle(WXS, st.wx)) });
      else if (k === "t") st.set({ tod: cycle(TODS, st.tod), offset: 0 });
      else if (k === "s") st.set({ season: cycle(SEASONS, st.season) });
      else if (k === "g") st.set({ view: st.view === "gallery" ? "scene" : "gallery" });
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, []);

  const view = s.view === "scene"
    ? (s.device === "phone"
        ? <div className="grid h-full place-items-center bg-[#17181b] p-6"><div className="lab-frame-phone"><Scene /></div></div>
        : <Scene />)
    : s.view === "gallery" ? <Gallery /> : <TokensView />;

  return (
    <div className="flex h-full" dir="rtl">
      <main className="relative min-w-0 flex-1">{view}</main>
      {s.chrome ? (
        <aside className="lab-chrome w-[272px] shrink-0 overflow-y-auto border-e border-[#2a2c31] bg-[#1c1d21] p-4" aria-label={T.lab.title} style={{ borderInlineStart: "1px solid #2a2c31" }}>
          <div className="flex items-center justify-between">
            <strong className="text-[15px]">{T.lab.title}</strong>
            <button type="button" className="opt" onClick={() => s.set({ chrome: false })}>{T.lab.hide}</button>
          </div>
          <Opts<View> title={T.lab.view} value={s.view} items={["scene", "gallery", "tokens"]} onPick={(view) => s.set({ view })} label={(k) => T.views[k]} cols={3} />
          <Opts<Dir> title={T.lab.direction} value={s.dir} items={DIRS} onPick={(dir) => s.set({ dir })} label={(k) => `${DIRS.indexOf(k) + 1} · ${T.dirs[k].name}`} sub={(k) => T.dirs[k].desc} cols={1} />
          <Opts<Wx> title={T.lab.weather} value={s.wx} items={WXS} onPick={setWx} label={(k) => T.wx[k]} cols={3} />
          <Opts<Tod> title={T.lab.time} value={s.tod} items={TODS} onPick={(tod) => s.set({ tod, offset: 0 })} label={(k) => T.tod[k]} cols={4} />
          <Opts<Season> title={T.lab.season} value={s.season} items={SEASONS} onPick={(season) => s.set({ season })} label={(k) => T.season[k]} cols={4} />
          {s.view === "scene" && <>
            <Opts<Screen> title={T.lab.screen} value={s.screen} items={SCREENS} onPick={(screen) => s.set({ screen })} label={(k) => T.screens[k]} />
            <Opts<Device> title={T.lab.device} value={s.device} items={["desktop", "phone"]} onPick={(device) => s.set({ device })} label={(k) => T.devices[k]} />
          </>}
          <label className="mt-4 flex items-center gap-2 text-[13px] text-[#c9ccd1]">
            <input type="checkbox" checked={s.followTime} onChange={(e) => s.set({ followTime: e.target.checked })} />
            {T.lab.followTime}
          </label>
          <p className="mt-4 text-[12px] leading-relaxed text-[#8d9198]">{T.lab.keys}</p>
          <p className="text-[12px] leading-relaxed text-[#8d9198]">{T.demoBadge}. {T.lab.reliefNote}.</p>
        </aside>
      ) : (
        <button type="button" className="lab-chrome opt fixed bottom-4 left-4 z-50" onClick={() => s.set({ chrome: true })}>{T.lab.show}</button>
      )}
    </div>
  );
}
