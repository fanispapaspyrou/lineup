import type { LookupAddress } from "node:dns";
import { describe, expect, it } from "vitest";
import { HttpError, MAX_PAGE_BYTES } from "./http.js";
import {
  assertSafeUrl,
  guardedLookup,
  isPublicAddress,
  SafeHttp,
  UnsafeUrlError,
  type FetchOnce,
  type RawResponse,
} from "./safe-http.js";

describe("isPublicAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "fe80::1",
    "fd00::1",
    "fc00::1",
    "::ffff:127.0.0.1",
    "::ffff:8.8.8.8",
    "64:ff9b::7f00:1",
    "not-an-ip",
  ])("refuses %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111"])("allows %s", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });
});

describe("assertSafeUrl", () => {
  const reason = (url: string): string | null => {
    try {
      assertSafeUrl(new URL(url));
      return null;
    } catch (error) {
      return error instanceof UnsafeUrlError ? error.reason : "other";
    }
  };

  it("allows public http(s) on default ports", () => {
    expect(reason("https://example.com/event")).toBeNull();
    expect(reason("http://example.com:80/event")).toBeNull();
  });

  it("refuses other schemes, ports, credentials and private literals", () => {
    expect(reason("file:///etc/passwd")).toBe("bad_url");
    expect(reason("ftp://example.com/")).toBe("bad_url");
    expect(reason("https://example.com:8443/")).toBe("bad_url");
    expect(reason("https://user:pw@example.com/")).toBe("bad_url");
    expect(reason("http://127.0.0.1/")).toBe("blocked_address");
    expect(reason("http://[::1]/")).toBe("blocked_address");
    expect(reason("http://2130706433/")).toBe("blocked_address");
    expect(reason("http://169.254.169.254/latest/meta-data")).toBe("blocked_address");
  });
});

describe("guardedLookup", () => {
  const run = (
    addresses: LookupAddress[],
    all = false,
  ): Promise<{ error: Error | null; address: unknown }> =>
    new Promise((resolve) => {
      const lookup = guardedLookup(() => Promise.resolve(addresses));
      lookup("example.com", { all }, (error, address) => {
        resolve({ error, address });
      });
    });

  it("passes public addresses through", async () => {
    const result = await run([{ address: "93.184.216.34", family: 4 }]);
    expect(result).toEqual({ error: null, address: "93.184.216.34" });
  });

  it("refuses a name resolving to any private address (DNS rebinding, localhost names)", async () => {
    const result = await run([
      { address: "93.184.216.34", family: 4 },
      { address: "127.0.0.1", family: 4 },
    ]);
    expect(result.error).toBeInstanceOf(UnsafeUrlError);
  });

  it("refuses link-local IPv6 in all-mode", async () => {
    const result = await run([{ address: "fe80::1", family: 6 }], true);
    expect(result.error).toBeInstanceOf(UnsafeUrlError);
  });
});

function response(
  status: number,
  headers: Record<string, string>,
  body: string | Uint8Array[] = "",
): RawResponse & { cancelled: boolean } {
  const chunks = typeof body === "string" ? [new TextEncoder().encode(body)] : body;
  const result = {
    status,
    headers,
    cancelled: false,
    body: (async function* () {
      for (const chunk of chunks) {
        await Promise.resolve();
        yield chunk;
      }
    })(),
    cancel() {
      result.cancelled = true;
    },
  };
  return result;
}

function fakeFetch(routes: Record<string, () => RawResponse>): FetchOnce & { seen: string[] } {
  const seen: string[] = [];
  const fetchOnce = (url: URL): Promise<RawResponse> => {
    seen.push(url.toString());
    const route = routes[url.toString()];
    if (route === undefined) return Promise.reject(new Error(`unexpected ${url.toString()}`));
    return Promise.resolve(route());
  };
  return Object.assign(fetchOnce, { seen });
}

