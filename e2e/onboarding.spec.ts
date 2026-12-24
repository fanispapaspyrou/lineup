import { expect, test, type Page } from "@playwright/test";
import { onboardAlex, openFilters } from "./helpers.js";

// SPEC "End-to-end acceptance test" steps 1–3: landing → sign up → onboarding → scored feed.
// Replay mode: seeded events a–f, recorded scoring for this exact profile, offline auth.

const cards = (page: Page) => page.getByTestId("event-card");

test("signs up, onboards and shows the feed scored for the profile", async ({ page, request }) => {
  const seen = page.waitForRequest(
    (request) =>
      request.url().endsWith("/api/recommendations") &&
      (request.postData() ?? "").includes('"seen":[') &&
      !(request.postData() ?? "").includes('"seen":[]'),
  );
  const email = `alex+${String(Date.now())}@example.test`;
  await onboardAlex(page, email);

  // Scores land after POST /api/score: (a) 9, (b) 8, (c) 6 in the main lineup; (e) 2 sits under
  // the lower-scored toggle; (d) abroad and (f) ended are absent.
  await expect(cards(page).first().getByTestId("score")).toHaveText("9");
  await expect(cards(page).locator("h2")).toHaveText([
    "Athens Autonomous Robotics Competition",
    "Global Online AI Hackathon",
    "Athens AI Meetup: Agents in Production",
  ]);
  await expect(cards(page).getByTestId("score")).toHaveText(["9", "9", "6"]);
  await expect(page.getByText("Berlin Developer Conference 2027")).toHaveCount(0);
  await expect(page.getByText("Hands-on LLM Workshop (Ended)")).toHaveCount(0);
  await expect(page.getByText("Product Design Systems Meetup (Online)")).toHaveCount(0);

  // Format filters match the profile: Alex chose local + online, so Travel is hidden.
  await openFilters(page);
  await expect(page.getByRole("button", { name: "Online", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nearby", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Travel", exact: true })).toHaveCount(0);

  expect((await (await seen).response())?.ok()).toBe(true);
  const opened = page.waitForRequest(
    (request) =>
      request.url().endsWith("/api/recommendations") &&
      !(request.postData() ?? "").includes('"opened":[]'),
  );
  // The ticket's details panel shows the 4 rubric sub-scores.
  await cards(page)
    .first()
    .getByRole("button", { name: "Athens Autonomous Robotics Competition" })
    .click();
  expect((await (await opened).response())?.ok()).toBe(true);
  const breakdown = page.getByTestId("event-details").getByTestId("score-breakdown");
  await expect(breakdown).toContainText("Topic fit");
  await expect(breakdown).toContainText("3/3");
  await expect(breakdown).toContainText("Payoff");
  await expect(breakdown).toContainText("2/3");
  await page.keyboard.press("Escape");

  // Lower-scored events (under 6) are tucked away and expand on demand.
  await page.getByRole("button", { name: "Show 1 lower-scored event (under 6)" }).click();
  await expect(cards(page).locator("h2")).toHaveText([
    "Athens Autonomous Robotics Competition",
    "Global Online AI Hackathon",
    "Athens AI Meetup: Agents in Production",
    "Product Design Systems Meetup (Online)",
  ]);
  await expect(cards(page).getByTestId("score")).toHaveText(["9", "9", "6", "2"]);

  await expect(
    cards(page).filter({ hasText: "Global Online AI Hackathon" }).getByTestId("reason"),
  ).toContainText("48-hour AI build sprint");
  // The ticket carries the deadline; the details panel holds access and results dates.
  const robotics = cards(page).filter({ hasText: "Athens Autonomous Robotics Competition" });
  await expect(robotics.getByRole("definition").first()).toContainText("31 Jan 2027");
  await expect(robotics.getByRole("term").first()).toHaveText("Apply by");
  await robotics.getByRole("button", { name: "Athens Autonomous Robotics Competition" }).click();
  const details = page.getByTestId("event-details");
  await expect(details).toContainText("Application required");
  await expect(details).toContainText("apply by 31 Jan 2027");
  await expect(details).toContainText("results 7 Feb 2027");
  await page.keyboard.press("Escape");

  // One scoring call for this user, and none from PUT /me. (Other tests share the replay server.)
  const userId = await page.evaluate(() => {
    const raw = localStorage.getItem("lineup.replay.session");
    return raw === null ? null : (JSON.parse(raw) as { user: { id: string } }).user.id;
  });
  const calls = (await (await request.get("/api/__test/llm-calls")).json()) as {
    calls: { purpose: string; userId: string | null }[];
  };
  expect(calls.calls.filter((call) => call.userId === userId)).toEqual([
    expect.objectContaining({ purpose: "score" }),
  ]);
});

