import type { Map as MLMap } from "maplibre-gl";


export const mapRef: { map: MLMap | null } = { map: null };

/** ריפוד לתצוגה – כדי שהיעד לא ייפול מתחת לחלון המקום / לגיליון */
export function viewPadding() {
  const w = innerWidth, h = innerHeight;
  if (w < 768) return { top: 90, bottom: Math.round(h * 0.38), left: 30, right: 30 };
  return { top: 90, bottom: 110, right: w >= 1024 ? 470 : 420, left: 60 };
}
