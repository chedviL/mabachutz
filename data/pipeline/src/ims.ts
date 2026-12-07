/**
 * מתאם השירות המטאורולוגי (IMS) – מדידות מתחנות (spec 9.9, 16.6).
 * בסיס: https://api.ims.gov.il/v1/envista · כותרת: "Authorization: ApiToken <token>".
 * נקודת הבסיס אומתה (מחזירה 401 בלי טוקן); מבנה התשובה לפי התיעוד הידוע – יאומת מול הטוקן בפועל.
 */
import type { Observation } from "@mabachutz/core";
import { KeyError } from "@mabachutz/core/node-env/pool";

export type Obs = Observation;

const BASE = "https://api.ims.gov.il/v1/envista";

type Station = { stationId: number; name: string; active: boolean; location?: { latitude: number; longitude: number } };
type Channel = { name: string; value: number; status?: number; valid?: boolean };

async function get(path: string, token: string): Promise<any> {
  const r = await fetch(BASE + path, { headers: { Authorization: `ApiToken ${token}` }, signal: AbortSignal.timeout(20_000) });
  if (r.status === 401 || r.status === 403 || r.status === 429) throw new KeyError(r.status, `IMS ${r.status} – הטוקן נדחה`);
  if (!r.ok) throw new Error(`IMS ${r.status}`);
  return r.json();
}

/** ערך ערוץ רק אם תקין (valid ו-status 1) */
export function channel(chs: Channel[], ...names: string[]): number | null {
  for (const n of names) {
    const c = chs.find((x) => x.name === n);
    if (c && c.valid !== false && (c.status ?? 1) === 1 && Number.isFinite(c.value) && c.value > -9000) return c.value;
  }
  return null;
}

export function parseLatest(s: Station, body: any): Obs | null {
  const row = body?.data?.[0];
  if (!row || !s.location) return null;
  const chs: Channel[] = row.channels ?? [];
  const ws = channel(chs, "WS");
  return {
    id: s.stationId, name: s.name, lat: s.location.latitude, lon: s.location.longitude,
    at: new Date(row.datetime).toISOString(),
    t: channel(chs, "TD"), rh: channel(chs, "RH"),
    wind: ws == null ? null : Math.round(ws * 3.6), // m/s → קמ"ש
    windDir: channel(chs, "WD"), rain: channel(chs, "Rain"),
  };
}

export async function fetchObservations(token: string, maxAgeMin = 40): Promise<Obs[]> {
  const stations: Station[] = (await get("/stations", token)).filter((s: Station) => s.active && s.location);
  const out: Obs[] = [];
  const now = Date.now();
  for (let i = 0; i < stations.length; i += 8) {
    const batch = stations.slice(i, i + 8);
    const res = await Promise.allSettled(batch.map((s) => get(`/stations/${s.stationId}/data/latest`, token).then((b) => parseLatest(s, b))));
    for (const r of res) if (r.status === "fulfilled" && r.value && r.value.t != null && now - Date.parse(r.value.at) < maxAgeMin * 60_000) out.push(r.value);
  }
  return out;
}