test("a returning user signs in straight to their lineup", async ({ page, request }) => {
  const email = `alex+back${String(Date.now())}@example.test`;
  await onboardAlex(page, email);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/signin");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("heading", { name: "Your lineup" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Your next eight weeks" })).toHaveCount(0);

  // Active users: two sessions on the same (frozen replay) day count as one active day.
  const userId = await page.evaluate(() => {
    const raw = localStorage.getItem("lineup.replay.session");
    return raw === null ? null : (JSON.parse(raw) as { user: { id: string } }).user.id;
  });
  const { activity } = (await (await request.get("/api/__test/activity")).json()) as {
    activity: { userId: string; day: string }[];
  };
  expect(activity.filter((row) => row.userId === userId)).toEqual([{ userId, day: "2026-12-05" }]);
});

test("edits the profile from the feed and saves without changes", async ({ page }) => {
  await onboardAlex(page, `alex+edit${String(Date.now())}@example.test`);
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
  await expect(page.getByLabel("Your goal", { exact: true })).toHaveValue(
    "Win a robotics competition this year",
  );
  await expect(page.getByRole("button", { name: "robotics", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Saving the untouched form must succeed (it used to send server-only fields and fail).
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/app$/);

  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await page.getByLabel("Your age", { exact: true }).fill("18");
  await page.getByLabel("Your goal", { exact: true }).fill("Ship a robot this spring");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await expect(page.getByLabel("Your age", { exact: true })).toHaveValue("18");
  await expect(page.getByLabel("Your goal", { exact: true })).toHaveValue(
    "Ship a robot this spring",
  );
  // Curated Greek cities, the Greece-wide home, and "Other / anywhere"; only Athens is out of beta.
  await expect(page.locator("#cityId option")).toHaveText([
    "Athens",
    "Thessaloniki (beta)",
    "Patras (beta)",
    "Heraklion (beta)",
    "Ioannina (beta)",
    "Larissa (beta)",
    "Volos (beta)",
    "Elsewhere in Greece (beta)",
    "Other / anywhere",
  ]);
});

test("marks every city except Athens as beta in the city picker", async ({ page }) => {
  await onboardAlex(page, `alex+beta${String(Date.now())}@example.test`);
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  const city = page.getByLabel("Your city", { exact: true });
  await expect(city.locator("option[value=athens]")).toHaveText("Athens");
  await expect(city.locator("option[value=thessaloniki]")).toHaveText("Thessaloniki (beta)");
  await expect(page.getByText(/is in beta/)).toHaveCount(0);
  await city.selectOption("thessaloniki");
  await expect(page.getByText("Thessaloniki is in beta", { exact: false })).toBeVisible();
});

test("locks matching preferences when the daily AI re-scoring limit is reached", async ({
  page,
}) => {
  await onboardAlex(page, `alex+capped${String(Date.now())}@example.test`);
  await page.route("**/api/me", async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const json = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...json, scoringCapped: true } });
  });
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await expect(page.getByTestId("scoring-locked-banner")).toBeVisible();
  await expect(page.getByLabel("Your age", { exact: true })).toBeDisabled();
  await expect(page.getByLabel("Your city", { exact: true })).toBeDisabled();
  await expect(page.getByLabel("Your goal", { exact: true })).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "University student", exact: true }),
  ).toBeDisabled();
  await expect(page.getByRole("button", { name: "Online", exact: true })).toBeDisabled();
  // Non-scoring fields stay editable so users can still update name, link, Who's Going, or digests.
  await expect(page.getByLabel("Your name", { exact: true })).toBeEnabled();
  await expect(page.getByLabel("A link to you", { exact: true })).toBeEnabled();
});
