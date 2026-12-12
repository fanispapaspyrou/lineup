import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { apiPlugin } from "./server/api/vite-plugin.js";
import { ALL_SEO_PAGES } from "./src/seo/pages.js";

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
        registerType: "autoUpdate",
        injectRegister: "script-defer",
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
          navigateFallback: "/index.html",
          // API and prerendered public routes are never answered by the navigation fallback.
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/$/,
            /^\/privacy\/?$/,
            /^\/guides\/?$/,
            ...ALL_SEO_PAGES.map(
              ({ path }) => new RegExp(`^${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/?$`),
            ),
          ],
          cleanupOutdatedCaches: true,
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
