/**
 * מפת המעבדה – הבמה. כל הצבעים נקראים מהטוקנים (tokens.css) ומתעדכנים במעבר הדרגתי.
 * תבליט תלת־ממדי מקומי (relief.ts), שמות בעברית כ-HTML (בלי glyphs חיצוניים), שכבת מזג אוויר מקנבס.
 * המפה לעולם לא מעכבת: אם אין WebGL – הודעה שקטה, וכל השאר עובד.
 */
import type { Feature, FeatureCollection } from "geojson";
import maplibregl, { type ImageSource, type Map as MLMap, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import outline from "../data/outline.json";
import { PLACES, type Scenario } from "../fixtures";
import { cloudAt, dustAt, rainField, tAt } from "../model";
import type { LayerId, PlaceSel, Screen } from "../state";
import { t as T } from "../texts";
import { type MapTokens, type RGBA, mapTokens, rgba } from "../tokens";
import { landAt, registerDemProtocol } from "./relief";

const ISRAEL: [[number, number], [number, number]] = [[34.25, 29.45], [35.9, 33.33]];
const WX = { LON0: 34.15, LON1: 35.95, LAT0: 29.4, LAT1: 33.45, RES: 0.02 };
const WW = Math.round((WX.LON1 - WX.LON0) / WX.RES), WH = Math.round((WX.LAT1 - WX.LAT0) / WX.RES);
const WX_COORDS: [[number, number], [number, number], [number, number], [number, number]] =
  [[WX.LON0, WX.LAT1], [WX.LON1, WX.LAT1], [WX.LON1, WX.LAT0], [WX.LON0, WX.LAT0]];
const ILLUM: Record<string, number> = { morning: 60, noon: 335, evening: 290, night: 330 };
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

type Props = {
  sc: Scenario; layer: LayerId; offset: number; screen: Screen; tod: string; themeKey: string;
  place: PlaceSel; narrow: boolean; panelOpen: boolean; onSelect: (p: PlaceSel) => void; onTouch?: () => void;
};

let land: Float32Array | null = null;
function landGrid(): Float32Array {
  if (land) return land;
  land = new Float32Array(WW * WH);
  for (let y = 0; y < WH; y++) for (let x = 0; x < WW; x++) {
    land[y * WW + x] = landAt(WX.LAT1 - (y + 0.5) * WX.RES, WX.LON0 + (x + 0.5) * WX.RES);
  }
  return land;
}
const mix = (a: RGBA, b: RGBA, f: number): RGBA => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, 1];
function ramp(stops: RGBA[], at: number[], v: number): RGBA {
  if (v <= at[0]!) return stops[0]!;
  for (let i = 1; i < at.length; i++) if (v <= at[i]!) return mix(stops[i - 1]!, stops[i]!, (v - at[i - 1]!) / (at[i]! - at[i - 1]!));
  return stops[stops.length - 1]!;
}

function paintWx(cv: HTMLCanvasElement, sc: Scenario, layer: LayerId, offset: number, tk: MapTokens): void {
  cv.width = WW; cv.height = WH;
  const g = cv.getContext("2d")!;
  const img = g.createImageData(WW, WH);
  const L = landGrid(), a = sc.ctx.nowH + offset;
  for (let y = 0; y < WH; y++) {
    const lat = WX.LAT1 - (y + 0.5) * WX.RES;
    for (let x = 0; x < WW; x++) {
      const i = y * WW + x, m = Math.min(1, Math.max(0, (L[i]! - 0.4) / 0.25));
      if (m <= 0 || layer === "wind") continue;
      const lon = WX.LON0 + (x + 0.5) * WX.RES;
      let c: RGBA, al: number;
      if (layer === "temperature") { c = ramp(tk.t, [2, 11, 19, 27, 35], tAt(sc.ctx, lat, lon, a)); al = 0.58; }
      else if (layer === "rain") {
        const v = rainField(sc.ctx, lat, lon, a);
        if (v < 0.05) continue;
        c = ramp(tk.r, [0.1, 0.9, 2.4], v); al = Math.min(0.86, 0.22 + v * 0.32);
      } else if (layer === "clouds") { const v = cloudAt(sc.ctx, lat, lon, a); c = tk.cloud; al = Math.max(0, (v - 0.12) / 0.88) * 0.8; }
      else { const v = dustAt(sc.ctx, lat, lon, a); c = tk.dust; al = v * 0.72; }
      const k = i * 4;
      img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = Math.round(al * m * 255);
    }
  }
  g.putImageData(img, 0, 0);
}

