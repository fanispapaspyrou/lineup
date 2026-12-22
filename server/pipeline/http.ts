import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

/** All source network reads go through this, so replay mode can serve recorded fixtures. */
/** A non-2xx response; `status` lets callers tell a gone page (404/410) from an outage. */
export class HttpError extends Error {
  override name = "HttpError";
  readonly status: number;

  constructor(message: string, status: number, options?: ErrorOptions) {
    super(message, options);
    this.status = status;
  }
}

export interface Http {
  getJson(url: string): Promise<unknown>;
  /** Fetches a page (HTML) as text. */
  getText(url: string): Promise<string>;
}

/** Pages larger than this are refused rather than read into memory. */
export const MAX_PAGE_BYTES = 5_000_000;

export class FetchHttp implements Http {
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(fetchFn: typeof fetch = fetch, timeoutMs = 20_000) {
    this.fetchFn = fetchFn;
    this.timeoutMs = timeoutMs;
  }

  async getJson(url: string): Promise<unknown> {
    const fetchFn = this.fetchFn; // plain call: Workers reject `fetch` invoked with another `this` ("Illegal invocation")
    const response = await fetchFn(url, {
      headers: { accept: "application/json", "user-agent": "lineup-scout/1.0" },
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) {
      throw new HttpError(`GET ${url} failed: HTTP ${String(response.status)}`, response.status);
    }
    return response.json();
  }

  async getText(url: string): Promise<string> {
    const fetchFn = this.fetchFn; // plain call: Workers reject `fetch` invoked with another `this` ("Illegal invocation")
    const response = await fetchFn(url, {
      headers: { accept: "text/html,application/xhtml+xml", "user-agent": "lineup-scout/1.0" },
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) {
      throw new HttpError(`GET ${url} failed: HTTP ${String(response.status)}`, response.status);
    }
    const type = response.headers.get("content-type") ?? "";
    if (type !== "" && !READABLE_TYPE.test(type)) {
      await response.body?.cancel();
      throw new Error(`GET ${url}: not a web page (${type.split(";")[0] ?? type})`);
    }
    const declared = Number(response.headers.get("content-length") ?? "0");
    if (declared > MAX_PAGE_BYTES) {
      await response.body?.cancel();
      throw new Error(`GET ${url}: page too large (${String(declared)} bytes)`);
    }
    return readCapped(response, url);
  }
}

/** HTML, XML (feeds) and plain text; PDFs, images and other binaries are refused. */
export const READABLE_TYPE =
  /^\s*(text\/|application\/(xhtml\+xml|xml|rss\+xml|atom\+xml|ld\+json|json))/i;

/** Reads the body, aborting as soon as it passes MAX_PAGE_BYTES (chunked bodies have no length). */
async function readCapped(response: Response, url: string): Promise<string> {
  if (response.body === null) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_PAGE_BYTES) {
      await reader.cancel();
      throw new Error(`GET ${url}: page too large`);
    }
    chunks.push(value);
  }
  return decodeBody(Buffer.concat(chunks), response.headers.get("content-type"));
}

/** A <meta charset> or an XML declaration sits at the very start of a page. */
const CHARSET_SCAN_BYTES = 2048;

/**
 * The body as text, in the charset its Content-Type, `<meta>` or XML declaration names. Older Greek
 * sites still serve windows-1253 or ISO-8859-7, which read as UTF-8 lose every Greek letter.
 */
export function decodeBody(body: Uint8Array, contentType: string | null | undefined): string {
  const head = new TextDecoder("latin1").decode(body.subarray(0, CHARSET_SCAN_BYTES));
  const label =
    /charset\s*=\s*["']?([\w-]+)/i.exec(contentType ?? "")?.[1] ??
    /<meta\b[^>]*\bcharset\s*=\s*["']?\s*([\w-]+)/i.exec(head)?.[1] ??
    /^\s*<\?xml\b[^>]*\bencoding\s*=\s*["']([\w-]+)/i.exec(head)?.[1] ??
    "utf-8";
  try {
    // Text that names its own charset in ASCII isn't UTF-16, whatever it says: browsers read UTF-8.
    return new TextDecoder(/^utf-?16/i.test(label) ? "utf-8" : label).decode(body);
  } catch {
    // An unknown charset name: UTF-8 is the web's default.
    return new TextDecoder().decode(body);
  }
}

const manifestSchema = z.record(z.string(), z.string());

/**
 * Serves recorded responses from `<dir>/http.json`, a map of exact URL → fixture file name.
 * Any URL without a fixture fails, so replay can never fall through to the network.
 */
export class ReplayHttp implements Http {
  private manifest: Record<string, string> | undefined;

  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  async getJson(url: string): Promise<unknown> {
    return JSON.parse(await this.getText(url));
  }

  async getText(url: string): Promise<string> {
    this.manifest ??= manifestSchema.parse(
      JSON.parse(await readFile(join(this.dir, "http.json"), "utf8")),
    );
    const file = this.manifest[url];
    if (file === undefined) throw new Error(`replay: no fixture recorded for ${url}`);
    return readFile(join(this.dir, file), "utf8");
  }
}
