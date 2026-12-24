import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { modeFromEnv } from "./server/api/mode.js";
import { apiPlugin } from "./server/api/vite-plugin.js";

export default defineConfig(({ mode }) => {
  // Same precedence as the API (vite-plugin.ts): the shell wins over .env / .env.local.
  const lineupMode = modeFromEnv({ ...loadEnv(mode, process.cwd(), ""), ...process.env });
  return {
    plugins: [
      react(),
      tailwindcss(),
      apiPlugin(),
      // Installable PWA (SPEC "Installable PWA"): precache the shell only. The client scopes offline data to the account.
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
          background_color: "#ffffff",
          theme_color: "#ffffff",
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
        // The share image and Home Screen icons are large, and nothing offline needs them.
        includeManifestIcons: false,
        workbox: {
          globPatterns: ["**/*.{js,css,html,svg,woff2}"],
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
        },
      }),
    ],
    // The browser picks real Supabase auth or the offline replay fake (E2E) from the same switch.
    define: {
      "import.meta.env.VITE_LINEUP_MODE": JSON.stringify(lineupMode),
    },
  };
});
