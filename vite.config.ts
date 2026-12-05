import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { apiPlugin } from "./server/api/vite-plugin.js";

export default defineConfig(({ mode }) => {
  // Same precedence as the API (vite-plugin.ts): the shell wins over .env / .env.local.
  const lineupMode = process.env.LINEUP_MODE ?? loadEnv(mode, process.cwd(), "").LINEUP_MODE;
  return {
    plugins: [react(), tailwindcss(), apiPlugin()],
    // The browser picks real Supabase auth or the offline replay fake (E2E) from the same switch.
    define: {
      "import.meta.env.VITE_LINEUP_MODE": JSON.stringify(
        lineupMode === "replay" ? "replay" : "live",
      ),
    },
  };
});
