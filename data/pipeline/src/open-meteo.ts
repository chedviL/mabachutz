/** מתאם Open-Meteo (spec 16.6). בקשות מרובות נקודות, ניסיון חוזר. */
import type { Hour, WeatherCode } from "@mabachutz/core";

const VARS = [
  "temperature_2m", "apparent_temperature", "relative_humidity_2m", "precipitation", "precipitation_probability",
  "wind_speed_10m", "wind_direction_10m", "cloud_cover", "uv_index", "weather_code",
] as const;
const BATCH = 50;

/** WMO weather code → קוד שלנו */
export function wmo(code: number): WeatherCode {
  if (code === 0) return "clear";
  if (code <= 2) return "partly-cloudy";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if (code === 61 || code === 80) return "light-rain";
  if (code === 63 || code === 81 || code === 66) return "rain";
  if (code === 65 || code === 82 || code === 67) return "heavy-rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "thunder";
  return "cloudy";
}

type Pt = { id: string; lat: number; lon: number };
export type Raw = Pt & { elev: number; hours: Hour[] };

async function get(url: string, tries = 3): Promise<unknown> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
      return await r.json();
    } catch (e) {
      if (i + 1 >= tries) throw e;
      await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
    }
  }
}

export async function fetchForecast(pts: Pt[]): Promise<Raw[]> {
  const out: Raw[] = [];
  for (let i = 0; i < pts.length; i += BATCH) {
    const b = pts.slice(i, i + BATCH);
    const q = new URLSearchParams({
      latitude: b.map((p) => p.lat.toFixed(2)).join(","),
      longitude: b.map((p) => p.lon.toFixed(2)).join(","),
      hourly: VARS.join(","),
      past_days: "1", forecast_days: "7", timeformat: "unixtime", wind_speed_unit: "kmh",
    });
    const res = (await get(`https://api.open-meteo.com/v1/forecast?${q}`)) as any;
    const arr: any[] = Array.isArray(res) ? res : [res];
    arr.forEach((r, k) => {
      const p = b[k]!, H = r.hourly;
      const hours: Hour[] = (H.time as number[]).map((t, j) => ({
        at: new Date(t * 1000).toISOString(),
        t: H.temperature_2m[j] ?? 0, feel: H.apparent_temperature[j] ?? 0, rh: H.relative_humidity_2m[j] ?? 0,
        rain: H.precipitation[j] ?? 0, rainProb: H.precipitation_probability[j] ?? 0,
        wind: Math.round(H.wind_speed_10m[j] ?? 0), windDir: H.wind_direction_10m[j] ?? 0,
        cloud: H.cloud_cover[j] ?? 0, uv: H.uv_index[j] ?? 0, code: wmo(H.weather_code[j] ?? 3),
      })).filter((h: Hour) => Number.isFinite(h.t));
      out.push({ ...p, elev: Math.round(r.elevation ?? 0), hours });
    });
    process.stdout.write(".");
  }
  process.stdout.write("\n");
  return out;
}
