/** נקודת כניסה. במעבדה (פיתוח בלבד, ?lab) – שעון ועולם בדיקה נטענים לפני כל השאר. */
if (import.meta.env.DEV && new URLSearchParams(location.search).has("lab")) await import("./advisor-lab/boot");
await import("./start");
