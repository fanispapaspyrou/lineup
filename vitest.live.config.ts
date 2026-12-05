import { defineConfig } from "vitest/config";

// npm run smoke:live: contract tests against the real Supabase project. Never part of npm run check.
export default defineConfig({
  test: {
    include: ["server/**/*.live.ts"],
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // One file at a time: the live database is shared state.
    fileParallelism: false,
  },
});
