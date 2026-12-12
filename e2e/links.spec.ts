import { expect, test, type Page } from "@playwright/test";
import { onboardAlex } from "./helpers.js";

// SPEC "End-to-end acceptance test" steps 6 (add by link) and 7 (Who's Going).

const cards = (page: Page) => page.getByTestId("event-card");
const card = (page: Page, title: string) => cards(page).filter({ hasText: title });
/** Opens a ticket's details panel by its title, as a tap on the ticket does. */
async function openDetails(page: Page, title: string) {
  await card(page, title).getByRole("button", { name: title }).click();
  const panel = page.getByTestId("event-details");
  await expect(panel).toBeVisible();
  return panel;
}
const SUMMIT_URL = "https://example.test/events/robotics-summit";
const SUMMIT = "Robotics Summit Athens 2027";
const ROBOTICS = "Athens Autonomous Robotics Competition";

async function goingCount(page: Page, title: string): Promise<number> {
  const stub = card(page, title).getByTestId("going-count");
  if ((await stub.count()) === 0) return 0;
  return Number(/(\d+)/.exec((await stub.textContent()) ?? "")?.[1] ?? "0");
}

test("adds an event by link, then answers a repeat from the cache", async ({ page, request }) => {
  await onboardAlex(page, `alex+link${String(Date.now())}@example.test`);
  await expect(cards(page).getByTestId("score")).toHaveText(["9", "9", "6"]);

  const input = page.getByLabel("Add your own event by link");
  await input.fill(SUMMIT_URL);
  await page.getByRole("button", { name: "Add", exact: true }).click();

  const added = card(page, SUMMIT);
  await expect(added).toBeVisible();
  await expect(cards(page).first()).toContainText(SUMMIT);
  await expect(added).toContainText("Added by you");
  await expect(added.getByTestId("score")).toHaveText("7");
  await expect(added.getByTestId("reason")).toContainText("Robotics research");
  await expect(page.getByText("Added to your lineup")).toBeVisible();
  await expect(input).toHaveValue("");

  await input.fill(SUMMIT_URL);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Already in your lineup")).toBeVisible();

  const { calls } = (await (await request.get("/api/__test/llm-calls")).json()) as {
    calls: { purpose: string; url: string }[];
  };
  expect(
    calls.filter((call) => call.purpose === "extract" && call.url === SUMMIT_URL),
  ).toHaveLength(1);
});

test("explains a refused link and lets the user fix it", async ({ page }) => {
  await onboardAlex(page, `alex+badlink${String(Date.now())}@example.test`);
  const input = page.getByLabel("Add your own event by link");
  await input.fill("http://169.254.169.254/latest");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("That address isn't on the public internet.");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await input.fill("https://example.test/x");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("Going shows in Who's Going for another signed-in user", async ({ browser, page }) => {
  await onboardAlex(page, `alex+going${String(Date.now())}@example.test`);
  await expect(card(page, ROBOTICS).getByTestId("score")).toHaveText("9");
  // Other tests share the replay server, so count relative to what is there now.
  const before = await goingCount(page, ROBOTICS);
  await card(page, ROBOTICS).getByRole("button", { name: "Going", exact: true }).click();
  await expect(card(page, ROBOTICS).getByTestId("going-count")).toContainText(String(before + 1));

  const samContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const sam = await samContext.newPage();
  await onboardAlex(sam, `sam+going${String(Date.now())}@example.test`, "Sam");
  const panel = await openDetails(sam, ROBOTICS);
  const chip = panel.getByTestId("whos-going");
  await expect(chip).toContainText(/\d+ going/);
  await chip.getByRole("button").click();
  await expect(chip.getByRole("link", { name: "Alex" }).first()).toHaveAttribute(
    "href",
    "https://github.com/alex",
  );
  await samContext.close();
});
