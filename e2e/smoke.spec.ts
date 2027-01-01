import { expect, test } from "@playwright/test";

// Acceptance test step 1 (docs/SPEC.md), plus the replay-mode API the rest of the test relies on.
test("landing leads to sign-up, and the API runs in replay mode", async ({ page, request }) => {
  const health = await request.get("/api/health");
  expect(health.ok()).toBe(true);
  expect(await health.json()).toEqual({ ok: true, mode: "replay" });

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "The tech events worth showing up for.",
  );
  await page.getByRole("link", { name: "Get started" }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
});

test("landing links to a way to contact us", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Contact" }).click();
  await expect(page).toHaveURL(/\/privacy#contact$/);
  await expect(page.locator("#contact").getByRole("link")).toHaveAttribute("href", /^mailto:/);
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

test("landing samples re-score by interest, and each says why", async ({ page }) => {
  await page.goto("/");
  const samples = page.getByTestId("sample-lineup");
  const first = samples.getByRole("listitem").first();
  await expect(first).toContainText("Autonomous robotics cup");
  await expect(first.getByRole("img", { name: "Score 9 out of 10" })).toBeVisible();
  await page.getByRole("button", { name: "Design", exact: true }).click();
  await page.getByRole("button", { name: "Robotics", exact: true }).click();
  await page.getByRole("button", { name: "AI", exact: true }).click();
  await expect(first).toContainText("Interface design conference");
  await expect(first.getByRole("img", { name: "Score 8 out of 10" })).toBeVisible();
  await expect(first).toContainText("Design is your focus");
  // The last interest can't be switched off: there would be nothing to score for.
  await page.getByRole("button", { name: "Design", exact: true }).click();
  await expect(first).toContainText("Interface design conference");

  await samples.getByRole("button", { name: /Founder fellowship/ }).click();
  await expect(samples).toContainText("They take designers");
  // Once the scan is over every lit dot is back, whatever was pressed meanwhile.
  await expect
    .poll(() =>
      samples
        .locator("[data-score-dot]")
        .evaluateAll((dots) => dots.filter((dot) => getComputedStyle(dot).opacity !== "1").length),
    )
    .toBe(0);
});

test("the landing's moving particles can be paused, and the choice is kept", async ({ page }) => {
  await page.goto("/");
  const canvas = page.locator("canvas").first();
  const picture = () =>
    canvas.evaluate((element) => (element instanceof HTMLCanvasElement ? element.toDataURL() : ""));
  /**
   * Whether the field changes over a quarter of a second. Polled: a paused field still redraws once
   * when the words over it settle, but one that is moving always changes.
   */
  const moves = async () => {
    const before = await picture();
    await page.waitForTimeout(250);
    return (await picture()) !== before;
  };
  await expect.poll(moves).toBe(true);

  await page.getByRole("button", { name: "Pause animation" }).first().click();
  await expect(page.getByRole("button", { name: "Play animation" }).first()).toBeVisible();
  await expect.poll(moves).toBe(false);
  // Paused mid-scan or not, no score is left with its dots hidden.
  await expect(page.locator('[data-score-dot][style*="opacity: 0"]')).toHaveCount(0);

  await page.reload();
  const play = page.getByRole("button", { name: "Play animation" }).first();
  await expect(play).toBeVisible();
  await expect.poll(moves).toBe(false);
  await play.click();
  await expect.poll(moves).toBe(true);

  // Asking the system for less motion stops it too, without a reload, and back.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(moves).toBe(false);
  await expect(page.getByRole("button", { name: "Pause animation" })).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(moves).toBe(true);
});
