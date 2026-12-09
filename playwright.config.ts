import { defineConfig, devices } from "@playwright/test";

const PORT = 5199;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://localhost:${String(PORT)}`, trace: "retain-on-failure" },
  // Phone first (SPEC demo resolution 390×844); Chromium only.
  projects: [
    {
      name: "mobile-chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } },
    },
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
      grep: /signs up, onboards and shows the feed scored/,
    },
  ],
  webServer: {
    // Replay mode: every external service is faked, so E2E is offline and deterministic.
    command: `vite --port ${String(PORT)} --strictPort`,
    env: { LINEUP_MODE: "replay" },
    url: `http://localhost:${String(PORT)}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
