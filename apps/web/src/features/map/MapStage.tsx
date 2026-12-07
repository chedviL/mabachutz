/**
 * המפה – הבמה (spec 8). ישראל בתלת־ממד עדין: תבליט מנתוני גובה פתוחים שמוגשים מהדומיין שלנו (נטפרי – בלי אריחים חיצוניים),
 * הצללה בצבעי המותג, שמות בעברית כ-HTML (בלי גופנים חיצוניים), שכבת מזג אוויר מהרשת.
 * כל הצבעים נקראים מהטוקנים ומתעדכנים עם האווירה. המפה לעולם לא מעכבת: אם אין WebGL – הודעה שקטה, וכל השאר עובד.
 */
import { cellIdFor, inBbox } from "@mabachutz/core/geo";
import type { Place } from "@mabachutz/core/contracts";
import maplibregl, { type ImageSource, type Map as MLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { he } from "../../i18n/he";
import { useData } from "../../lib/data";
import { reducedMotion } from "../../lib/hooks";
import { type MapTokens, mapTokens, rgba } from "../../lib/tokens";
import { displayMs, useApp } from "../../state/store";
import { ISRAEL, mapRef, viewPadding } from "./map-ref";
import { gridExtent, imageCoords, renderLayer, valueAt } from "./wx";

/** תוויות ערים לפי עדיפות: 1 תמיד, 2 מזום 7.6, 3 מזום 8.6 – כדי שלא יעלו זו על זו */
const TIER: Record<string, 1 | 2 | 3> = {
  jerusalem: 1, "tel-aviv": 1, haifa: 1, "beer-sheva": 1, eilat: 1, tiberias: 1, "mitzpe-ramon": 1, "kiryat-shmona": 1, "ein-bokek": 1,
  safed: 2, ashdod: 2, netanya: 2, afula: 2, dimona: 2, katzrin: 2, hadera: 2, ariel: 2, arad: 2,
  "bnei-brak": 3, "beit-shemesh": 3, ashkelon: 3, "petah-tikva": 3, rehovot: 3, "modiin-illit": 3, "beitar-illit": 3, elad: 3, nahariya: 3, karmiel: 3,
};
const tierFor = (z: number) => (z >= 8.6 ? 3 : z >= 7.6 ? 2 : 1);
const ILLUM: Record<string, number> = { morning: 60, noon: 335, evening: 290, night: 330 };
/** תחום אריחי הגובה שהוכנו (data/tiles/fetch-terrain.ts) – לא מבקשים מחוץ לו */
const DEM_BOUNDS: [number, number, number, number] = [33.9, 29.2, 36.2, 33.6];
const RELIEF = 1.5;
export const PITCH = 38;

const demUrl = () => new URL(`${import.meta.env.BASE_URL}terrain/{z}/{x}/{y}.png`, location.href).href.replace(/%7B/g, "{").replace(/%7D/g, "}");

export function MapStage({ panelOpen }: { panelOpen: boolean }) {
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
  const simple = useApp((s) => s.simple);
  const canvas = useRef<HTMLCanvasElement>(document.createElement("canvas"));
  const labels = useRef<Map<string, { m: maplibregl.Marker; el: HTMLElement }>>(new Map());
  const tk = useRef<MapTokens | null>(null);
  const [tokKey, setTokKey] = useState(0);

  // ── יצירה ──
  useEffect(() => {
    if (!el.current) return;
    const k = mapTokens(document.documentElement);
    tk.current = k;
    const s0 = useApp.getState();
    let map: MLMap;
    try {
      map = new maplibregl.Map({
        container: el.current,
        style: {
          version: 8,
          sources: {
            dem: { type: "raster-dem", tiles: [demUrl()], tileSize: 256, maxzoom: 10, encoding: "terrarium", bounds: DEM_BOUNDS },
            demhs: { type: "raster-dem", tiles: [demUrl()], tileSize: 256, maxzoom: 10, encoding: "terrarium", bounds: DEM_BOUNDS },
          },
          layers: [
            { id: "bg", type: "background", paint: { "background-color": rgba(k.outside) } },
            { id: "hs", type: "hillshade", source: "demhs", paint: { "hillshade-exaggeration": 0.9, "hillshade-illumination-anchor": "map" } },
          ],
          ...(s0.simple ? {} : { terrain: { source: "dem", exaggeration: RELIEF } }),
        },
        bounds: ISRAEL,
        fitBoundsOptions: { padding: viewPadding(false) },
        pitch: s0.simple || innerWidth < 768 ? 0 : PITCH, maxPitch: 60,
        maxBounds: [[31.5, 28.3], [38.5, 34.6]],
        minZoom: 5.5, maxZoom: 12,
        attributionControl: false,
        dragRotate: false, pitchWithRotate: false, touchPitch: false,
        fadeDuration: 0,
      });
    } catch {
      setFailed(true); // בלי WebGL – הכל עובד בלי המפה (spec 14)
      return;
    }
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: "תחזית: Open-Meteo · תבליט: Mapzen / SRTM · קו חוף: © OpenStreetMap" }), "bottom-right");
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    mapRef.map = map;
    const setTier = () => el.current?.parentElement?.setAttribute("data-tier", String(tierFor(map.getZoom())));
    map.once("style.load", () => { setReady(true); setTier(); });
    map.on("zoomend", setTier);
    map.on("error", () => {}); // אריח שנחסם או חסר – נכשל בשקט
    const touched = () => useApp.getState().set({ mapTouchedAt: Date.now() });
    map.on("dragstart", touched);
    map.on("wheel", touched);
    map.on("touchstart", touched);
    map.on("click", (e) => {
      const { lat, lng } = e.lngLat;
      const s = useApp.getState();
      if (!inBbox(lat, lng)) { s.set({ notice: he.outOfCoverage }); return; }
      const pl = pointPlace(useData.getState().places, lat, lng);
      if (e.originalEvent.ctrlKey || e.originalEvent.metaKey) {
        s.set({ compare: [...s.compare.filter((c) => c.cell !== pl.cell), pl].slice(-3) });
        return;
      }
      s.set({ place: pl, compare: [], sheet: s.sheet === 0 ? 1 : s.sheet, notice: null });
    });
    // לחיצה ארוכה בטלפון = הוספה להשוואה (7.2)
    let press = 0;
    map.on("touchstart", (e) => {
      if (e.originalEvent.touches.length !== 1) return;
      press = window.setTimeout(() => {
        const { lat, lng } = e.lngLat;
        if (!inBbox(lat, lng)) return;
        const s = useApp.getState();
        s.set({ compare: [...s.compare, pointPlace(useData.getState().places, lat, lng)].slice(-3) });
        navigator.vibrate?.(20);
      }, 650);
    });
    for (const ev of ["touchend", "touchmove", "dragstart"] as const) map.on(ev, () => clearTimeout(press));
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el.current);
    // האווירה משתנה ← הצבעים עוברים בהדרגה (עוקבים אחרי מעבר ה-CSS)
    let raf = 0;
    const follow = () => {
      cancelAnimationFrame(raf);
      const start = performance.now();
      const step = () => {
        tk.current = mapTokens(document.documentElement);
        paint(map, tk.current);
        if (performance.now() - start < (reducedMotion() ? 0 : 1600)) raf = requestAnimationFrame(step);
        else setTokKey((x) => x + 1);
      };
      step();
    };
    map.once("style.load", follow);
    const mo = new MutationObserver(follow);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-wx", "data-tod", "data-season"] });
    return () => { mo.disconnect(); cancelAnimationFrame(raf); ro.disconnect(); map.remove(); mapRef.map = null; labels.current.clear(); };
  }, []);

  // ── יבשה, ים, מסכה וקו חוף (קו המתאר שלנו) ──
  useEffect(() => {
    const map = mapRef.map, k = tk.current;
    if (!ready || !map || !outline || !k || map.getSource("land")) return;
    map.addSource("land", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [outline.lonlat] } } });
    map.addSource("water", { type: "geojson", data: { type: "FeatureCollection", features: outline.water.map((w) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [w] } })) } });
    map.addSource("mask", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[30, 26], [40, 26], [40, 36], [30, 36], [30, 26]], [...outline.lonlat].reverse()] } } });
    map.addLayer({ id: "land", type: "fill", source: "land", paint: { "fill-color": rgba(k.land) } }, "hs");
    map.addLayer({ id: "mask", type: "fill", source: "mask", paint: { "fill-color": rgba(k.outside) } }, "hs");
    map.addLayer({ id: "water", type: "fill", source: "water", paint: { "fill-color": rgba(k.water) } }, "hs");
    if (outline.sea) {
      map.addSource("sea", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [outline.sea] } } });
      map.addLayer({ id: "sea", type: "fill", source: "sea", paint: { "fill-color": rgba(k.water), "fill-antialias": true } }, "land");
    }
    map.addLayer({ id: "coast", type: "line", source: "land", paint: { "line-color": rgba(k.coast, 0.55), "line-width": 0.9 } });
    paint(map, k);
  }, [ready, outline]);

  // ── תצוגה פשוטה: בלי תלת־ממד ──
  useEffect(() => {
    const map = mapRef.map;
    if (!ready || !map) return;
    map.setTerrain(simple ? null : { source: "dem", exaggeration: RELIEF });
    if (simple || innerWidth >= 768 || useApp.getState().place) map.easeTo({ pitch: simple ? 0 : PITCH, duration: reducedMotion() ? 0 : 700 });
  }, [ready, simple]);

  // ── שכבת מזג האוויר ──
  const ms = displayMs({ time });
  useEffect(() => {
    const map = mapRef.map, k = tk.current;
    if (!ready || !map || !grid || !k || !map.getLayer("mask")) return;
    const e = gridExtent(grid);
    renderLayer(canvas.current, grid, e, layer, ms, k);
    const url = canvas.current.toDataURL();
    const src = map.getSource("wx") as ImageSource | undefined;
    if (src) src.updateImage({ url, coordinates: imageCoords(e, grid.step) });
    else {
      map.addSource("wx", { type: "image", url, coordinates: imageCoords(e, grid.step) });
      map.addLayer({ id: "wx", type: "raster", source: "wx", paint: { "raster-resampling": "linear", "raster-fade-duration": 0, "raster-opacity": 0.95 } }, "mask");
    }
  }, [ready, grid, layer, ms, tokKey, outline]);

  // ── תוויות ערים עם ערך השכבה ──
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
        div.className = `l-city t${tier}`;
        L = { el: div, m: new maplibregl.Marker({ element: div }).setLngLat([p.lon, p.lat]).addTo(map) };
        labels.current.set(p.id, L);
      }
      const i = idx?.get(p.cell);
      const v = grid && i != null ? valueAt(grid, layer === "clouds" ? "clouds" : "temperature", i, ms) : null;
      const unit = layer === "clouds" ? "%" : "°";
      L.el.replaceChildren();
      const b = document.createElement("b"); b.textContent = p.name; L.el.append(b);
      if (v != null) { const s = document.createElement("span"); s.className = "l-num"; s.textContent = `${Math.round(v)}${unit}`; L.el.append(s); }
      const near = (pl: { lat: number; lon: number } | null) => !!pl && Math.hypot(pl.lat - p.lat, pl.lon - p.lon) < 0.06;
      L.el.classList.toggle("is-dim", compare.length ? compare.some(near) : near(place));
    }
  }, [ready, places, grid, layer, ms, place, compare]);

  // ── סימונים: מקום נבחר והשוואה ──
  useEffect(() => {
    const map = mapRef.map;
    if (!ready || !map) return;
    const ms_: maplibregl.Marker[] = [];
    if (compare.length) {
      compare.forEach((c, i) => {
        const d = document.createElement("div");
        const n = document.createElement("div"); n.className = "l-cmp l-num"; n.textContent = String(i + 1);
        const l = document.createElement("div"); l.className = "l-cmp-label"; l.textContent = c.name;
        d.append(n, l);
        ms_.push(new maplibregl.Marker({ element: d }).setLngLat([c.lon, c.lat]).addTo(map));
      });
    } else if (place) {
      const d = document.createElement("div");
      d.className = "l-pin";
      d.innerHTML = "<div class=\"halo\"></div><div class=\"stem\"></div><div class=\"dot\"></div><div class=\"tag\"><span></span><span class=\"l-num\"></span></div>";
      d.querySelector(".tag span")!.textContent = place.name;
      ms_.push(new maplibregl.Marker({ element: d, anchor: "center" }).setLngLat([place.lon, place.lat]).addTo(map));
    }
    return () => ms_.forEach((m) => m.remove());
  }, [ready, place, compare]);

  // טמפרטורה על התגית של המקום הנבחר
  useEffect(() => {
    const tag = el.current?.parentElement?.querySelector(".l-pin .tag .l-num");
    if (!tag || !grid || !place) return;
    const i = grid.cells.indexOf(place.cell);
    const v = i >= 0 ? valueAt(grid, "temperature", i, ms) : null;
    tag.textContent = v != null ? `${Math.round(v)}°` : "";
  }, [ready, place, grid, ms, compare]);

  // ── כשהחלון נפתח/נסגר – שומרים על המקום בתוך האזור הגלוי ──
  useEffect(() => {
    const map = mapRef.map;
    if (!ready || !map) return;
    if (!panelOpen && !useApp.getState().place) map.fitBounds(ISRAEL, { padding: viewPadding(false), duration: reducedMotion() ? 0 : 900 });
  }, [ready, panelOpen]);

  if (failed) return <div className="absolute inset-0 grid place-items-center p-8 text-center l-soft">{he.mapUnavailable}</div>;
  return (
    <div className="absolute inset-0" style={{ opacity: ready ? 1 : 0, transition: "opacity 700ms var(--ease-out)" }}>
      <div ref={el} style={{ width: "100%", height: "100%" }} role="application" aria-label="מפת מזג האוויר של ישראל. לחצו על מקום כדי לראות את התחזית שלו." />
    </div>
  );
}

