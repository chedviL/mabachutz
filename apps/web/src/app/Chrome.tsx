/** מסגרת הבמה: סרגל עליון, שכבות ומקרא, פקדי מפה, תפריט ודפי מידע, שורת מצב */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { MailMenuItem } from "../features/mail/MailFeature";
import { mapControl } from "../features/map/map-ref";
import { he } from "../i18n/he";
import { useData } from "../lib/data";
import { hhmm } from "../lib/format";
import { useNow } from "../lib/hooks";
import { type Layer, useApp } from "../state/store";
import { Ic } from "../ui/Icons";
import { Seg, Wordmark, enter } from "../ui/parts";

const ICON: Record<Layer, (p: { size?: number }) => React.ReactNode> = { rain: Ic.drop, temperature: Ic.thermo, clouds: Ic.cloud };
const ORDER: Layer[] = ["temperature", "rain", "clouds"];

export function LayerBar({ compact }: { compact?: boolean }) {
  const layer = useApp((s) => s.layer);
  const set = useApp((s) => s.set);
  return (
    <div className="l-panel inline-flex p-1" style={{ borderRadius: "calc(var(--r-control) + 6px)" }}>
      <Seg label={he.layersTitle} value={layer} onChange={(l) => set({ layer: l })}
        options={ORDER.map((k) => {
          const I = ICON[k];
          return { k, title: compact ? he.layers[k] : undefined, label: <span className="flex items-center gap-1.5"><I size={18} />{!compact && <span>{he.layers[k]}</span>}</span> };
        })} />
    </div>
  );
}

export function Legend() {
  const layer = useApp((s) => s.layer);
  const bg: Record<Layer, string> = {
    temperature: "linear-gradient(to left, var(--ramp-t1), var(--ramp-t2), var(--ramp-t3), var(--ramp-t4), var(--ramp-t5))",
    rain: "linear-gradient(to left, color-mix(in oklab, var(--ramp-r1) 40%, transparent), var(--ramp-r1), var(--ramp-r2), var(--ramp-r3))",
    clouds: "linear-gradient(to left, color-mix(in oklab, var(--ramp-cloud) 10%, var(--map-land)), color-mix(in oklab, var(--ramp-cloud) 85%, var(--ink) 15%))",
  };
  const words = he.legend[layer];
  return (
    <div className="l-panel inline-flex flex-col gap-1.5 px-3.5 py-2.5" style={{ borderRadius: "var(--r-card)" }} aria-label={`${he.layers[layer]}: ${words.join(", ")}`}>
      <span className="l-label">{he.layers[layer]}</span>
      <span style={{ display: "block", width: 150, height: 6, borderRadius: 6, background: bg[layer] }} />
      <span className="flex justify-between gap-3 text-[12.5px] l-soft">{words.map((w) => <span key={w}>{w}</span>)}</span>
    </div>
  );
}

