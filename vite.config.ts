import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { apiPlugin } from "./server/api/vite-plugin.js";

/** Shared with session.tsx, which deletes it on sign-out. */
const API_CACHE = "lineup-api";

export default defineConfig(({ mode }) => {
  // Same precedence as the API (vite-plugin.ts): the shell wins over .env / .env.local.
  const lineupMode = process.env.LINEUP_MODE ?? loadEnv(mode, process.cwd(), "").LINEUP_MODE;
  return {
    plugins: [
      react(),
      tailwindcss(),
      apiPlugin(),
      // Installable PWA (SPEC "Installable PWA"): app shell precached, /api network-first.
      VitePWA({
        // Updates are applied by src/lib/updates.ts at a safe moment, not mid-use.
        registerType: "prompt",
        injectRegister: false,
        includeAssets: ["favicon.svg", "icons/apple-touch-icon.png"],
        manifest: {
          name: "Lineup",
          short_name: "Lineup",
          description:
            "Your personal lineup of tech opportunities: hackathons, fellowships, conferences and meetups, scored 0 to 10 for you.",
          start_url: "/app",
          scope: "/",
          display: "standalone",
          orientation: "portrait",
          background_color: "#0e0f12",
          theme_color: "#0e0f12",
          icons: [
            { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
            { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
            {
              src: "/icons/maskable-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
          // prerender.ts supplies the final revisions after generating both HTML documents.
          additionalManifestEntries: [{ url: "app-shell.html", revision: "0".repeat(32) }],
          navigateFallback: "/app-shell.html",
          // Workbox matches pathname + search. Never substitute marketing HTML for accounts,
          // or the private shell for public guides, campaign links, asset paths or APIs.
          navigateFallbackAllowlist: [
            /^\/(?:app|onboarding|sources|signin|signup|forgot-password|reset-password)\/?(?:\?.*)?$/,
          ],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          runtimeCaching: [
            {
              // The feed and profile reads work offline from the last good answer. The cache is
              // dropped on sign-out (session.tsx), so the next person on the device never sees it.
              urlPattern: ({ url, sameOrigin }) =>
                sameOrigin && (url.pathname === "/api/feed" || url.pathname === "/api/me"),
              handler: "NetworkFirst",
              method: "GET",
              options: {
                cacheName: API_CACHE,
                networkTimeoutSeconds: 10,
                expiration: { maxEntries: 30, maxAgeSeconds: 24 * 60 * 60 },
                cacheableResponse: { statuses: [200] },
              },
            },
          ],
        },
      }),
    ],
    // The browser picks real Supabase auth or the offline replay fake (E2E) from the same switch.
    define: {
      "import.meta.env.VITE_LINEUP_MODE": JSON.stringify(
        lineupMode === "replay" ? "replay" : "live",
      ),
    },
  };
});
