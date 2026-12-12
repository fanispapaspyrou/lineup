// First: Chrome's one-shot install event can fire before React mounts.
import "./lib/install.ts";
// Then: pick up new deploys (the service worker would otherwise serve the old app).
import "./lib/updates.ts";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "./index.css";
import { App } from "./App.tsx";
import { SessionProvider } from "./lib/session.tsx";

const root = document.getElementById("root");
if (root === null) throw new Error("index.html is missing #root");

createRoot(root).render(
  <StrictMode>
    <SessionProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </SessionProvider>
  </StrictMode>,
);
