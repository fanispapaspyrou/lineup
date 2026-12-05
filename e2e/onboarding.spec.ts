import { expect, test, type Page } from "@playwright/test";

// SPEC "End-to-end acceptance test" steps 1–3: landing → sign up → onboarding → scored feed.
// Replay mode: seeded events a–f, recorded scoring for this exact profile, offline auth.

async function onboardAlex(page: Page, email: string): Promise<void> {
  await page.goto("/");
  await page.getByRole("link", { name: "Get started" }).click();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByLabel("Your name", { exact: true })).toHaveValue("Alex");
  await page.getByLabel("Your city", { exact: true }).selectOption("athens");
  const pressed = async (name: string, on: boolean) => {
    const chip = page.getByRole("button", { name, exact: true });
    if ((await chip.getAttribute("aria-pressed")) !== String(on)) await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", String(on));
  };
  await pressed("In person nearby", true);
  await pressed("Online", true);
  await pressed("Willing to travel", false);
  await pressed("ai", true);
  await pressed("robotics", true);
  await page.getByLabel("Your goal", { exact: true }).fill("Win a robotics competition this year");
  await page.getByLabel("A link to you", { exact: true }).fill("https://github.com/alex");
  await page.getByRole("switch", { name: /Who's Going/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/app$/);
}

const cards = (page: Page) => page.getByTestId("event-card");

test("signs up, onboards and shows the feed scored for the profile", async ({ page, request }) => {
  const email = `alex+${String(Date.now())}@example.test`;
  await onboardAlex(page, email);

  // Scores land after POST /api/score: (a) 9, (b) 8, (c) 6, (e) 3; (d) abroad and (f) ended are absent.
  await expect(cards(page).first().getByTestId("score")).toHaveText("9");
  await expect(cards(page).locator("h2")).toHaveText([
    "Global Online AI Hackathon",
    "Athens Autonomous Robotics Competition",
    "Athens AI Meetup: Agents in Production",
    "Product Design Systems Meetup (Online)",
  ]);
  await expect(cards(page).getByTestId("score")).toHaveText(["9", "8", "6", "3"]);
  await expect(page.getByText("Berlin Developer Conference 2027")).toHaveCount(0);
  await expect(page.getByText("Hands-on LLM Workshop (Ended)")).toHaveCount(0);

  await expect(cards(page).first().getByTestId("reason")).toContainText("48-hour AI build sprint");
  const robotics = cards(page).nth(1);
  await expect(robotics).toContainText("Application required");
  await expect(robotics).toContainText("apply by 31 Jan 2027");
  await expect(robotics).toContainText("results 7 Feb 2027");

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

test("a returning user signs in straight to their lineup", async ({ page }) => {
  const email = `alex+back${String(Date.now())}@example.test`;
  await onboardAlex(page, email);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/signin");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("heading", { name: "Your lineup" })).toBeVisible();
});

test("edits the profile from the feed and saves without changes", async ({ page }) => {
  await onboardAlex(page, `alex+edit${String(Date.now())}@example.test`);
  await page.getByRole("link", { name: "Profile" }).click();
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

  await page.getByRole("link", { name: "Profile" }).click();
  await page.getByLabel("Your goal", { exact: true }).fill("Ship a robot this spring");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.getByRole("link", { name: "Profile" }).click();
  await expect(page.getByLabel("Your goal", { exact: true })).toHaveValue(
    "Ship a robot this spring",
  );
});
