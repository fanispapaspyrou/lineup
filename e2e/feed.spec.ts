import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import type { FeedResponse } from "../src/shared/api.js";
import { onboardAlex, openFilters } from "./helpers.js";

// SPEC "End-to-end acceptance test" steps 4, 5 and 8: filters, .ics export, Save / Going / Dismiss.

const cards = (page: Page) => page.getByTestId("event-card");
const card = (page: Page, title: string) => cards(page).filter({ hasText: title });
/** Opens a ticket's details panel by its title, as a tap on the ticket does. */
async function openDetails(page: Page, title: string) {
  await card(page, title).getByRole("button", { name: title }).click();
  const panel = page.getByTestId("event-details");
  await expect(panel).toBeVisible();
  return panel;
}
const ROBOTICS = "Athens Autonomous Robotics Competition";
const MEETUP = "Athens AI Meetup: Agents in Production";
const DESIGN = "Product Design Systems Meetup (Online)";

async function scoredFeed(page: Page, tag: string): Promise<void> {
  await onboardAlex(page, `alex+${tag}${String(Date.now())}@example.test`);
  await expect(cards(page).getByTestId("score")).toHaveText(["9", "9", "6"]);
}

test("filters to 8+ only and clears it", async ({ page }) => {
  await scoredFeed(page, "top");
  await openFilters(page);
  await page.getByRole("button", { name: "8+ only" }).click();
  await expect(page).toHaveURL(/min=8/);
  await expect(cards(page).locator("h2")).toHaveText([ROBOTICS, "Global Online AI Hackathon"]);
  await page.getByRole("button", { name: "8+ only" }).click();
  await expect(cards(page)).toHaveCount(3);

  // A filter with no matches offers to clear itself.
  await page.getByRole("button", { name: "Fellowship", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Nothing matches these filters" })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(cards(page)).toHaveCount(3);
});

test("opens Google Calendar link and downloads an .ics for an event", async ({ page }) => {
  await scoredFeed(page, "ics");
  const panel = await openDetails(page, ROBOTICS);
  await expect(page).toHaveURL(/[?&]event=\d+/);
  await panel.getByRole("button", { name: "Add to calendar" }).click();
  const menu = panel.getByTestId("calendar-menu");
  await expect(menu).toBeVisible();
  const gcalHref = await menu
    .getByRole("menuitem", { name: "Google Calendar", exact: true })
    .getAttribute("href");
  expect(gcalHref).toContain("https://calendar.google.com/calendar/render?");
  expect(gcalHref).toContain("action=TEMPLATE");
  expect(gcalHref).toContain("20270220T070000Z");

  // Opportunities with an application deadline also offer 1-tap deadline export.
  const deadlineHref = await menu
    .getByRole("menuitem", { name: "Deadline → Google Calendar" })
    .getAttribute("href");
  expect(deadlineHref).toContain("Deadline%3A+Athens+Autonomous+Robotics+Competition");
  expect(deadlineHref).toContain("20270131%2F20270201");

  const download = page.waitForEvent("download");
  await menu.getByRole("menuitem", { name: "Apple / Outlook (.ics)" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("athens-autonomous-robotics-competition.ics");
  const path = await file.path();
  const ics = await readFile(path, "utf8");
  expect(ics).toContain(`SUMMARY:${ROBOTICS}`);
  expect(ics).toContain("DTSTART:20270220T070000Z");
});

test("opens Ask AI menu with ChatGPT, Claude, and Copy prompt", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await scoredFeed(page, "ask-ai");
  const panel = await openDetails(page, ROBOTICS);
  await panel.getByRole("button", { name: "Ask AI" }).click();
  const menu = panel.getByTestId("ask-ai-menu");
  await expect(menu).toBeVisible();

  const gptHref = await menu
    .getByRole("menuitem", { name: "Open in ChatGPT" })
    .getAttribute("href");
  const claudeHref = await menu
    .getByRole("menuitem", { name: "Open in Claude" })
    .getAttribute("href");
  expect(gptHref).toContain("https://chatgpt.com/?q=");
  expect(gptHref).toContain("Athens+Autonomous+Robotics+Competition");
  expect(gptHref).toContain("Win+a+robotics+competition+this+year");
  expect(claudeHref).toContain("https://claude.ai/new?q=");

  await menu.getByRole("menuitem", { name: "Copy prompt (Gemini / any AI)" }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.getByText("Prompt copied — paste into Gemini or any AI")).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("Event: Athens Autonomous Robotics Competition");
  expect(copied).toContain("Goal: Win a robotics competition this year");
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
  await expect(cards(page).locator("h2")).toHaveText([ROBOTICS, "Global Online AI Hackathon"]);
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
  await expect(cards(page).getByTestId("score")).toHaveText(["9", "9", "6"]);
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
  await expect(cards(page).getByTestId("score")).toHaveText(["9", "9", "6"]);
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
  await expect(
    card(page, "Global Online AI Hackathon").getByRole("button", {
      name: "Global Online AI Hackathon",
    }),
  ).toBeFocused();
});

test("the details panel opens from a ticket, and Back or Escape closes it", async ({ page }) => {
  await scoredFeed(page, "details");
  const panel = await openDetails(page, ROBOTICS);
  await expect(panel.getByRole("heading", { name: ROBOTICS })).toBeVisible();
  await expect(panel.getByRole("link", { name: "Open event page" })).toHaveAttribute(
    "href",
    /^https:\/\//,
  );
  await page.goBack();
  await expect(panel).toBeHidden();
  await expect(page).not.toHaveURL(/[?&]event=/);

  await openDetails(page, ROBOTICS);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(card(page, ROBOTICS).getByRole("button", { name: ROBOTICS })).toBeFocused();

  // A shared link with ?event= opens the panel straight away.
  await openDetails(page, ROBOTICS);
  const shared = page.url();
  await page.keyboard.press("Escape");
  await page.goto(shared);
  await expect(panel.getByRole("heading", { name: ROBOTICS })).toBeVisible();
  // Closing a panel that opened from a link stays on the lineup instead of leaving it.
  await panel.getByRole("button", { name: "Close details" }).click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/\/app/);
});

test("after a profile change, says how many more are checked tonight until the nightly run", async ({
  page,
}) => {
  await scoredFeed(page, "overnight");
  // Replay seeds fewer events than the top 50 scored at once, so the feed is told some remain.
  let unscored = 12;
  await page.route("**/api/feed*", async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as Record<string, unknown>;
    await route.fulfill({
      response,
      json: { ...json, unscoredCount: unscored, tonightCount: unscored },
    });
  });
  await page.reload();
  await expect(cards(page)).toHaveCount(3);
  await expect(page.getByTestId("overnight-note")).toHaveText(
    "Your top 50 are scored; 12 more are checked tonight, so a few may appear tomorrow.",
  );
  // The status line no longer carries the old "· N more checked overnight" suffix.
  await expect(
    page.getByText("3 strong matches (6+) · 1 under 6 tucked away", { exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("overnight-note.png") });

  // The nightly run scored them: the note is gone.
  unscored = 0;
  await page.reload();
  await expect(cards(page)).toHaveCount(3);
  await expect(page.getByTestId("overnight-note")).toHaveCount(0);
});

test("acting in the details panel keeps the wall and focus in step", async ({ page }) => {
  await scoredFeed(page, "panel-status");
  const panel = page.getByTestId("event-details");

  // Dismissing from the panel closes it and focus lands on the next ticket, not the page top.
  await openDetails(page, ROBOTICS);
  await panel.getByRole("button", { name: "Dismiss, not for me" }).click();
  await expect(panel).toBeHidden();
  await expect(card(page, ROBOTICS)).toHaveCount(0);
  await expect(
    card(page, "Global Online AI Hackathon").getByRole("button", {
      name: "Global Online AI Hackathon",
    }),
  ).toBeFocused();

  // In Saved, unsaving and re-saving from the panel puts the ticket back on the wall.
  await card(page, MEETUP).getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Saved", exact: true }).first().click();
  await expect(cards(page).locator("h2")).toHaveText([MEETUP]);
  await openDetails(page, MEETUP);
  await panel.getByRole("button", { name: "Saved" }).click();
  await expect(panel.getByRole("button", { name: "Save", exact: true })).toBeVisible();
  // A passive confirmation can overlap Save on mobile. Click while it is still visible.
  const restored = panel.getByText("Restored to your lineup");
  await expect(restored).toBeVisible();
  await expect(restored).toHaveCSS("pointer-events", "none");
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(cards(page).locator("h2")).toHaveText([MEETUP]);

  // A link to an event this view can't show is dropped, so it never pops open later.
  const id = await card(page, MEETUP).getAttribute("data-event-id");
  await page.goto(`/app?view=dismissed&event=${String(id)}`);
  await expect(page).not.toHaveURL(/[?&]event=/);
  await page.getByRole("button", { name: "Saved", exact: true }).first().click();
  await expect(cards(page).locator("h2")).toHaveText([MEETUP]);
  await expect(panel).toBeHidden();
});

test("a failed profile load keeps the lineup that arrived beside it", async ({ page }) => {
  await scoredFeed(page, "me-fails");
  await page.route("**/api/me", (route) => route.fulfill({ status: 500, json: { error: "x" } }));
  await page.reload();
  await expect(cards(page)).toHaveCount(3);
  await expect(page.getByRole("heading", { name: "Couldn't load your lineup" })).toHaveCount(0);
});

test("focus stays on an event that changes between card and row", async ({ page }) => {
  await scoredFeed(page, "remount");
  await page.route("**/api/feed*", async (route) => {
    const response = await route.fetch();
    const feed = (await response.json()) as FeedResponse;
    const [first] = feed.events;
    if (first === undefined) throw new Error("the replay feed is empty");
    const events = [1, 2, 3, 4, 5].map((n) => ({
      ...first,
      id: 9000 + n,
      title: `Event ${String(n)}`,
      score: 9,
    }));
    await route.fulfill({ response, json: { ...feed, events } });
  });
  await page.reload();
  await expect(cards(page)).toHaveCount(5);
  await page.route("**/api/events/*/status", (route) => route.abort());
  await card(page, "Event 3").getByRole("button", { name: "Dismiss" }).focus();
  await page.keyboard.press("Enter");
  // The write fails, so Event 3 comes back and Event 4 turns from a card into a row again.
  await expect(page.getByText("Couldn't save that.")).toBeVisible();
  await expect(cards(page)).toHaveCount(5);
  await expect(card(page, "Event 4").getByRole("button", { name: "Event 4" })).toBeFocused();
});

test("a dismissed row keeps Restore and Remove inside its edges", async ({ page }) => {
  await scoredFeed(page, "row-edges");
  await cards(page).first().getByRole("button", { name: "Dismiss" }).click();
  await page.getByRole("button", { name: "Dismissed", exact: true }).click();
  const row = cards(page).first();
  const remove = row.getByRole("button", { name: "Remove permanently" });
  await expect(remove).toBeVisible();
  const [outer, inner] = [await row.boundingBox(), await remove.boundingBox()];
  if (outer === null || inner === null) throw new Error("the row or its button has no box");
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
});
