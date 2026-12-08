/** מעבדת המיילים – פיתוח מקומי בלבד (לא נכללת בבנייה לייצור; ראו vite.config.ts) */
import "@fontsource-variable/rubik";
import "@fontsource-variable/heebo";
import "../styles/app.css";
import { createRoot } from "react-dom/client";

if (!import.meta.env.DEV) throw new Error("mail-lab is dev-only");
const { MailLab } = await import("./MailLab");
createRoot(document.getElementById("root")!).render(<MailLab />);