function circle(lat: number, lon: number, rKm: number): Feature {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 64; i++) {
    const t = (i / 64) * Math.PI * 2;
    pts.push([lon + (Math.cos(t) * rKm) / 94.5, lat + (Math.sin(t) * rKm) / 111]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [pts] } };
}
const EMPTY: FeatureCollection = { type: "FeatureCollection", features: [] };

export function LabMap(p: Props) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const tk = useRef<MapTokens | null>(null);
  const cv = useRef(document.createElement("canvas"));
  const cities = useRef(new Map<string, { m: maplibregl.Marker; el: HTMLElement }>());
  const props = useRef(p); props.current = p;

  const root = () => el.current?.closest(".lab-theme") as HTMLElement | null;
  const padding = () => {
    const { narrow, panelOpen } = props.current;
    return narrow ? { top: 90, bottom: panelOpen ? 400 : 330, left: 24, right: 24 }
      : { top: 80, bottom: 120, left: 40, right: panelOpen ? 480 : 40 };
  };

  // ── יצירה ──
  useEffect(() => {
    if (!el.current) return;
    registerDemProtocol();
    const r = root();
    const k = r ? mapTokens(r) : null;
    tk.current = k;
    let map: MLMap;
    try {
      map = new maplibregl.Map({
        container: el.current,
        style: {
          version: 8,
          sources: {
            dem: { type: "raster-dem", tiles: ["labdem://{z}/{x}/{y}"], tileSize: 256, maxzoom: 11, encoding: "terrarium" },
            demhs: { type: "raster-dem", tiles: ["labdem://{z}/{x}/{y}"], tileSize: 256, maxzoom: 11, encoding: "terrarium" },
            land: { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [outline.lonlat] } } },
            water: { type: "geojson", data: { type: "FeatureCollection", features: outline.water.map((w) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [w] } })) } },
            area: { type: "geojson", data: EMPTY },
          },
          layers: [
            { id: "bg", type: "background", paint: { "background-color": k ? rgba(k.outside) : "#ddd" } },
            { id: "edge", type: "line", source: "land", paint: { "line-color": k ? rgba(k.shadow, 0.22) : "#0003", "line-width": 22, "line-blur": 18, "line-translate": [0, 8] } },
            { id: "land", type: "fill", source: "land", paint: { "fill-color": k ? rgba(k.land) : "#eee" } },
            { id: "water", type: "fill", source: "water", paint: { "fill-color": k ? rgba(k.water) : "#cde" } },
            { id: "hs", type: "hillshade", source: "demhs", paint: { "hillshade-exaggeration": 0.92, "hillshade-illumination-anchor": "map" } },
            { id: "wx", type: "raster", source: "wxsrc", paint: { "raster-resampling": "linear", "raster-fade-duration": 0, "raster-opacity": 0.95 } },
            { id: "coast", type: "line", source: "land", paint: { "line-color": k ? rgba(k.coast, 0.55) : "#888", "line-width": 0.9 } },
            { id: "area-fill", type: "fill", source: "area", paint: { "fill-color": k ? rgba(k.accent, 0.14) : "#00f2" } },
            { id: "area-line", type: "line", source: "area", paint: { "line-color": k ? rgba(k.accent) : "#00f", "line-width": 1.6, "line-dasharray": [2, 2] } },
          ].filter((l) => l.id !== "wx") as maplibregl.LayerSpecification[],
          terrain: { source: "dem", exaggeration: k?.relief ?? 1.8 },
        },
        bounds: ISRAEL, fitBoundsOptions: { padding: padding() },
        pitch: k?.pitch ?? 40, bearing: -10, maxPitch: 65, minZoom: 5.5, maxZoom: 12,
        maxBounds: [[31.5, 28.3], [38.5, 34.5]],
        attributionControl: false, fadeDuration: 0,
      });
    } catch {
      setFailed(true);
      return;
    }
    mapRef.current = map;
    const setTier = () => el.current?.parentElement?.setAttribute("data-tier", String(map.getZoom() >= 8.6 ? 3 : map.getZoom() >= 7.6 ? 2 : 1));
    map.once("style.load", () => { setReady(true); setTier(); });
    map.on("zoomend", setTier);
    map.on("error", () => {});
    for (const ev of ["dragstart", "wheel", "touchstart"] as const) map.on(ev, () => props.current.onTouch?.());
    map.on("click", (e) => {
      const { lat, lng } = e.lngLat;
      if (landAt(lat, lng) < 0.4) return;
      let best: { name: string; d: number } | null = null;
      for (const pl of PLACES) { const d = Math.hypot((pl.lat - lat) * 111, (pl.lon - lng) * 94.5); if (!best || d < best.d) best = { name: pl.name, d }; }
      const name = best && best.d < 4 ? best.name : best && best.d < 14 ? `ליד ${best.name}` : "נקודה במפה";
      props.current.onSelect({ name, lat, lon: lng });
    });
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el.current);
    return () => { ro.disconnect(); map.remove(); mapRef.current = null; cities.current.clear(); };
  }, []);

  // ── החלת צבעי הטוקנים (גם במהלך מעבר האווירה) ──
  const apply = (map: MLMap, k: MapTokens, tod: string) => {
    map.setPaintProperty("bg", "background-color", rgba(k.outside));
    map.setPaintProperty("land", "fill-color", rgba(k.land));
    map.setPaintProperty("water", "fill-color", rgba(k.water));
    map.setPaintProperty("coast", "line-color", rgba(k.coast, 0.55));
    map.setPaintProperty("edge", "line-color", rgba(k.shadow, tod === "night" ? 0.5 : 0.22));
    map.setPaintProperty("hs", "hillshade-shadow-color", rgba(k.shadow, k.reliefShade));
    map.setPaintProperty("hs", "hillshade-highlight-color", rgba(k.light, tod === "night" ? k.reliefShade * 0.4 : k.reliefShade * 0.85));
    map.setPaintProperty("hs", "hillshade-accent-color", rgba(k.shadow, k.reliefShade * 0.5));
    map.setPaintProperty("hs", "hillshade-illumination-direction", ILLUM[tod] ?? 335);
    map.setPaintProperty("area-fill", "fill-color", rgba(k.accent, 0.14));
    map.setPaintProperty("area-line", "line-color", rgba(k.accent));
    map.setSky({
      "sky-color": rgba(k.sky), "horizon-color": rgba(k.horizon), "fog-color": rgba(k.outside),
      "sky-horizon-blend": 0.7, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.25, "atmosphere-blend": 0,
    });
  };

  const wxKey = `${p.sc.ctx.wx}|${p.sc.ctx.season}|${p.sc.ctx.nowH}`;
  const drawWx = () => {
    const map = mapRef.current, k = tk.current;
    if (!map || !k) return;
    paintWx(cv.current, props.current.sc, props.current.layer, props.current.offset, k);
    const url = cv.current.toDataURL();
    const src = map.getSource("wxsrc") as ImageSource | undefined;
    if (src) src.updateImage({ url, coordinates: WX_COORDS });
    else {
      map.addSource("wxsrc", { type: "image", url, coordinates: WX_COORDS });
      map.addLayer({ id: "wx", type: "raster", source: "wxsrc", paint: { "raster-resampling": "linear", "raster-fade-duration": 0, "raster-opacity": 0.95 } }, "hs");
    }
  };

  useEffect(() => {
    const map = mapRef.current, r = root();
    if (!ready || !map || !r) return;
    let raf = 0;
    const start = performance.now();
    const dur = reduced() ? 0 : 1600;
    const step = () => {
      const k = mapTokens(r);
      tk.current = k;
      apply(map, k, props.current.tod);
      if (performance.now() - start < dur) raf = requestAnimationFrame(step);
      else {
        drawWx();
        map.setTerrain({ source: "dem", exaggeration: k.relief });
        if (Math.abs(map.getPitch() - k.pitch) > 1 && props.current.screen !== "marks") map.easeTo({ pitch: k.pitch, duration: reduced() ? 0 : 900 });
      }
    };
    step();
    return () => cancelAnimationFrame(raf);
  }, [ready, p.themeKey]);

  // ── שכבת מזג האוויר ──
  useEffect(() => { if (ready) drawWx(); }, [ready, p.layer, p.offset, wxKey]);

  // ── תוויות ערים ──
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const a = p.sc.ctx.nowH + p.offset;
    for (const pl of PLACES) {
      let L = cities.current.get(pl.id);
      if (!L) {
        const d = document.createElement("div");
        d.className = `l-city t${pl.tier}`;
        L = { el: d, m: new maplibregl.Marker({ element: d }).setLngLat([pl.lon, pl.lat]).addTo(map) };
        cities.current.set(pl.id, L);
      }
      const v = p.layer === "clouds" ? `${Math.round(cloudAt(p.sc.ctx, pl.lat, pl.lon, a) * 100)}%` : `${Math.round(tAt(p.sc.ctx, pl.lat, pl.lon, a))}°`;
      L.el.innerHTML = `<b>${pl.name}</b><span class="l-num">${v}</span>`;
      const near = (la: number, lo: number) => Math.hypot(pl.lat - la, pl.lon - lo) < 0.06;
      const hide = p.screen === "marks" ? p.sc.marks.compare.some((c) => near(c.p.lat, c.p.lon)) : p.screen !== "entry" && near(p.place.lat, p.place.lon);
      L.el.classList.toggle("is-dim", hide);
    }
  }, [ready, p.sc, p.layer, p.offset, p.screen, p.place]);

  // ── סימונים: מקום נבחר / השוואה / אזור ──
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const ms: maplibregl.Marker[] = [];
    const area = map.getSource("area") as GeoJSONSource | undefined;
    area?.setData(EMPTY);
    if (p.screen === "marks") {
      const ar = p.sc.marks.area;
      area?.setData({ type: "FeatureCollection", features: [circle(ar.lat, ar.lon, 16)] });
      const lab = document.createElement("div");
      lab.innerHTML = "<div class=\"l-area-label\"></div>";
      const labIn = lab.firstElementChild as HTMLElement;
      labIn.innerHTML = `${T.ui.highlight} · ${ar.name} <span class="l-num">${ar.t}°</span>`;
      ms.push(new maplibregl.Marker({ element: lab, anchor: "bottom", offset: [0, -26] }).setLngLat([ar.lon, ar.lat]).addTo(map));
      p.sc.marks.compare.forEach((c, i) => {
        const d = document.createElement("div");
        d.style.position = "relative";
        d.innerHTML = `<div class="l-cmp l-num">${i + 1}</div><div class="l-cmp-label">${c.p.name}</div>`;
        ms.push(new maplibregl.Marker({ element: d }).setLngLat([c.p.lon, c.p.lat]).addTo(map));
      });
      const b = new maplibregl.LngLatBounds();
      for (const c of p.sc.marks.compare) b.extend([c.p.lon, c.p.lat]);
      b.extend([ar.lon + 0.2, ar.lat - 0.2]); b.extend([ar.lon - 0.2, ar.lat + 0.2]);
      map.fitBounds(b, { padding: { ...padding(), bottom: padding().bottom + 70, top: padding().top + 40 }, pitch: 30, duration: reduced() ? 0 : 1400, maxZoom: 9 });
    } else if (p.screen !== "entry") {
      const d = document.createElement("div");
      d.className = "l-pin";
      d.innerHTML = `<div class="halo"></div><div class="stem"></div><div class="dot"></div><div class="tag"><span>${p.place.name}</span><span class="l-num">${Math.round(p.sc.now.t + 0)}°</span></div>`;
      ms.push(new maplibregl.Marker({ element: d, anchor: "center" }).setLngLat([p.place.lon, p.place.lat]).addTo(map));
    }
    return () => ms.forEach((m) => m.remove());
  }, [ready, p.screen, p.place, p.sc]);

  // ── תנועת מצלמה לפי המסך ──
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const d = reduced() ? 0 : 1600;
    if (p.screen === "entry") map.fitBounds(ISRAEL, { padding: padding(), pitch: tk.current?.pitch ?? 40, bearing: -10, duration: d });
    else if (p.screen !== "marks") map.flyTo({ center: [p.place.lon, p.place.lat], zoom: p.narrow ? 8.6 : 8.9, pitch: (tk.current?.pitch ?? 40) + 8, bearing: -14, padding: padding(), duration: d, essential: false });
  }, [ready, p.screen === "entry", p.screen === "marks", p.place, p.narrow, p.panelOpen]);

  // ── טעינה הדרגתית (spec 8.8): בסיס ← תבליט ← שכבה ──
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || p.screen !== "loading") return;
    const k = tk.current;
    map.setPaintProperty("hs", "hillshade-exaggeration", 0);
    if (map.getLayer("wx")) map.setPaintProperty("wx", "raster-opacity", 0);
    map.setTerrain({ source: "dem", exaggeration: 0.01 });
    const ts = [
      window.setTimeout(() => { map.setPaintProperty("hs", "hillshade-exaggeration", 0.92); map.setTerrain({ source: "dem", exaggeration: k?.relief ?? 1.8 }); }, 1100),
      window.setTimeout(() => { if (map.getLayer("wx")) map.setPaintProperty("wx", "raster-opacity", 0.95); }, 2200),
    ];
    return () => { ts.forEach(clearTimeout); map.setPaintProperty("hs", "hillshade-exaggeration", 0.92); if (map.getLayer("wx")) map.setPaintProperty("wx", "raster-opacity", 0.95); map.setTerrain({ source: "dem", exaggeration: k?.relief ?? 1.8 }); };
  }, [ready, p.screen]);

  // כפתורי מפה – נחשפים לקומפוננטה העוטפת
  useEffect(() => {
    (window as unknown as { __labMap?: () => MLMap | null }).__labMap = () => mapRef.current;
  }, []);

  if (failed) return <div className="absolute inset-0 grid place-items-center p-8 text-center l-soft">{T.ui.mapFail}</div>;
  return (
    <div className="absolute inset-0" style={{ opacity: ready ? 1 : 0, transition: "opacity 700ms var(--ease-out)" }}>
      <div ref={el} style={{ width: "100%", height: "100%" }} role="application" aria-label="מפת מזג האוויר של ישראל" />
    </div>
  );
}

export function mapControl(cmd: "in" | "out" | "reset"): void {
  const map = (window as unknown as { __labMap?: () => MLMap | null }).__labMap?.();
  if (!map) return;
  if (cmd === "in") map.zoomIn();
  else if (cmd === "out") map.zoomOut();
  else map.fitBounds(ISRAEL, { padding: 60, bearing: -10, duration: reduced() ? 0 : 1200 });
}
