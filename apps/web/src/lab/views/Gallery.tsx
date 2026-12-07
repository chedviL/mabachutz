/**
 * השוואת רכיבים – אותו רכיב, אותם נתונים, שלושה כיוונים זה לצד זה.
 * כל עמודה היא עטיפת lab-theme עם data-dir משלה – הוכחה שהטוקנים לבד משנים את השפה.
 */
import { type ReactNode, useMemo, useState } from "react";
import outline from "../data/outline.json";
import { build } from "../fixtures";
import { DIRS, type Dir, type LayerId, effectiveTod, useLab } from "../state";
import { t as T } from "../texts";
import { EntryAdvisor } from "../ui/Advisor";
import { MarksAnswer, QBubble, RichAnswer, ShortAnswer, Thinking } from "../ui/Answers";
import { CODE_LABEL, Ic, WxIcon } from "../ui/Icons";
import { LayerBar, Legend } from "../ui/LayerBar";
import { DayCards, MiniCards, PlaceHeader, PlaceHero, PlaceSkeleton, PlaceTabs, Wear, WeekList } from "../ui/Place";
import { Timeline } from "../ui/Timeline";
import { Chips, Wordmark } from "../ui/parts";
import type { Code } from "../model";

/** רקע "מפה" סטטי – כדי לראות זכוכית ושכבות על משהו אמיתי */
export function MapBackdrop() {
  const [x0, x1, y0, y1] = [33.6, 36.4, 29.3, 33.5];
  const pts = (outline.lonlat as [number, number][]).map(([lon, lat]) => `${((lon - x0) / (x1 - x0)) * 100},${((y1 - lat) / (y1 - y0)) * 100}`).join(" ");
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <rect width="100" height="100" fill="var(--map-outside)" />
      <defs><filter id="gb-sh"><feGaussianBlur stdDeviation="1.2" /></filter></defs>
      <polygon points={pts} fill="var(--map-shadow)" opacity="0.25" filter="url(#gb-sh)" transform="translate(0 1.2)" />
      <polygon points={pts} fill="var(--map-land)" stroke="var(--map-coast)" strokeWidth="0.15" />
    </svg>
  );
}

function Column({ dir, children, bare }: { dir: Dir; children: ReactNode; bare?: boolean }) {
  const s = useLab();
  return (
    <div className="lab-theme l-stage relative min-w-0 overflow-hidden rounded-2xl" data-dir={dir} data-wx={s.wx} data-tod={effectiveTod(s)} data-season={s.season} dir="rtl" lang="he">
      {!bare && <MapBackdrop />}
      <div className="relative z-[2] flex flex-col gap-3 p-4">
        <div className="l-label">{T.dirs[dir].name} · {T.dirs[dir].he}</div>
        {children}
      </div>
    </div>
  );
}

const ICONS: Code[] = ["clear", "clear-night", "partly", "partly-night", "cloudy", "drizzle", "rain", "heavy-rain", "thunder", "fog", "dust", "hot", "frost", "wind"];

