import { expect, test } from "@playwright/test";
import { onboardAlex } from "./helpers.js";

// SPEC "End-to-end acceptance test" step 9: Settings → Weekly → "Send digest now" → the outbox
// has one email with (a) and (b), not (c) or (e). Then its unsubscribe link (confirm, then POST) turns digests off.

interface OutboxMessage {
  to: string;
  subject: string;
  html: string;
  headers: Record<string, string>;
}

test("sends the digest now and unsubscribes from its link", async ({ page }) => {
  const email = `alex+digest${String(Date.now())}@example.test`;
  await onboardAlex(page, email);
  await expect(page.getByTestId("event-card").getByTestId("score")).toHaveText([
    "9",
    "8",
    "6",
    "3",
  ]);

  await page.getByRole("link", { name: "Profile" }).click();
  const weekly = page.getByRole("button", { name: "Weekly", exact: true });
  await weekly.click();
  await expect(weekly).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Send digest now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Sent 2 events" })).toContainText(email);

  // Other tests share the replay server's outbox: only this user's mail counts.
  const response = await page.request.get("/api/__test/outbox");
  const { messages } = (await response.json()) as { messages: OutboxMessage[] };
  const mine = messages.filter((message) => message.to === email);
  expect(mine).toHaveLength(1);
  const [digest] = mine;
  expect(digest?.html).toContain("Global Online AI Hackathon");
  expect(digest?.html).toContain("Athens Autonomous Robotics Competition");
  expect(digest?.html).not.toContain("Athens AI Meetup");
  expect(digest?.html).not.toContain("Product Design Systems Meetup");

  // Pressing again finds nothing new.
  await page.getByRole("button", { name: "Send digest now" }).click();
  await expect(page.getByText("No new 8+ matches since your last digest.")).toBeVisible();

  const link = digest?.headers["List-Unsubscribe"]?.slice(1, -1) ?? "";
  expect(link).toMatch(/\/api\/unsubscribe\?token=/);
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Stop digest emails?" })).toBeVisible();
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByRole("heading", { name: "You're unsubscribed" })).toBeVisible();
  await page.getByRole("link", { name: "Digest settings" }).click();
  await expect(page.getByRole("button", { name: "Off", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
