import { expect, test } from "@playwright/test";
import { latestAuthMail, openEmailLink } from "./helpers.js";

const PASSWORD = "correct-horse-battery";

test("email sign-up waits for the confirmation link", async ({ page }) => {
  const email = `alex+confirm${String(Date.now())}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("short77");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert")).toHaveText("Use a password of at least 8 characters.");

  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByRole("button", { name: /Resend email in \d+s/ })).toBeDisabled();

  // Signing in before opening the link is refused, with a way to get the email again.
  await page.goto("/signin");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Confirm your email first: open the link we sent you.",
  );
  await page.getByRole("button", { name: "Resend confirmation email" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();

  const { link } = await latestAuthMail(page, email, "signup");
  await openEmailLink(page, link);
  await expect(page).toHaveURL(/\/onboarding$/);

  // A link works once: opened again (signed out), it explains itself on the sign-in page.
  await page.evaluate(() => {
    localStorage.clear();
  });
  await openEmailLink(page, link);
  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByRole("alert")).toHaveText(
    "That link has expired or was already used. Request a new one.",
  );
});

test("a forgotten password is reset through the emailed link", async ({ page }) => {
  const email = `alex+reset${String(Date.now())}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await openEmailLink(page, (await latestAuthMail(page, email, "signup")).link);
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.evaluate(() => {
    localStorage.clear();
  });

  await page.goto("/signin");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();

  await openEmailLink(page, (await latestAuthMail(page, email, "recovery")).link);
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  await page.getByLabel("New password", { exact: true }).fill("new-horse-staple");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);

  // The old password is gone; the new one signs in.
  await page.evaluate(() => {
    localStorage.clear();
  });
  await page.goto("/signin");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Wrong email or password.");
  await page.getByLabel("Password", { exact: true }).fill("new-horse-staple");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);

  // Signed in, a dead reset link still says it's dead instead of offering a new password.
  await openEmailLink(page, "/reset-password#replay_token=bogus&type=recovery");
  await expect(page.getByRole("heading", { name: "This link didn't work" })).toBeVisible();
});

test("a reset for an unknown email looks the same, and a dead reset link says so", async ({
  page,
}) => {
  await page.goto("/forgot-password");
  await page.getByLabel("Email", { exact: true }).fill("nobody@example.test");
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();

  await openEmailLink(page, "/reset-password#replay_token=bogus&type=recovery");
  await expect(page.getByRole("heading", { name: "This link didn't work" })).toBeVisible();
  await page.getByRole("link", { name: "Send me a new link" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);

  // The error belonged to that landing; it doesn't follow the person around the app.
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/reset-password$/);
  await expect(page.getByRole("heading", { name: "This link didn't work" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText("Reset links work once and expire after an hour.")).toBeVisible();
});
