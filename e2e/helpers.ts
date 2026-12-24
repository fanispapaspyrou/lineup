import { expect, type Locator, type Page } from "@playwright/test";

interface AuthMail {
  to: string;
  kind: "signup" | "recovery";
  link: string;
}

/** The newest auth email (confirmation or reset) to an address, from the replay mailbox. */
export async function latestAuthMail(
  page: Page,
  email: string,
  kind: AuthMail["kind"],
): Promise<AuthMail> {
  const response = await page.request.get("/api/__test/auth/mail");
  const { messages } = (await response.json()) as { messages: AuthMail[] };
  const mail = messages
    .filter((message) => message.to === email.toLowerCase() && message.kind === kind)
    .at(-1);
  if (mail === undefined) throw new Error(`no ${kind} mail to ${email}`);
  return mail;
}

/** Opens an emailed link as a mail client would: a fresh page load, never a same-page hash change. */
export async function openEmailLink(page: Page, link: string): Promise<void> {
  await page.goto("about:blank");
  await page.goto(link);
}

/** Landing → sign up → confirm the email → onboarding as the acceptance profile (SPEC E2E 1–2). */
export async function onboardAlex(page: Page, email: string, name = "Alex"): Promise<void> {
  await page.goto("/");
  await page.getByRole("link", { name: "Get started" }).click();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  await openEmailLink(page, (await latestAuthMail(page, email, "signup")).link);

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

/** Phones keep the filters behind one button; wider screens always show them. */
export async function openFilters(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: /^Filters/ });
  if ((await button.isVisible()) && (await button.getAttribute("aria-expanded")) === "false")
    await button.click();
}

/** Opens the "Add event" form and returns its link field, which takes focus. */
export async function openAddEvent(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Add event" }).click();
  const input = page.getByLabel("Add your own event by link");
  await expect(input).toBeFocused();
  return input;
}
