import type { ApiError } from "../shared/api.ts";
import { auth } from "./auth.ts";

export class ApiFailure extends Error {
  override name = "ApiFailure";
  readonly status: number;
  readonly body: ApiError;

  constructor(status: number, body: ApiError) {
    super(body.error);
    this.status = status;
    this.body = body;
  }
}

async function send(path: string, init: RequestInit, token: string | null): Promise<Response> {
  const headers = new Headers(init.headers);
  if (token !== null) headers.set("authorization", `Bearer ${token}`);
  if (init.body !== undefined) headers.set("content-type", "application/json");
  return fetch(`/api${path}`, { ...init, headers });
}

/**
 * Calls /api with the session's token. A 401 refreshes the session once and retries; if that
 * fails the user is signed out (SPEC "Failure handling: Auth").
 */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const session = await auth.current();
  let response = await send(path, init, session?.accessToken ?? null);
  if (response.status === 401) {
    const refreshed = await auth.refresh();
    if (refreshed !== null) response = await send(path, init, refreshed.accessToken);
    if (response.status === 401) await auth.signOut();
  }
  const body = (await response.json().catch(() => ({ error: "bad_response" }))) as unknown;
  if (!response.ok) throw new ApiFailure(response.status, body as ApiError);
  return body as T;
}
