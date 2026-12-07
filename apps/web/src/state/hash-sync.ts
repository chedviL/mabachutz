/** spec 5.3.6 – ההקשר (מקום, זמן, שכבה) נשמר ב-hash: קישור לשיתוף פותח את אותו מבט */
import { cellIdFor } from "@mabachutz/core/geo";
import { type Layer, useApp } from "./store";

export function readHash(): void {
  const h = new URLSearchParams(location.hash.slice(1));
  const p = h.get("p"), t = h.get("t"), l = h.get("l");
  const patch: Parameters<ReturnType<typeof useApp.getState>["set"]>[0] = {};
  if (p) {
    const [lat, lon, ...name] = p.split(",");
    const la = Number(lat), lo = Number(lon);
    if (Number.isFinite(la) && Number.isFinite(lo)) patch.place = { lat: la, lon: lo, name: name.join(",") || "נקודה במפה", cell: cellIdFor(la, lo) };
  }
  if (t && !Number.isNaN(Date.parse(t))) patch.time = { from: new Date(t).toISOString() };
  if (l === "rain" || l === "temperature" || l === "clouds") patch.layer = l as Layer;
  useApp.getState().set(patch);
}

export function startHashSync(): () => void {
  let timer = 0;
  return useApp.subscribe((s, prev) => {
    if (s.place === prev.place && s.time === prev.time && s.layer === prev.layer) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const h = new URLSearchParams();
      if (s.place) h.set("p", `${s.place.lat.toFixed(3)},${s.place.lon.toFixed(3)},${s.place.name}`);
      if (s.time) h.set("t", s.time.from.slice(0, 16));
      h.set("l", s.layer);
      history.replaceState(null, "", `#${h.toString()}`);
    }, 250);
  });
}
