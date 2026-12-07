/** spec 9.6 + 5.3 – מבצע פעולות מפה מהיועץ, רק מהרשימה הסגורה */
import type { MapAction } from "@mabachutz/core/contracts";
import { cellIdFor } from "@mabachutz/core/geo";
import { useData } from "../../lib/data";
import { reducedMotion } from "../../lib/hooks";
import { type CtxPlace, useApp } from "../../state/store";
import { mapRef, viewPadding } from "./map-ref";

const ISRAEL: [[number, number], [number, number]] = [[34.25, 29.45], [35.9, 33.33]];

function resolve(id: string): CtxPlace | null {
  const p = useData.getState().places.find((x) => x.id === id);
  if (p) return { lat: p.lat, lon: p.lon, name: p.name, cell: p.cell, id: p.id };
  const s = useApp.getState();
  if (s.place && (s.place.id === id || `pt_${s.place.cell}` === id)) return s.place;
  return null;
}

export function runActions(actions: MapAction[]): void {
  const s = useApp.getState();
  const map = mapRef.map;
  const anim = !reducedMotion();
  for (const a of actions) {
    switch (a.type) {
      case "fly_to": {
        const p = resolve(a.place);
        if (!p) break;
        if (!s.place || s.place.cell !== p.cell) s.set({ place: p, compare: [] });
        map?.flyTo({ center: [p.lon, p.lat], zoom: a.zoom ?? 9, padding: viewPadding(), pitch: s.simple ? 0 : 38, duration: anim ? 1800 : 0, essential: false });
        break;
      }
      case "fit": {
        if (a.israel || !a.places?.length) { map?.fitBounds(ISRAEL, { padding: viewPadding(), duration: anim ? 1500 : 0 }); break; }
        fitTo(a.places.map(resolve).filter((x): x is CtxPlace => !!x), anim);
        break;
      }
      case "compare": {
        const ps = a.places.map(resolve).filter((x): x is CtxPlace => !!x);
        if (ps.length >= 2) { s.set({ compare: ps }); fitTo(ps, anim); }
        break;
      }
      case "set_time": {
        const from = Date.parse(a.from);
        const now = Date.now();
        s.set({ time: Math.abs(from - now) < 45 * 60_000 ? null : { from: a.from }, range: a.to ? { from: a.from, to: a.to } : null });
        break;
      }
      case "play_time":
        s.set({ time: { from: a.from }, playing: { to: Date.parse(a.to) } });
        break;
      case "show_layer":
        if (a.layer === "rain" || a.layer === "temperature" || a.layer === "clouds") s.set({ layer: a.layer });
        break;
      case "clear":
        s.set({ compare: [], range: null });
        break;
    }
  }
}

function fitTo(ps: CtxPlace[], anim: boolean) {
  const map = mapRef.map;
  if (!map || ps.length === 0) return;
  const lons = ps.map((p) => p.lon), lats = ps.map((p) => p.lat);
  const b: [[number, number], [number, number]] = [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]];
  map.fitBounds(b, { padding: viewPadding(), maxZoom: 9.5, duration: anim ? 1500 : 0 });
}

export const placeFromCtx = (p: { lat: number; lon: number; name: string; cell?: string }): CtxPlace => ({ ...p, cell: p.cell ?? cellIdFor(p.lat, p.lon) });
