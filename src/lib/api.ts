import type { AddLinkLine, ApiError } from "../shared/api.ts";
import { offlineRead } from "./offline.ts";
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
  const request = () => send(path, init, session?.accessToken ?? null);
  let response =
    session && (init.method ?? "GET") === "GET" && !init.signal
      ? await offlineRead(session.user.id, path, request)
      : await request();
  if (response.status === 401) {
    const refreshed = await auth.refresh();
    if (refreshed !== null) response = await send(path, init, refreshed.accessToken);
    if (response.status === 401) await auth.signOut();
  }
  const body = (await response.json().catch(() => ({ error: "bad_response" }))) as unknown;
  if (!response.ok) throw new ApiFailure(response.status, body as ApiError);
  return body as T;
}

/**
 * POSTs JSON and reads a newline-delimited JSON answer line by line (add-by-link's progress).
 * Same 401 handling as api(). Errors before the stream starts throw ApiFailure.
 */
export async function apiStream(
  path: string,
  body: unknown,
  onLine: (line: AddLinkLine) => void,
): Promise<void> {
  const init: RequestInit = { method: "POST", body: JSON.stringify(body) };
  const session = await auth.current();
  let response = await send(path, init, session?.accessToken ?? null);
  if (response.status === 401) {
    const refreshed = await auth.refresh();
    if (refreshed !== null) response = await send(path, init, refreshed.accessToken);
    if (response.status === 401) await auth.signOut();
  }
  if (!response.ok || response.body === null) {
    const error = (await response.json().catch(() => ({ error: "bad_response" }))) as ApiError;
    throw new ApiFailure(response.status, error);
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (value !== undefined) buffer += value;
    const lines = buffer.split("\n");
    buffer = done ? "" : (lines.pop() ?? "");
    for (const line of lines) if (line.trim() !== "") onLine(JSON.parse(line) as AddLinkLine);
    if (done) break;
  }
}
