import { expect, test } from "@playwright/test";

// Acceptance test step 1 (docs/SPEC.md), plus the replay-mode API the rest of the test relies on.
test("landing leads to sign-up, and the API runs in replay mode", async ({ page, request }) => {
  const health = await request.get("/api/health");
  expect(health.ok()).toBe(true);
  expect(await health.json()).toEqual({ ok: true, mode: "replay" });

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Worth your weekend?");
  await page.getByRole("link", { name: "Get started" }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
});

// Google's OAuth consent screen links here, so it must be reachable from the landing page.
test("landing links to the privacy policy", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();

  // Google opens the URL as a fresh page load, which relies on the SPA fallback.
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "fpapaspyrou2008@gmail.com" }).first(),
  ).toHaveAttribute("href", "mailto:fpapaspyrou2008@gmail.com");
});

test("landing samples re-score by interest, and Dismiss tears the top ticket off", async ({
  page,
}) => {
  await page.goto("/");
  const top = page.getByTestId("event-card");
  await expect(top.locator("h2")).toHaveText("Autonomous robotics cup");
  await page.getByRole("button", { name: "Design", exact: true }).click();
  await page.getByRole("button", { name: "Robotics", exact: true }).click();
  await page.getByRole("button", { name: "AI", exact: true }).click();
  await expect(top.locator("h2")).toHaveText("Interface design conference");
  await expect(top.getByTestId("score")).toHaveText("8");
  // The last interest can't be switched off: there would be nothing to score for.
  await page.getByRole("button", { name: "Design", exact: true }).click();
  await expect(top.getByTestId("score")).toHaveText("8");

  await top.getByRole("button", { name: "Dismiss" }).click();
  await expect(top.locator("h2")).not.toHaveText("Interface design conference");
  await expect(page.getByText("Interface design conference")).toHaveCount(0);
  // Focus moves to the ticket that took its place.
  await expect(top.getByRole("button", { name: "Dismiss" })).toBeFocused();
});
