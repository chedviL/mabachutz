import { createRoot } from "react-dom/client";
import { LabPanel } from "./LabPanel";

/** הפאנל נטען בשורש נפרד – לא נוגע במבנה האפליקציה */
export function mountLab(): void {
  const el = document.createElement("div");
  el.id = "lab-root";
  document.body.appendChild(el);
  createRoot(el).render(<LabPanel />);
}