export function Gallery() {
  const s = useLab();
  const sc = useMemo(() => build(s.wx, s.season, s.tod, s.place), [s.wx, s.season, s.tod, s.place]);
  const [layer, setLayer] = useState<LayerId>(s.layer);
  const [off, setOff] = useState(0);
  const [play, setPlay] = useState(false);

  const sections: { id: keyof typeof T.gallery.sections; render: (d: Dir) => ReactNode; bare?: boolean }[] = [
    { id: "brand", render: () => (
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3"><Wordmark size={22} /><div className="flex-1" /><button type="button" className="l-icon-btn on-glass" aria-label={T.ui.layers}><Ic.layers size={20} /></button><button type="button" className="l-icon-btn on-glass" aria-label={T.ui.menu}><Ic.menu size={20} /></button></div>
        <Wordmark size={44} />
      </div>
    ) },
    { id: "advisor", render: () => <EntryAdvisor sc={sc} /> },
    { id: "place", render: () => <div className="l-panel pb-4"><PlaceHeader sc={sc} /><PlaceHero sc={sc} /><Wear sc={sc} /><MiniCards sc={sc} /><PlaceTabs sc={sc} /></div> },
    { id: "short", render: () => <div className="l-panel flex flex-col gap-4 p-5"><QBubble q={sc.short.q} /><ShortAnswer sc={sc} animate={false} /></div> },
    { id: "rich", render: () => <div className="l-panel flex flex-col gap-4 p-5"><QBubble q={sc.rich.q} /><RichAnswer sc={sc} animate={false} /></div> },
    { id: "layers", render: () => <div className="flex flex-col items-start gap-2"><LayerBar compact value={layer} onChange={setLayer} /><Legend layer={layer} /></div> },
    { id: "timeline", render: () => <Timeline offset={off} setOffset={setOff} nowH={sc.ctx.nowH} playing={play} setPlaying={setPlay} range={sc.rich.range} shabbatOff={sc.shabbatOff} compact /> },
    { id: "marks", render: () => (
      <div className="relative h-[230px]">
        <div className="l-city absolute" style={{ right: "62%", top: 40 }}><b>חיפה</b><span className="l-num">{Math.round(sc.now.t - 1)}°</span></div>
        <div className="l-city absolute" style={{ right: "70%", top: 120 }}><b>תל אביב</b><span className="l-num">{Math.round(sc.now.t + 2)}°</span></div>
        <div className="absolute" style={{ right: "38%", top: 150 }}>
          <div className="l-pin"><div className="halo" /><div className="stem" /><div className="dot" /><div className="tag"><span>{sc.place.name}</span><span className="l-num">{Math.round(sc.now.t)}°</span></div></div>
        </div>
        <div className="absolute flex gap-8" style={{ right: "8%", top: 50 }}>
          <div className="relative"><div className="l-cmp l-num">1</div><div className="l-cmp-label">ירושלים</div></div>
          <div className="relative"><div className="l-cmp l-num">2</div><div className="l-cmp-label">בית שמש</div></div>
        </div>
        <div className="absolute" style={{ right: "52%", top: 196, width: 90, height: 34, borderRadius: "50%", border: "1.6px dashed var(--accent)", background: "color-mix(in oklab, var(--accent) 14%, transparent)" }} />
        <div className="l-area-label absolute" style={{ right: "48%", top: 166, animation: "none" }}>{T.ui.highlight} · {sc.marks.area.name}</div>
      </div>
    ) },
    { id: "daily", render: () => <DayCards days={sc.days} n={4} /> },
    { id: "weekly", render: () => <div className="l-panel px-4 py-1"><WeekList days={sc.days} /></div> },
    { id: "icons", render: () => (
      <div className="l-panel grid grid-cols-4 gap-1 p-3">
        {ICONS.map((c) => <div key={c} className="flex flex-col items-center gap-1 py-2 text-center"><span className="text-accent"><WxIcon code={c} size={30} animated /></span><span className="text-[11.5px] l-soft">{CODE_LABEL[c]}</span></div>)}
      </div>
    ) },
    { id: "loading", render: () => (
      <div className="flex flex-col gap-3">
        <div className="l-panel pb-5"><PlaceSkeleton /></div>
        <div className="l-panel p-5"><Thinking /></div>
        <div className="opacity-60"><Chips items={sc.suggestions} /></div>
      </div>
    ) },
  ];

  return (
    <div className="lab-chrome h-full overflow-y-auto p-6" dir="rtl">
      <p className="m-0 mb-5 text-[15px] text-[#b9bcc2]">{T.gallery.intro} {T.demoBadge}.</p>
      {sections.map((sec) => (
        <section key={sec.id} className="mb-8">
          <h2 className="m-0 mb-3 text-[16px] font-semibold text-[#eceef0]">{T.gallery.sections[sec.id]}</h2>
          <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))" }}>
            {DIRS.map((d) => <Column key={d} dir={d} bare={sec.bare}>{sec.render(d)}</Column>)}
          </div>
        </section>
      ))}
      <section className="mb-8">
        <h2 className="m-0 mb-3 text-[16px] font-semibold text-[#eceef0]">{T.gallery.sections.marks} – {T.ui.compare}</h2>
        <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))" }}>
          {DIRS.map((d) => <Column key={d} dir={d}><div className="l-panel flex flex-col gap-4 p-5"><QBubble q={sc.marks.q} /><MarksAnswer sc={sc} /></div></Column>)}
        </div>
      </section>
    </div>
  );
}
