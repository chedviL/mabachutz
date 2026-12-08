/** דף הקישורים מהמיילים: אישור הרשמה, ניהול העדפות, ביטול, בקשת קישור, וניהול לבעלת האתר. */
import "@fontsource-variable/rubik";
import "@fontsource-variable/heebo";
import "../styles/app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { applyAtmosphere } from "../lib/atmosphere";
import { MailPage } from "./MailPage";

applyAtmosphere(Date.now(), undefined);
createRoot(document.getElementById("root")!).render(<StrictMode><MailPage /></StrictMode>);
