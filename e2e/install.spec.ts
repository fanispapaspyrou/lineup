import { expect, test } from "@playwright/test";
import { onboardAlex } from "./helpers.js";

// "Install app": Chrome's own prompt where the browser offers one, Add to Home Screen steps on iOS,
// and nothing where the app can't be installed (test Chromium never fires beforeinstallprompt).

const install = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: "Install app" });

test("offers nothing where the browser can't install", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Get started" })).toBeVisible();
  await expect(install(page)).toHaveCount(0);
});

test("opens the browser's install prompt and hides once accepted", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: () => {
        (window as unknown as { prompted: boolean }).prompted = true;
        return Promise.resolve();
      },
      userChoice: Promise.resolve({ outcome: "accepted" }),
    });
    window.dispatchEvent(event);
  });
  await install(page).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted))
    .toBe(true);
  await expect(install(page)).toHaveCount(0);
});

test.describe("on an iPhone", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  });

  test("shows the Add to Home Screen steps", async ({ page }) => {
    await page.goto("/");
    await install(page).click();
    const dialog = page.getByRole("dialog", { name: "Add Lineup to your Home Screen" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Add to Home Screen");
    await expect(dialog).toContainText("in Safari's toolbar");
    // A tap on the panel itself (its padding) keeps it open; only the backdrop or Got it closes.
    await dialog.click({ position: { x: 8, y: 8 } });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Got it" }).click();
    await expect(dialog).toBeHidden();
  });
});

test.describe("in an iPhone in-app browser", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0",
  });

  test("offers nothing, since it can't add to the Home Screen", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Get started" })).toBeVisible();
    await expect(install(page)).toHaveCount(0);
  });
});

test.describe("in the app masthead", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("reads 'Install app' with a space", async ({ page }) => {
    await onboardAlex(page, `alex+install${String(Date.now())}@example.test`);
    await page.evaluate(() => {
      const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: () => Promise.resolve(),
        userChoice: Promise.resolve({ outcome: "dismissed" }),
      });
      window.dispatchEvent(event);
    });
    // The accessible name is a fixed aria-label, so check the text people actually see.
    await expect(install(page)).toHaveText("Install app");
    expect(await install(page).evaluate((button) => (button as HTMLElement).innerText)).toBe(
      "Install app",
    );
  });
});
