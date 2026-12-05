import { expect, type Page } from "@playwright/test";

/** Landing → sign up → onboarding as the acceptance profile (SPEC E2E steps 1–2). */
export async function onboardAlex(page: Page, email: string, name = "Alex"): Promise<void> {
  await page.goto("/");
  await page.getByRole("link", { name: "Get started" }).click();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByLabel("Your name", { exact: true })).toHaveValue(name);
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
