import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { onboardAlex } from "./helpers.js";

// SPEC "End-to-end acceptance test" steps 4, 5 and 8: filters, .ics export, Save / Going / Dismiss.

const cards = (page: Page) => page.getByTestId("event-card");
const card = (page: Page, title: string) => cards(page).filter({ hasText: title });
const ROBOTICS = "Athens Autonomous Robotics Competition";
const MEETUP = "Athens AI Meetup: Agents in Production";
const DESIGN = "Product Design Systems Meetup (Online)";

async function scoredFeed(page: Page, tag: string): Promise<void> {
  await onboardAlex(page, `alex+${tag}${String(Date.now())}@example.test`);
  await expect(cards(page).getByTestId("score")).toHaveText(["9", "8", "6"]);
}

test("filters to 8+ only and clears it", async ({ page }) => {
  await scoredFeed(page, "top");
  await page.getByRole("button", { name: "8+ only" }).click();
  await expect(page).toHaveURL(/min=8/);
  await expect(cards(page).locator("h2")).toHaveText(["Global Online AI Hackathon", ROBOTICS]);
  await page.getByRole("button", { name: "8+ only" }).click();
  await expect(cards(page)).toHaveCount(3);

  // A filter with no matches offers to clear itself.
  await page.getByRole("button", { name: "Fellowship", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Nothing matches these filters" })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(cards(page)).toHaveCount(3);
});

test("downloads an .ics for an event", async ({ page }) => {
  await scoredFeed(page, "ics");
  const download = page.waitForEvent("download");
  await card(page, ROBOTICS).getByRole("button", { name: "Add to calendar" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("athens-autonomous-robotics-competition.ics");
  const path = await file.path();
  const ics = await readFile(path, "utf8");
  expect(ics).toContain(`SUMMARY:${ROBOTICS}`);
  expect(ics).toContain("DTSTART:20270220T070000Z");
});

test("saves, goes and dismisses, and each list keeps them", async ({ page }) => {
  await scoredFeed(page, "status");

  await card(page, ROBOTICS).getByRole("button", { name: "Going", exact: true }).click();
  await expect(
    card(page, ROBOTICS).getByRole("button", { name: "Going", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await card(page, "Global Online AI Hackathon").getByRole("button", { name: "Save" }).click();

  // Dismiss removes it from the feed, with an undo, and it shows under Dismissed.
  await page.getByRole("button", { name: "Show 1 lower-scored event (under 6)" }).click();
  await card(page, DESIGN).getByRole("button", { name: "Dismiss" }).click();
  await expect(card(page, DESIGN)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await page.getByRole("button", { name: "Dismissed", exact: true }).click();
  await expect(cards(page).locator("h2")).toHaveText([DESIGN]);

  // State is saved on the server: it survives a reload.
  await page.reload();
  await expect(cards(page).locator("h2")).toHaveText([DESIGN]);
  await page.getByRole("button", { name: "Going", exact: true }).first().click();
  await expect(cards(page).locator("h2")).toHaveText([ROBOTICS]);
  await page.getByRole("button", { name: "Saved", exact: true }).first().click();
  await expect(cards(page).locator("h2")).toHaveText(["Global Online AI Hackathon"]);

  // Restore brings a dismissed event back to the feed.
  await page.getByRole("button", { name: "Dismissed", exact: true }).click();
  await card(page, DESIGN).getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("heading", { name: "Nothing dismissed" })).toBeVisible();
  await page.getByRole("button", { name: "For you" }).click();
  await expect(cards(page)).toHaveCount(3);
  await expect(
    page.getByRole("button", { name: "Show 1 lower-scored event (under 6)" }),
  ).toBeVisible();
});

test("permanently removes events from Dismissed individually or with Clear all", async ({
  page,
}) => {
  await scoredFeed(page, "remove");
  await card(page, MEETUP).getByRole("button", { name: "Dismiss" }).click();
  await page.getByRole("button", { name: "Show 1 lower-scored event (under 6)" }).click();
  await card(page, DESIGN).getByRole("button", { name: "Dismiss" }).click();

  await page.getByRole("button", { name: "Dismissed", exact: true }).click();
  await expect(cards(page)).toHaveCount(2);

  // Single Remove disappears permanently (with Undo).
  await card(page, DESIGN).getByRole("button", { name: "Remove permanently" }).click();
  await expect(cards(page).locator("h2")).toHaveText([MEETUP]);
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();

  // Clear all asks to confirm, then empties Dismissed permanently.
  await page.getByRole("button", { name: "Clear all" }).click();
  await page.getByRole("button", { name: "Remove all 1" }).click();
  await expect(page.getByRole("heading", { name: "Nothing dismissed" })).toBeVisible();

  // Still gone from both Dismissed and For you after reload.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Nothing dismissed" })).toBeVisible();
  await page.getByRole("button", { name: "For you" }).click();
  await expect(cards(page).locator("h2")).toHaveText(["Global Online AI Hackathon", ROBOTICS]);
  await expect(page.getByTestId("lower-scored-section")).toHaveCount(0);
});

test("undo brings a dismissed event straight back", async ({ page }) => {
  await scoredFeed(page, "undo");
  await card(page, MEETUP).getByRole("button", { name: "Dismiss" }).click();
  await expect(cards(page)).toHaveCount(2);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(cards(page)).toHaveCount(3);
  await expect(card(page, MEETUP)).toHaveCount(1);
});

test("Try again after a failed load still scores the feed", async ({ page }) => {
  // Fail feed loads until the user retries.
  await page.route("**/api/feed*", (route) => route.abort());
  await onboardAlex(page, `alex+retry${String(Date.now())}@example.test`);
  await expect(page.getByRole("heading", { name: "Couldn't load your lineup" })).toBeVisible();
  await page.unroute("**/api/feed*");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(cards(page).getByTestId("score")).toHaveText(["9", "8", "6"]);
  await expect(cards(page).first().getByTestId("reason")).toBeVisible();
});

test("a failed scoring call shows a retry banner instead of endless skeletons", async ({
  page,
}) => {
  await page.route("**/api/score", (route) => route.abort());
  await onboardAlex(page, `alex+scorefail${String(Date.now())}@example.test`);
  await expect(page.getByTestId("scoring-banner")).toContainText("AI scoring was temporarily busy");
  await page.unroute("**/api/score");
  await page.getByRole("button", { name: "Try scoring again" }).click();
  await expect(cards(page).getByTestId("score")).toHaveText(["9", "8", "6"]);
});

test("a failed save rolls back only that card", async ({ page }) => {
  await scoredFeed(page, "rollback");
  await page.route("**/api/events/*/status", (route) => route.abort());
  const save = card(page, MEETUP).getByRole("button", { name: "Save" });
  await save.click();
  await expect(page.getByText("Couldn't save that.")).toBeVisible();
  await expect(save).toHaveAttribute("aria-pressed", "false");
  await expect(cards(page)).toHaveCount(3);
});

test("dismissing by keyboard moves focus to the neighbouring card", async ({ page }) => {
  await scoredFeed(page, "focus");
  await card(page, MEETUP).getByRole("button", { name: "Dismiss" }).focus();
  await page.keyboard.press("Enter");
  await expect(card(page, MEETUP)).toHaveCount(0);
  await expect(card(page, ROBOTICS).getByRole("link").first()).toBeFocused();
});
