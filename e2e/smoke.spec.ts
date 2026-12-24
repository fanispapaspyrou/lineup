import { expect, test } from "@playwright/test";

// Acceptance test step 1 (docs/SPEC.md), plus the replay-mode API the rest of the test relies on.
test("landing leads to sign-up, and the API runs in replay mode", async ({ page, request }) => {
  const health = await request.get("/api/health");
  expect(health.ok()).toBe(true);
  expect(await health.json()).toEqual({ ok: true, mode: "replay" });

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Tech events, lined up for you.",
  );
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

test("landing samples re-score by interest, open on press, and move on after Dismiss", async ({
  page,
}) => {
  await page.goto("/");
  const samples = page.getByTestId("sample-lineup");
  const details = page.getByTestId("sample-details");
  const first = samples.getByRole("listitem").first();
  await expect(first).toContainText("Autonomous robotics cup");
  await page.getByRole("button", { name: "Design", exact: true }).click();
  await page.getByRole("button", { name: "Robotics", exact: true }).click();
  await page.getByRole("button", { name: "AI", exact: true }).click();
  await expect(first).toContainText("Interface design conference");
  await expect(first.getByTestId("score")).toHaveText("8");
  // The last interest can't be switched off: there would be nothing to score for.
  await page.getByRole("button", { name: "Design", exact: true }).click();
  await expect(first.getByTestId("score")).toHaveText("8");

  await expect(details).toHaveCount(0);
  const top = first.getByRole("button", { name: /Interface design conference/ });
  await top.click();
  await expect(top).toHaveAttribute("aria-expanded", "true");
  await expect(details).toContainText("Design is your focus");

  await details.getByRole("button", { name: "Dismiss" }).click();
  await expect(samples.getByText("Interface design conference")).toHaveCount(0);
  await expect(first).toContainText("Founder fellowship");
  await expect(details).toContainText("They take designers");
  // Focus stays in the list, on the event that took its place.
  await expect(details.getByRole("button", { name: "Dismiss" })).toBeFocused();
});
