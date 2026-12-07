/** חיפוש מקום – על places.json מקומית, בלי שרת. "המיקום שלי" בתוך החיפוש (7.2) */
import { searchPlaces } from "@mabachutz/advisor/places";
import { useEffect, useMemo, useRef, useState } from "react";
import { locate, sendQuestion } from "../../lib/advisor";
import { useData } from "../../lib/data";
import { he } from "../../i18n/he";
import { type CtxPlace, useApp } from "../../state/store";
import { runActions } from "../map/actions";
import { mapRef, viewPadding } from "../map/map-ref";

export function PlaceSearch() {
  const open = useApp((s) => s.searchOpen);
  const set = useApp((s) => s.set);
  const places = useData((s) => s.places);
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(() => searchPlaces(q, places, 7), [q, places]);

  useEffect(() => { if (open) { setQ(""); setTimeout(() => input.current?.focus(), 30); } }, [open]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") set({ searchOpen: false, pendingQ: null }); };
    if (open) addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open, set]);

  if (!open) return null;

  const choose = (p: CtxPlace) => {
    const pending = useApp.getState().pendingQ;
    set({ place: p, compare: [], searchOpen: false, pendingQ: null, sheet: 1 });
    if (p.id) runActions([{ type: "fly_to", place: p.id }]);
    if (pending) void sendQuestion(pending, { silent: true }); // שאלה שחיכתה למקום (5.6)
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/25 p-4 pt-[12vh]" onClick={() => set({ searchOpen: false, pendingQ: null })}>
      <div role="dialog" aria-modal aria-label={he.search} className="glass w-full max-w-md rounded-3xl p-3" onClick={(e) => e.stopPropagation()}>
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={he.searchPlaceholder} aria-label={he.searchPlaceholder}
          onKeyDown={(e) => { if (e.key === "Enter" && results[0]) { const r = results[0]; choose({ lat: r.lat, lon: r.lon, name: r.name, cell: r.cell, id: r.id }); } }}
          className="ring-accent h-12 w-full rounded-2xl border border-[color-mix(in_srgb,var(--atm-ink)_14%,transparent)] bg-transparent px-4 text-[16px] outline-none" />
        <ul className="mt-2 max-h-[50vh] overflow-auto">
          <li>
            <button type="button" className="w-full rounded-xl px-3 py-3 text-start hover:bg-black/5"
              onClick={async () => { const p = await locate(); if (p) { choose(p); mapRef.map?.flyTo({ center: [p.lon, p.lat], zoom: 10, padding: viewPadding() }); } }}>
              {he.myLocation}
            </button>
          </li>
          {results.map((p) => (
            <li key={p.id}>
              <button type="button" className="w-full rounded-xl px-3 py-3 text-start hover:bg-black/5" onClick={() => choose({ lat: p.lat, lon: p.lon, name: p.name, cell: p.cell, id: p.id })}>
                {p.name}{p.alt[0] ? <span className="text-sm text-soft"> · {p.alt[0]}</span> : null}
              </button>
            </li>
          ))}
          {q.trim() && results.length === 0 && <li className="px-3 py-3 text-soft">{he.notFound(q.trim())}</li>}
        </ul>
      </div>
    </div>
  );
}
