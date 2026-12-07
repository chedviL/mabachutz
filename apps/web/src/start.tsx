import "@fontsource-variable/rubik";
import "@fontsource-variable/heebo";
import "./styles/app.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { applyAtmosphere } from "./lib/atmosphere";
import { loadStatic } from "./lib/data";
import { readHash, startHashSync } from "./state/hash-sync";
import { lab } from "./lib/lab-flags";

// האווירה של השעה כבר בציור הראשון – בלי מעבר מיום ללילה בכל כניסה
applyAtmosphere(Date.now(), undefined);
readHash();
startHashSync();
void loadStatic();

const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } });
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={qc}><App /></QueryClientProvider>
  </StrictMode>,
);

if (import.meta.env.DEV && lab.world) void import("./advisor-lab/mount").then((m) => m.mountLab());
