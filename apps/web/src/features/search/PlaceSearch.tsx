/** חיפוש מקום – על places.json מקומית, בלי שרת. "המיקום שלי" בתוך החיפוש (7.2) */
import { searchPlaces } from "@mabachutz/advisor/places";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { he } from "../../i18n/he";
import { locate, sendQuestion } from "../../lib/advisor";
import { useData } from "../../lib/data";
import { type CtxPlace, useApp } from "../../state/store";
import { Ic } from "../../ui/Icons";
import { runActions } from "../map/actions";
import { mapRef, viewPadding } from "../map/map-ref";

export function PlaceSearch() {
  const open = useApp((s) => s.searchOpen);
  return <AnimatePresence>{open && <Dialog />}</AnimatePresence>;
}

function Dialog() {
  const set = useApp((s) => s.set);
  const places = useData((s) => s.places);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(() => searchPlaces(q, places, 7), [q, places]);
  const close = () => set({ searchOpen: false, pendingQ: null });

  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  const choose = (p: CtxPlace) => {
    const pending = useApp.getState().pendingQ;
    set({ place: p, compare: [], searchOpen: false, pendingQ: null, sheet: 1, time: null });
    if (p.id) runActions([{ type: "fly_to", place: p.id }]);
    else mapRef.map?.flyTo({ center: [p.lon, p.lat], zoom: 9.5, padding: viewPadding() });
    if (pending) void sendQuestion(pending, { silent: true }); // שאלה שחיכתה למקום (5.6)
  };

  return (
    <motion.div className="fixed inset-0 z-50 flex items-start justify-center bg-black/20 p-3 pt-[10vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}>
      <motion.div role="dialog" aria-modal aria-label={he.search} className="l-panel w-full max-w-[480px] p-3" style={{ background: "var(--glass-strong)" }}
        initial={{ opacity: 0, y: -10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}>
        <div className="l-field">
          <Ic.search size={19} className="l-soft" />
          <input ref={input} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={he.searchPlaceholder} aria-label={he.searchPlaceholder}
            role="combobox" aria-expanded={results.length > 0} aria-controls="place-results" aria-activedescendant={results[sel] ? `pr-${results[sel]!.id}` : undefined}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((x) => Math.min(results.length - 1, x + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setSel((x) => Math.max(0, x - 1)); }
              if (e.key === "Enter" && results[sel]) { const r = results[sel]!; choose({ lat: r.lat, lon: r.lon, name: r.name, cell: r.cell, id: r.id }); }
            }} />
          <button type="button" className="l-icon-btn" style={{ width: 40, height: 40 }} aria-label={he.close} onClick={close}><Ic.close size={18} /></button>
        </div>
        <ul id="place-results" role="listbox" className="m-0 mt-2 max-h-[52vh] list-none overflow-auto p-0">
          <li>
            <button type="button" className="l-row flex w-full items-center gap-2.5 rounded-xl px-3 py-3 text-start" disabled={busy}
              onClick={async () => { setBusy(true); const p = await locate(); setBusy(false); if (p) choose(p); }}>
              <span className="text-accent"><Ic.locate size={19} /></span>{busy ? he.locating : he.myLocation}
            </button>
          </li>
          {results.map((p, i) => (
            <li key={p.id} id={`pr-${p.id}`} role="option" aria-selected={i === sel}>
              <button type="button" className={`l-row flex w-full items-center gap-2.5 rounded-xl px-3 py-3 text-start ${i === sel && q ? "is-sel" : ""}`}
                onMouseEnter={() => setSel(i)}
                onClick={() => choose({ lat: p.lat, lon: p.lon, name: p.name, cell: p.cell, id: p.id })}>
                <span className="l-soft"><Ic.pin size={18} /></span>
                <span>{p.name}{p.alt[0] ? <span className="text-[14px] l-soft"> · {p.alt[0]}</span> : null}</span>
              </button>
            </li>
          ))}
          {q.trim() && results.length === 0 && <li className="px-3 py-3 l-soft">{he.notFound(q.trim())}</li>}
        </ul>
      </motion.div>
    </motion.div>
  );
}