export function TopBar({ narrow }: { narrow: boolean }) {
  const set = useApp((s) => s.set);
  const [layersOpen, setLayersOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start gap-3 p-3 sm:p-4">
        <div className="pointer-events-auto flex h-11 items-center gap-2.5 ps-1">
          <h1 className="m-0 text-[inherit] font-[inherit]"><Wordmark size={narrow ? 21 : 23} /></h1>
          <span className="l-badge">{he.preview}</span>
        </div>
        {!narrow && (
          <button type="button" className="l-panel pointer-events-auto flex h-11 items-center gap-2 px-4 text-[15px] l-soft" style={{ borderRadius: "var(--r-control)" }}
            onClick={() => set({ searchOpen: true })}>
            <Ic.search size={18} />{he.search}
          </button>
        )}
        <div className="flex-1" />
        {narrow ? (
          <div className="pointer-events-auto flex gap-2">
            <button type="button" className="l-icon-btn on-glass" aria-label={he.search} onClick={() => set({ searchOpen: true })}><Ic.search size={20} /></button>
            <button type="button" className="l-icon-btn on-glass" aria-label={he.layersTitle} aria-expanded={layersOpen} onClick={() => setLayersOpen(!layersOpen)}><Ic.layers size={20} /></button>
            <button type="button" className="l-icon-btn on-glass" aria-label={he.menu} aria-haspopup="dialog" onClick={() => setMenu(true)}><Ic.menu size={20} /></button>
          </div>
        ) : (
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <div className="flex items-center gap-2">
              <LayerBar />
              <button type="button" className="l-icon-btn on-glass" aria-label={he.menu} aria-haspopup="dialog" onClick={() => setMenu(true)}><Ic.menu size={20} /></button>
            </div>
            <Legend />
          </div>
        )}
      </div>
      <AnimatePresence>
        {narrow && layersOpen && (
          <motion.div {...enter} className="absolute inset-x-3 top-16 z-30 flex flex-col items-end gap-2">
            <LayerBar compact />
            <Legend />
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>{menu && <Menu onClose={() => setMenu(false)} />}</AnimatePresence>
    </>
  );
}

export function MapControls() {
  return (
    <div className="flex flex-col gap-2">
      <button type="button" className="l-icon-btn on-glass" aria-label={he.zoomIn} onClick={() => mapControl("in")}><Ic.plus size={20} /></button>
      <button type="button" className="l-icon-btn on-glass" aria-label={he.zoomOut} onClick={() => mapControl("out")}><Ic.minus size={20} /></button>
      <button type="button" className="l-icon-btn on-glass" aria-label={he.resetView} onClick={() => mapControl("reset")}><Ic.reset size={20} /></button>
    </div>
  );
}

type Page = "about" | "sources" | "privacy" | "access";

function Menu({ onClose }: { onClose: () => void }) {
  const simple = useApp((s) => s.simple);
  const set = useApp((s) => s.set);
  const [page, setPage] = useState<Page | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") (page ? setPage(null) : onClose()); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [page, onClose]);
  const items: Page[] = ["about", "sources", "privacy", "access"];
  return (
    <motion.div className="fixed inset-0 z-50 flex justify-end bg-black/20" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.aside role="dialog" aria-modal aria-label={he.menu} className="l-panel m-3 flex w-[min(380px,calc(100vw-24px))] flex-col self-start"
        style={{ background: "var(--glass-strong)", maxHeight: "calc(100dvh - 24px)" }}
        initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center gap-2 ps-5 pe-2 pt-3 pb-2">
          {page && <button type="button" className="l-icon-btn" aria-label={he.back} onClick={() => setPage(null)}><Ic.chevron size={20} style={{ transform: "scaleX(-1)" }} /></button>}
          <h2 className="l-title m-0 flex-1 text-[19px]">{page ? he.menuItems[page] : <Wordmark size={21} />}</h2>
          <button type="button" className="l-icon-btn" aria-label={he.close} onClick={onClose} autoFocus><Ic.close size={20} /></button>
        </header>
        <div className="min-h-0 overflow-y-auto px-5 pb-5">
          {page ? (
            <div className="space-y-3 text-[15.5px] leading-relaxed">{he.pages[page].map((p) => <p key={p} className="m-0">{p}</p>)}</div>
          ) : (
            <>
              <p className="m-0 mb-3 l-soft text-[15px]">{he.tagline}</p>
              <ul className="m-0 list-none p-0">
                {items.map((k) => (
                  <li key={k} style={{ borderTop: "1px solid var(--line)" }}>
                    <button type="button" className="l-row flex w-full items-center justify-between py-3 text-start text-[16px]" onClick={() => setPage(k)}>
                      {he.menuItems[k]}<Ic.chevron size={18} className="l-soft" />
                    </button>
                  </li>
                ))}
                <MailMenuItem onPick={onClose} />
                <li style={{ borderTop: "1px solid var(--line)" }}>
                  <label className="flex cursor-pointer items-center justify-between gap-3 py-3 text-[16px]">
                    <span>{he.menuItems.simple}</span>
                    <input type="checkbox" className="l-switch" checked={simple} onChange={(e) => set({ simple: e.target.checked })} />
                  </label>
                </li>
              </ul>
              <DataLine />
            </>
          )}
        </div>
      </motion.aside>
    </motion.div>
  );
}

function DataLine() {
  const meta = useData((s) => s.meta);
  if (!meta) return null;
  return <p className="m-0 mt-3 text-[13px] l-soft">{he.sourceName["open-meteo"]} · {he.updated(hhmm(meta.run))}{meta.alertsOk === false ? ` · ${he.alerts.unavailable}` : ""}</p>;
}

/** שורת מצב: אין חיבור / נתונים ישנים (spec 14) */
export function StatusLine() {
  const meta = useData((s) => s.meta);
  const now = useNow();
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    addEventListener("online", on); addEventListener("offline", off);
    return () => { removeEventListener("online", on); removeEventListener("offline", off); };
  }, []);
  if (!meta) return null;
  const age = now - Date.parse(meta.run);
  const bad = age > 7 * 3600_000;
  const msg = !online ? he.offline(hhmm(meta.run)) : bad ? he.staleBad(hhmm(meta.run)) : age > 4 * 3600_000 ? he.stale(hhmm(meta.run)) : null;
  if (!msg) return null;
  return <div role="status" className={`l-banner ${bad ? "is-warn" : ""}`}><Ic.info size={17} /><span>{msg}</span></div>;
}