describe("SafeHttp", () => {
  const html = { "content-type": "text/html; charset=utf-8" };

  it("reads an HTML page", async () => {
    const http = new SafeHttp(
      fakeFetch({ "https://example.com/e": () => response(200, html, "<h1>Hi</h1>") }),
    );
    await expect(http.getText("https://example.com/e")).resolves.toBe("<h1>Hi</h1>");
  });

  it("follows a redirect and checks the new hop", async () => {
    const fetchOnce = fakeFetch({
      "https://example.com/a": () => response(301, { location: "/b" }),
      "https://example.com/b": () => response(200, html, "ok"),
    });
    await expect(new SafeHttp(fetchOnce).getText("https://example.com/a")).resolves.toBe("ok");
    expect(fetchOnce.seen).toEqual(["https://example.com/a", "https://example.com/b"]);
  });

  it("refuses a redirect to a private address without requesting it", async () => {
    const fetchOnce = fakeFetch({
      "https://example.com/a": () => response(302, { location: "http://169.254.169.254/" }),
    });
    await expect(new SafeHttp(fetchOnce).getText("https://example.com/a")).rejects.toMatchObject({
      reason: "blocked_address",
    });
    expect(fetchOnce.seen).toEqual(["https://example.com/a"]);
  });

  it("refuses a redirect to another scheme or a malformed Location header", async () => {
    const fetchOnce = fakeFetch({
      "https://example.com/a": () => response(302, { location: "file:///etc/passwd" }),
      "https://example.com/bad": () => response(302, { location: "http://[::1" }),
    });
    await expect(new SafeHttp(fetchOnce).getText("https://example.com/a")).rejects.toMatchObject({
      reason: "bad_url",
    });
    await expect(new SafeHttp(fetchOnce).getText("https://example.com/bad")).rejects.toMatchObject({
      reason: "bad_url",
    });
  });

  it("stops after too many redirects", async () => {
    const fetchOnce = fakeFetch({
      "https://example.com/loop": () => response(302, { location: "/loop" }),
    });
    await expect(new SafeHttp(fetchOnce).getText("https://example.com/loop")).rejects.toMatchObject(
      { reason: "too_many_redirects" },
    );
  });

  it("allows RSS XML and ICS calendars while refusing binaries and JSON", async () => {
    const rss = response(200, { "content-type": "application/rss+xml; charset=utf-8" }, "<rss/>");
    const ics = response(
      200,
      { "content-type": "text/calendar; charset=utf-8" },
      "BEGIN:VCALENDAR",
    );
    const jsonResp = response(200, { "content-type": "application/json" }, "{}");
    const http = new SafeHttp(
      fakeFetch({
        "https://example.com/feed.xml": () => rss,
        "https://example.com/events.ics": () => ics,
        "https://example.com/api.json": () => jsonResp,
      }),
    );
    await expect(http.getText("https://example.com/feed.xml")).resolves.toBe("<rss/>");
    await expect(http.getText("https://example.com/events.ics")).resolves.toBe("BEGIN:VCALENDAR");
    await expect(http.getText("https://example.com/api.json")).rejects.toMatchObject({
      reason: "not_html",
    });
    expect(jsonResp.cancelled).toBe(true);
  });

  it("refuses non-HTML responses", async () => {
    const pdf = response(200, { "content-type": "application/pdf" }, "%PDF");
    const http = new SafeHttp(fakeFetch({ "https://example.com/f.pdf": () => pdf }));
    await expect(http.getText("https://example.com/f.pdf")).rejects.toMatchObject({
      reason: "not_html",
    });
    expect(pdf.cancelled).toBe(true);
  });

  it("refuses a declared or streamed body over 5 MB", async () => {
    const declared = new SafeHttp(
      fakeFetch({
        "https://example.com/big": () =>
          response(200, { ...html, "content-length": String(MAX_PAGE_BYTES + 1) }),
      }),
    );
    await expect(declared.getText("https://example.com/big")).rejects.toMatchObject({
      reason: "too_large",
    });
    const chunk = new Uint8Array(1_000_000);
    const streamed = new SafeHttp(
      fakeFetch({ "https://example.com/big": () => response(200, html, Array(6).fill(chunk)) }),
    );
    await expect(streamed.getText("https://example.com/big")).rejects.toMatchObject({
      reason: "too_large",
    });
  });

  it("keeps the HTTP status of a failed page (404 vs blocked)", async () => {
    const http = new SafeHttp(fakeFetch({ "https://example.com/gone": () => response(404, html) }));
    const error: unknown = await http.getText("https://example.com/gone").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(404);
  });
});
