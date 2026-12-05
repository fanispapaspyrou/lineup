import { expect, test } from "@playwright/test";

// Acceptance test step 1 (docs/SPEC.md), plus the replay-mode API the rest of the test relies on.
test("landing leads to sign-up, and the API runs in replay mode", async ({ page, request }) => {
  const health = await request.get("/api/health");
  expect(health.ok()).toBe(true);
  expect(await health.json()).toEqual({ ok: true, mode: "replay" });

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("events that matter");
  await page.getByRole("link", { name: "Get started" }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
});
