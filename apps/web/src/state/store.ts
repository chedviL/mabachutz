/** spec 5.2 – ההקשר המשותף: מקור אמת אחד שהמפה והיועץ קוראים וכותבים */
import type { AdvisorResponse } from "@mabachutz/core/contracts";
import { create } from "zustand";

export type Layer = "rain" | "temperature" | "clouds";
export type CtxPlace = { cell: string; name: string; lat: number; lon: number; id?: string | undefined };
export type TimeSel = { from: string; to?: string | undefined };
export type Msg = {
  id: string;
  role: "user" | "advisor";
  text: string;
  res?: AdvisorResponse;
  /** המשתמש נגע במפה בזמן ההמתנה – הפעולות לא בוצעו ומוצג "הצג במפה" (5.3) */
  heldActions?: boolean;
  error?: boolean;
  /** השאלה המקורית – לשאלת הבהרה */
  q?: string;
};

type S = {
  place: CtxPlace | null;
  compare: CtxPlace[];
  /** הזמן המוצג; null = עכשיו */
  time: TimeSel | null;
  /** טווח מסומן על הציר (מהיועץ) */
  range: TimeSel | null;
  /** הזמן שהיועץ הבין בשאלה האחרונה – לשאלות המשך */
  askTime: TimeSel | null;
  layer: Layer;
  msgs: Msg[];
  busy: boolean;
  mapTouchedAt: number;
  home: CtxPlace | null;
  /** גובה הגיליון בטלפון: 0 תקציר · 1 חצי · 2 מלא */
  sheet: 0 | 1 | 2;
  playing: { to: number } | null;
  draft: string;
  searchOpen: boolean;
  notice: string | null;
  /** שאלה שממתינה לבחירת מקום (אחרי שאלת הבהרה) */
  pendingQ: string | null;
  /** תצוגה פשוטה: בלי תלת־ממד ובלי תנועה מיותרת (מכשירים חלשים / העדפה) */
  simple: boolean;
  set: (p: Partial<Omit<S, "set">>) => void;
};

const LS_HOME = "mb.home";
const LS_CHAT = "mb.chat";
const CHAT_TTL = 24 * 3600_000; // 9.10 – שיחה נשכחת אחרי 24 שעות

function loadChat(): Msg[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_CHAT) ?? "null");
    if (raw && Date.now() - raw.at < CHAT_TTL) return raw.msgs;
  } catch {}
  return [];
}
function loadHome(): CtxPlace | null {
  try { return JSON.parse(localStorage.getItem(LS_HOME) ?? "null"); } catch { return null; }
}

export const useApp = create<S>((set) => ({
  place: null,
  compare: [],
  time: null,
  range: null,
  askTime: null,
  layer: "temperature",
  msgs: loadChat(),
  busy: false,
  mapTouchedAt: 0,
  home: loadHome(),
  sheet: 0,
  playing: null,
  draft: "",
  searchOpen: false,
  notice: null,
  pendingQ: null,
  simple: localStorage.getItem("mb.simple") === "1",
  set: (p) => set(p),
}));

useApp.subscribe((s, prev) => {
  if (s.msgs !== prev.msgs) localStorage.setItem(LS_CHAT, JSON.stringify({ at: Date.now(), msgs: s.msgs.slice(-30) }));
  if (s.home !== prev.home) localStorage.setItem(LS_HOME, JSON.stringify(s.home));
  if (s.simple !== prev.simple) localStorage.setItem("mb.simple", s.simple ? "1" : "0");
});

/** הזמן המוצג במילישניות (עכשיו אם לא נבחר) */
export const displayMs = (s: Pick<S, "time">, now = Date.now()) => (s.time ? Date.parse(s.time.from) : now);

export const uid = () => Math.random().toString(36).slice(2, 10);

export function deviceId(): string {
  let id = localStorage.getItem("mb.device");
  if (!id) { id = uid() + uid(); localStorage.setItem("mb.device", id); }
  return id;
}