function paint(map: MLMap, k: MapTokens) {
  const tod = document.documentElement.dataset.tod ?? "noon";
  const set = (l: string, p: string, v: unknown) => { if (map.getLayer(l)) map.setPaintProperty(l, p, v); };
  set("bg", "background-color", rgba(k.outside));
  set("land", "fill-color", rgba(k.land));
  set("mask", "fill-color", rgba(k.outside));
  set("water", "fill-color", rgba(k.water));
  set("sea", "fill-color", rgba(k.water));
  set("coast", "line-color", rgba(k.coast, 0.55));
  set("edge", "line-color", rgba(k.shadow, tod === "night" ? 0.5 : 0.2));
  set("hs", "hillshade-shadow-color", rgba(k.shadow, k.reliefShade));
  set("hs", "hillshade-highlight-color", rgba(k.light, tod === "night" ? k.reliefShade * 0.4 : k.reliefShade * 0.85));
  set("hs", "hillshade-accent-color", rgba(k.shadow, k.reliefShade * 0.5));
  set("hs", "hillshade-illumination-direction", ILLUM[tod] ?? 335);
  map.setSky({
    "sky-color": rgba(k.sky), "horizon-color": rgba(k.horizon), "fog-color": rgba(k.outside),
    "sky-horizon-blend": 0.7, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.25, "atmosphere-blend": 0,
  });
}

function pointPlace(places: Place[], lat: number, lon: number) {
  let best: { p: Place; d: number } | null = null;
  for (const p of places) {
    const d = Math.hypot((p.lat - lat) * 111, (p.lon - lon) * 94.5);
    if (!best || d < best.d) best = { p, d };
  }
  const exact = best && best.d < 2.5 ? best.p : null;
  return exact
    ? { lat: exact.lat, lon: exact.lon, name: exact.name, cell: exact.cell, id: exact.id }
    : { lat, lon, name: best && best.d < 12 ? he.near(best.p.name) : he.pointName, cell: cellIdFor(lat, lon) };
}
