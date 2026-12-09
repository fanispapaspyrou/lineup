import { expect, test } from "@playwright/test";
import { onboardAlex } from "./helpers.js";

const AUEB_PAGE = "https://aueb.example.test/announcements";
const AUEB_RSS = "https://aueb.example.test/feed.xml";
const NOT_SOURCE = "https://example.test/not-a-source";
const SINGLE_EVENT = "https://example.test/events/robotics-summit";

test("watches announcements & RSS sources, rejects invalid pages, removes with undo, and shows global feeds", async ({
  page,
  request,
}) => {
  await onboardAlex(page, `alex+sources${String(Date.now())}@example.test`);

  // Navigate to Sources from the masthead.
  await page.getByRole("link", { name: "Sources" }).click();
  await expect(page).toHaveURL(/\/sources$/);
  await expect(page.getByRole("heading", { name: "Your sources" })).toBeVisible();
  await expect(page.getByText("0 of 3 watched")).toBeVisible();

  const input = page.getByLabel("Watch a source");
  const watchButton = page.getByRole("button", { name: "Watch", exact: true });

  // 1. Add an HTML announcements page (verified via Haiku source_check).
  await input.fill(AUEB_PAGE);
  await watchButton.click();
  const rows = page.getByTestId("watched-source");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("AUEB Informatics Announcements");
  await expect(rows.first()).toContainText("Announcements page");
  await expect(page.getByText("1 of 3 watched")).toBeVisible();
  await expect(input).toHaveValue("");

  // 2. Add an RSS feed (auto-detected with zero LLM calls).
  const callsBeforeRss = (
    (await (await request.get("/api/__test/llm-calls")).json()) as {
      calls: { purpose: string; url: string }[];
    }
  ).calls.filter((c) => c.purpose === "source_check").length;

  await input.fill(AUEB_RSS);
  await watchButton.click();
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("AUEB CS RSS Feed");
  await expect(rows.first()).toContainText("RSS feed");
  await expect(page.getByText("2 of 3 watched")).toBeVisible();

  const callsAfterRss = (
    (await (await request.get("/api/__test/llm-calls")).json()) as {
      calls: { purpose: string; url: string }[];
    }
  ).calls.filter((c) => c.purpose === "source_check").length;
  expect(callsAfterRss).toBe(callsBeforeRss);

  // 3. Reject a non-source article cleanly.
  await input.fill(NOT_SOURCE);
  await watchButton.click();
  await expect(page.getByRole("alert")).toContainText(
    "doesn't look like a page that regularly lists",
  );

  // 4. Reject a single event page with a link back to /app.
  await input.fill(SINGLE_EVENT);
  await watchButton.click();
  await expect(page.getByRole("alert")).toContainText("single event page");
  await expect(
    page.getByRole("link", { name: /Go to your lineup feed to paste this event/ }),
  ).toHaveAttribute("href", "/app");

  // 5. Remove a watched source and restore it via Undo toast.
  await page.getByRole("button", { name: "Remove AUEB CS RSS Feed" }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByText("Removed AUEB CS RSS Feed")).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(rows).toHaveCount(2);

  // Remove again permanently for clean state check.
  await page.getByRole("button", { name: "Remove AUEB CS RSS Feed" }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByText("1 of 3 watched")).toBeVisible();

  // 6. Expand global sources accordion.
  const toggle = page.getByRole("button", { name: /Tracked globally by Lineup/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const globalList = page.getByTestId("global-sources-list");
  await expect(globalList).toContainText("Devpost Hackathons");
  await expect(globalList).toContainText("Luma Local Events");
  await expect(globalList).toContainText("AUEB Events (Athens)");
  await expect(globalList).not.toContainText("Opportunities for Youth");
  await expect(globalList).toContainText("Opportunity Desk");
  await expect(globalList).toContainText("International SWE Internships");
  await expect(globalList).toContainText("developers.events (Europe & Online)");
  await expect(globalList).toContainText("Awesome MLSS Summer Schools");
  await expect(globalList).toContainText("European Tech Internships");
  await expect(globalList).toContainText("ELLIS AI Events");
  await expect(globalList).toContainText("SALTO-YOUTH Digital Trainings (Erasmus+)");
  await expect(globalList).toContainText("CERN Summer Student Programmes");
  await expect(globalList).toContainText("NTUA Career Office — Seminars & Schools (Athens)");
  await expect(globalList).toContainText("NTUA Career Office — Entrepreneurship (Athens)");
  await expect(globalList).toContainText("UoA Informatics & Telecom Events (Athens)");
  await expect(globalList).toContainText("Athens Kubernetes Meetup");
  await expect(globalList).toContainText("Global AI Athens");
  await expect(globalList).toContainText("AWS User Group Athens");
  await expect(globalList).toContainText("Angular Athens Meetup");
  // Non-Athens Greek city sources are hidden for an Athens user.
  await expect(globalList).not.toContainText("AUTh ECE Events (Thessaloniki)");
});
