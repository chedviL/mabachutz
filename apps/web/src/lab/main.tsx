/**
 * מעבדת העיצוב – נקודת כניסה נפרדת (design-lab.html), פיתוח מקומי בלבד.
 * לא נכנסת לבנייה של הייצור (vite build בונה רק את index.html) ולא נוגעת בממשק הראשי.
 * גופנים מקומיים בלבד (fontsource) – נטפרי.
 */
import "@fontsource-variable/assistant";
import "@fontsource-variable/rubik";
import "@fontsource-variable/heebo";
import "@fontsource-variable/frank-ruhl-libre";
import "./styles/lab.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { LabApp } from "./LabApp";
import { readHash, startHashSync } from "./state";

readHash();
startHashSync();
createRoot(document.getElementById("lab")!).render(<StrictMode><LabApp /></StrictMode>);
