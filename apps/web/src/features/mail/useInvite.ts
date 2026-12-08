/**
 * מתי להציע מיילים (12א.3) – מחבר את ההחלטה הטהורה (@mabachutz/mail/invite) לאותות האתר.
 * זמן פעיל נספר רק כשהלשונית גלויה ויש פעילות; לא באמצע הקלדה, המתנה לתשובה, גרירת מפה או שיחה רצה.
 */
import { EMPTY_MEMORY, INVITE, type InviteMemory, decideInvite, onInviteAction, onVisit, tickActive } from "@mabachutz/mail/invite";
import { create } from "zustand";
import { useEffect } from "react";
import { useApp } from "../../state/store";

const LS = "mb.mailInvite";
const SS = "mb.mailInviteShown";

export function loadMemory(): InviteMemory {
  try { return { ...EMPTY_MEMORY, ...JSON.parse(localStorage.getItem(LS) ?? "{}") }; } catch { return { ...EMPTY_MEMORY }; }
}
function saveMemory(m: InviteMemory) { try { localStorage.setItem(LS, JSON.stringify(m)); } catch {} }

export type MailUi = { open: "invite" | "form" | null; fromInvite: boolean; set: (p: Partial<Omit<MailUi, "set">>) => void };
export const useMailUi = create<MailUi>((set) => ({ open: null, fromInvite: false, set: (p) => set(p) }));

// פיתוח בלבד: גישה מהקונסול/מבדיקות (window.__mailUi.getState().set({ open: "invite" }))
if (import.meta.env.DEV) (globalThis as { __mailUi?: unknown }).__mailUi = useMailUi;

export const openMailForm =() => useMailUi.getState().set({ open: "form", fromInvite: false });

/** תגובת משתמש לחלון – נשמרת במכשיר בלבד */
export function inviteAction(a: "close" | "later" | "no-thanks" | "subscribed") {
  saveMemory(onInviteAction(loadMemory(), a, Date.now()));
  try { sessionStorage.setItem(SS, "1"); } catch {}
}

const typing = () => {
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
};

export function useInviteTimer(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    saveMemory(onVisit(loadMemory(), Date.now()));
    let active = 0;
    let last = Date.now();
    let lastInput = Date.now();
    let forecastViewed = false;
    let msgsAt = 0;
    let lastAction = 0;
    // תזוזת עכבר = נוכחות (הזמן נספר); לחיצה/הקלדה/גלילה = פעולה (מחכים לשקט אחריה)
    const input = (e: Event) => { lastInput = Date.now(); if (e.type !== "pointermove") lastAction = lastInput; };
    const evs = ["pointerdown", "keydown", "wheel", "touchstart", "pointermove"] as const;
    evs.forEach((e) => addEventListener(e, input, { passive: true }));
    const unsub = useApp.subscribe((s, p) => {
      if (s.time && s.time !== p.time) forecastViewed = true;
      if (s.msgs !== p.msgs) msgsAt = Date.now();
    });
    const id = window.setInterval(() => {
      const now = Date.now();
      active = tickActive(active, now - last, document.visibilityState === "visible", lastInput, now);
      last = now;
      const ui = useMailUi.getState();
      if (ui.open) return;
      const s = useApp.getState();
      let shown = false;
      try { shown = sessionStorage.getItem(SS) === "1"; } catch {}
      const d = decideInvite(loadMemory(), {
        activeMs: active,
        answered: s.msgs.some((m) => m.role === "advisor" && !m.error),
        placeSelected: !!s.place,
        forecastViewed,
        // באמצע: ממתין לתשובה, מקליד, חיפוש פתוח, נגע במפה הרגע, או שיחה שזה עתה התעדכנה
        busy: s.busy || !!s.draft.trim() || s.searchOpen || typing() || now - s.mapTouchedAt < INVITE.quietMs * 2 || now - msgsAt < 30_000,
        lastActionAt: lastAction,
        shownThisVisit: shown,
        suppressed: s.simple,
      }, now);
      if (import.meta.env.DEV) (globalThis as { __mailInvite?: unknown }).__mailInvite = { activeMs: active, reason: d.reason };
      if (d.show) {
        saveMemory(onInviteAction(loadMemory(), "shown", now));
        try { sessionStorage.setItem(SS, "1"); } catch {}
        ui.set({ open: "invite" });
      }
    }, 1000);
    return () => { clearInterval(id); unsub(); evs.forEach((e) => removeEventListener(e, input)); };
  }, [enabled]);
}
