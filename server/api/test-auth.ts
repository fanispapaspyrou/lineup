import type { AuthMail } from "../auth/auth.js";
import { handleApi, type ApiContext } from "./router.js";

/** Test helper: a replay call to /api/__test/auth/*, answered as JSON. */
export async function replayAuthCall(
  ctx: ApiContext,
  path: string,
  body?: unknown,
  token?: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers = new Headers({ "content-type": "application/json" });
  if (token !== undefined) headers.set("authorization", `Bearer ${token}`);
  const response = await handleApi(
    new Request(`http://x/api/__test/auth/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    ctx,
  );
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

/** The newest auth email to an address, as the replay mailbox holds it. */
export async function latestAuthMail(ctx: ApiContext, email: string): Promise<AuthMail> {
  const { body } = await replayAuthCall(ctx, "mail");
  const mail = (body.messages as AuthMail[]).filter((message) => message.to === email).at(-1);
  if (mail === undefined) throw new Error(`no auth mail to ${email}`);
  return mail;
}

/** The one-time token in an email link's fragment. */
export function linkToken(mail: AuthMail): string {
  const token = new URLSearchParams(new URL(mail.link).hash.slice(1)).get("replay_token");
  if (token === null) throw new Error("link has no token");
  return token;
}

/** Sign up, open the confirmation email, and return the session's access token. */
export async function signUpConfirmed(
  ctx: ApiContext,
  email: string,
  password = "correct-horse",
): Promise<string> {
  const signup = await replayAuthCall(ctx, "signup", {
    email,
    password,
    redirectTo: "http://localhost:5173/signin",
  });
  if (signup.status !== 200) throw new Error(`signup failed: ${JSON.stringify(signup.body)}`);
  const verified = await replayAuthCall(ctx, "verify", {
    token: linkToken(await latestAuthMail(ctx, email.toLowerCase())),
  });
  const token = verified.body.accessToken;
  if (typeof token !== "string") throw new Error("verify returned no session");
  return token;
}
