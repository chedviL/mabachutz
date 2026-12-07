/**
 * המפה – הבמה (spec 8). אבטיפוס שלב 0: בלי אריחים חיצוניים בכלל (נטפרי) –
 * היבשה מקו המתאר שלנו, שמות הערים כ-HTML (בלי glyphs), שכבת מזג אוויר מהרשת.
 * בשלב 1: basemap.pmtiles + terrain מ-R2 (docs/architecture.md סעיף 8).
 */
import { cellIdFor, inBbox } from "@mabachutz/core/geo";
import maplibregl, { type ImageSource, type Map as MLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { useData } from "../../lib/data";
import { he } from "../../i18n/he";
import { displayMs, useApp } from "../../state/store";
import { mapRef, viewPadding } from "./map-ref";
import { gridExtent, imageCoords, renderLayer, valueAt } from "./wx";

/** תוויות ערים לפי עדיפות: 1 תמיד, 2 מזום 7.6, 3 מזום 8.6 – כדי שלא יעלו זו על זו */
const TIER: Record<string, 1 | 2 | 3> = {
  jerusalem: 1, "tel-aviv": 1, haifa: 1, "beer-sheva": 1, eilat: 1, tiberias: 1, "mitzpe-ramon": 1, "kiryat-shmona": 1, "ein-bokek": 1,
  safed: 2, ashdod: 2, netanya: 2, afula: 2, dimona: 2, katzrin: 2, hadera: 2, ariel: 2, arad: 2,
  "bnei-brak": 3, "beit-shemesh": 3, ashkelon: 3, "petah-tikva": 3, rehovot: 3, "modiin-illit": 3, "beitar-illit": 3, elad: 3, nahariya: 3, karmiel: 3,
};
const tierFor = (z: number) => (z >= 8.6 ? 3 : z >= 7.6 ? 2 : 1);
const ISRAEL_BOUNDS: [[number, number], [number, number]] = [[34.25, 29.45], [35.9, 33.33]];

export function MapStage() {
  const el = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const outline = useData((s) => s.outline);
  const grid = useData((s) => s.grid);
  const places = useData((s) => s.places);
  const layer = useApp((s) => s.layer);
  const time = useApp((s) => s.time);
  const place = useApp((s) => s.place);
  const compare = useApp((s) => s.compare);
  const canvas = useRef<HTMLCanvasElement>(document.createElement("canvas"));
  const labels = useRef<Map<string, { m: maplibregl.Marker; el: HTMLElement }>>(new Map());

  // יצירת המפה
  useEffect(() => {
    if (!el.current) return;
    let map: MLMap;
    try {
      map = new maplibregl.Map({
        container: el.current,
        style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": cssVar("--outside") } }] },
        bounds: ISRAEL_BOUNDS,
        fitBoundsOptions: { padding: viewPadding() },
        maxBounds: [[31.5, 28.5], [38.5, 34.3]],
        minZoom: 5.5, maxZoom: 12,
        attributionControl: { compact: true, customAttribution: "תחזית: Open-Meteo" },
        dragRotate: false, pitchWithRotate: false,
        fadeDuration: 0,
      });
    } catch {
      setFailed(true); // בלי WebGL – הכל עובד בלי המפה (spec 14)
      return;
    }
    map.touchZoomRotate.disableRotation();
    mapRef.map = map;
    const setTier = () => { el.current?.parentElement?.setAttribute("data-tier", String(tierFor(map.getZoom()))); };
    map.on("load", () => { setReady(true); setTier(); });
    map.on("zoomend", setTier);
    map.on("error", () => {});
    const touched = () => useApp.getState().set({ mapTouchedAt: Date.now() });
    map.on("dragstart", touched);
    map.on("wheel", touched);
    map.on("touchstart", touched);
    map.on("click", (e) => {
      const { lat, lng } = e.lngLat;
      const s = useApp.getState();
      if (!inBbox(lat, lng)) { s.set({ notice: he.outOfCoverage }); return; }
      const near = nearest(useData.getState().places, lat, lng);
      const name = near && near.d < 2.5 ? near.p.name : near && near.d < 12 ? he.near(near.p.name) : he.pointName;
      const pl = { lat, lon: lng, name, cell: cellIdFor(lat, lng), id: near && near.d < 2.5 ? near.p.id : undefined };
      if (e.originalEvent.ctrlKey || e.originalEvent.metaKey) {
        s.set({ compare: [...s.compare.filter((c) => c.cell !== pl.cell), pl].slice(-3) });
        return;
      }
      s.set({ place: pl, compare: [], sheet: s.sheet === 0 ? 1 : s.sheet, notice: null });
    });
    // לחיצה ארוכה בטלפון = הוספה להשוואה (7.2)
    let press = 0;
    map.on("touchstart", (e) => { if (e.originalEvent.touches.length === 1) press = window.setTimeout(() => {
      const { lat, lng } = e.lngLat; if (!inBbox(lat, lng)) return;
      const near = nearest(useData.getState().places, lat, lng);
      const s = useApp.getState();
      s.set({ compare: [...s.compare, { lat, lon: lng, name: near && near.d < 12 ? near.p.name : he.pointName, cell: cellIdFor(lat, lng) }].slice(-3) });
      navigator.vibrate?.(20);
    }, 600); });
    for (const ev of ["touchend", "touchmove", "dragstart"] as const) map.on(ev, () => clearTimeout(press));
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el.current);
    return () => { ro.disconnect(); map.remove(); mapRef.map = null; };
  }, []);

  // יבשה, ים וגבול
  useEffect(() => {
    const map = mapRef.map;
    if (!ready || !map || !outline || map.getSource("land")) return;
    map.addSource("land", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [outline.lonlat] } } });
    map.addSource("water", { type: "geojson", data: { type: "FeatureCollection", features: outline.water.map((w) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [w] } })) } });
    map.addSource("mask", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[30, 26], [40, 26], [40, 36], [30, 36], [30, 26]], [...outline.lonlat].reverse()] } } });
    map.addLayer({ id: "land", type: "fill", source: "land", paint: { "fill-color": cssVar("--land") } });
    map.addLayer({ id: "mask", type: "fill", source: "mask", paint: { "fill-color": cssVar("--outside") } });
    map.addLayer({ id: "water", type: "fill", source: "water", paint: { "fill-color": cssVar("--outside") } });
    map.addLayer({ id: "coast", type: "line", source: "land", paint: { "line-color": cssVar("--coast"), "line-width": 1.2 } });
  }, [ready, outline]);

  // צבעי האווירה – המפה מתעדכנת עם הממשק (15.2)
  useEffect(() => {
    const obs = new MutationObserver(() => {
      const map = mapRef.map; if (!map?.getLayer("land")) return;
      map.setPaintProperty("bg", "background-color", cssVar("--outside"));
      map.setPaintProperty("land", "fill-color", cssVar("--land"));
      map.setPaintProperty("mask", "fill-color", cssVar("--outside"));
      map.setPaintProperty("water", "fill-color", cssVar("--outside"));
      map.setPaintProperty("coast", "line-color", cssVar("--coast"));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-atm"] });
    return () => obs.disconnect();
  }, []);

  // שכבת מזג האוויר
  const ms = displayMs({ time });
  useEffect(() => {
    const map = mapRef.map;
    if (!ready || !map || !grid || !map.getLayer("mask")) return;
    const e = gridExtent(grid);
    renderLayer(canvas.current, grid, e, layer, ms);
    const url = canvas.current.toDataURL();
    const src = map.getSource("wx") as ImageSource | undefined;
    if (src) src.updateImage({ url, coordinates: imageCoords(e, grid.step) });
    else {
      map.addSource("wx", { type: "image", url, coordinates: imageCoords(e, grid.step) });
      map.addLayer({ id: "wx", type: "raster", source: "wx", paint: { "raster-resampling": "linear", "raster-fade-duration": 0, "raster-opacity": 0.95 } }, "mask");
    }
  }, [ready, grid, layer, ms]);

  // תוויות ערים עם ערך השכבה
  useEffect(() => {
    const map = mapRef.map;
    if (!ready || !map || places.length === 0) return;
    const idx = grid ? new Map(grid.cells.map((c, i) => [c, i])) : null;
    for (const p of places) {
      const tier = TIER[p.id];
      if (!tier) continue;
      let L = labels.current.get(p.id);
      if (!L) {
        const div = document.createElement("div");
        div.className = `city-label t${tier}`;
        L = { el: div, m: new maplibregl.Marker({ element: div }).setLngLat([p.lon, p.lat]).addTo(map) };
        labels.current.set(p.id, L);
      }
      const i = idx?.get(p.cell);
      const v = grid && i != null ? valueAt(grid, layer === "rain" ? "temperature" : layer, i, ms) : null;
      const unit = layer === "clouds" ? "%" : "°";
      L.el.innerHTML = `<b>${p.name}</b>${v != null ? `<span class="num">${Math.round(v)}${unit}</span>` : ""}`;
    }
  }, [ready, places, grid, layer, ms]);

  // סיכות: מקום נבחר והשוואה
  useEffect(() => {
    const map = mapRef.map;
    if (!ready || !map) return;
    const ms: maplibregl.Marker[] = [];
    if (compare.length) compare.forEach((c, i) => { const d = document.createElement("div"); d.className = "pin-num num"; d.textContent = String(i + 1); ms.push(new maplibregl.Marker({ element: d }).setLngLat([c.lon, c.lat]).addTo(map)); });
    else if (place) { const d = document.createElement("div"); d.className = "pin"; ms.push(new maplibregl.Marker({ element: d, anchor: "bottom-left", offset: [-2, 2] }).setLngLat([place.lon, place.lat]).addTo(map)); }
    return () => ms.forEach((m) => m.remove());
  }, [ready, place, compare]);

  if (failed) return <div className="absolute inset-0 grid place-items-center text-soft">{he.mapUnavailable}</div>;
  return (
    <div className="absolute inset-0">
      {/* maplibre-gl.css קובע position:relative על המכל – לכן מכל פנימי בגובה מלא */}
      <div ref={el} style={{ width: "100%", height: "100%" }} role="application" aria-label="מפת מזג האוויר של ישראל" />
    </div>
  );
}

function cssVar(n: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(n).trim() || "#ccc";
}

function nearest(places: { lat: number; lon: number; name: string; id: string }[], lat: number, lon: number) {
  let best: { p: (typeof places)[number]; d: number } | null = null;
  for (const p of places) {
    const d = Math.hypot((p.lat - lat) * 111, (p.lon - lon) * 94.5);
    if (!best || d < best.d) best = { p, d };
  }
  return best;
}

