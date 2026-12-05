import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { apiPlugin } from "./server/api/vite-plugin.js";

export default defineConfig({
  plugins: [react(), tailwindcss(), apiPlugin()],
});
