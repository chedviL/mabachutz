import type { Map as MLMap } from "maplibre-gl";
import { reducedMotion } from "../../lib/hooks";

export const mapRef: { map: MLMap | null } = { map: null };
export const ISRAEL: [[number, number], [number, number]] = [[34.25, 29.45], [35.9, 33.33]];

/** ריפוד לתצוגה – כדי שהיעד לא ייפול מתחת לחלון המקום / לגיליון */
export function viewPadding(panelOpen = true) {
  const w = innerWidth, h = innerHeight;
  if (w < 768) return { top: 110, bottom: Math.round(h * (panelOpen ? 0.6 : 0.55)), left: 24, right: 24 };
  return { top: 90, bottom: 120, right: panelOpen ? (w >= 1024 ? 480 : 430) : 40, left: 60 };
}

export function mapControl(cmd: "in" | "out" | "reset"): void {
  const map = mapRef.map;
  if (!map) return;
  if (cmd === "in") map.zoomIn();
  else if (cmd === "out") map.zoomOut();
  else map.fitBounds(ISRAEL, { padding: viewPadding(false), bearing: 0, duration: reducedMotion() ? 0 : 1200 });
}
