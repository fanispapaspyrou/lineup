import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { HttpError, MAX_PAGE_BYTES, READABLE_TYPE, type Http, decodeBody } from "./http.js";

/**
 * Fetching a URL a user pasted (add-by-link, SPEC "Failure handling: Bad input"): http(s) on the
 * default ports only, never to a private, loopback or link-local address. Addresses are checked as
 * the socket connects (a lookup hook), so a DNS answer that changes between check and connect can't
 * slip through, and every redirect hop is checked again.
 */

export type UnsafeReason =
  "bad_url" | "blocked_address" | "too_many_redirects" | "not_html" | "too_large";

/** A refused URL or response; `reason` maps to a message for the user. */
export class UnsafeUrlError extends Error {
  override name = "UnsafeUrlError";
  readonly reason: UnsafeReason;

  constructor(reason: UnsafeReason, message: string) {
    super(message);
    this.reason = reason;
  }
}

/** Separate lists: BlockList matches IPv4 lookups against IPv4-mapped IPv6 rules too. */
const blockedV4 = new BlockList();
const blockedV6 = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blockedV4.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 128],
  ["::1", 128],
  // IPv4-mapped and NAT64 addresses can point anywhere: refused outright.
  ["::ffff:0:0", 96],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["100::", 64],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
] as const) {
  blockedV6.addSubnet(network, prefix, "ipv6");
}

/** True for an address on the public internet. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return false;
  return family === 4 ? !blockedV4.check(address, "ipv4") : !blockedV6.check(address, "ipv6");
}

/** Brackets stripped from an IPv6 literal host. */
function bareHost(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "");
}

/** Throws unless the URL is http(s), on a default port, without credentials or a private literal IP. */
export function assertSafeUrl(url: URL): void {
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new UnsafeUrlError("bad_url", "Only http and https links can be added");
  if (url.port !== "") throw new UnsafeUrlError("bad_url", "Links on custom ports can't be added");
  if (url.username !== "" || url.password !== "")
    throw new UnsafeUrlError("bad_url", "Links with a username or password can't be added");
  const host = bareHost(url);
  if (host === "" || (isIP(host) !== 0 && !isPublicAddress(host)))
    throw new UnsafeUrlError("blocked_address", "That address isn't on the public internet");
}

export type Resolve = (hostname: string) => Promise<LookupAddress[]>;

const systemResolve: Resolve = (hostname) =>
  new Promise((resolve, reject) => {
    dnsLookup(hostname, { all: true }, (error, addresses) => {
      if (error === null) resolve(addresses);
      else reject(error);
    });
  });

/**
 * A socket lookup that refuses the connection if any address the name resolves to is private, so
 * the address checked is the address connected to.
 */
export function guardedLookup(resolve: Resolve = systemResolve): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname).then(
      (addresses) => {
        const usable = addresses.filter(
          (entry) =>
            options.family === undefined || options.family === 0 || entry.family === options.family,
        );
        if (usable.length === 0 || !usable.every((entry) => isPublicAddress(entry.address))) {
          callback(
            new UnsafeUrlError("blocked_address", "That address isn't on the public internet"),
            "",
          );
          return;
        }
        if (options.all === true) callback(null, usable);
        else {
          const first = usable[0];
          if (first === undefined) callback(new Error(`no address for ${hostname}`), "");
          else callback(null, first.address, first.family);
        }
      },
      (error: unknown) => {
        callback(error instanceof Error ? error : new Error(String(error)), "");
      },
    );
  };
}

/** One HTTP exchange without following redirects. */
export interface RawResponse {
  status: number;
  /** Lowercase header names. */
  headers: Record<string, string | undefined>;
  body: AsyncIterable<Uint8Array>;
  /** Stops reading and closes the connection. */
  cancel(): void;
}

export type FetchOnce = (url: URL, signal: AbortSignal) => Promise<RawResponse>;

function headerValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value.join(", ") : value;
}

/** node:http(s) with the guarded lookup: no proxy, no redirects, no address it didn't check. */
export function nodeFetchOnce(lookup: LookupFunction = guardedLookup()): FetchOnce {
  return (url, signal) =>
    new Promise((resolve, reject) => {
      const send = url.protocol === "https:" ? httpsRequest : httpRequest;
      const req = send(
        url,
        {
          method: "GET",
          lookup,
          signal,
          headers: {
            accept:
              "text/html,application/xhtml+xml,application/rss+xml,application/atom+xml,application/xml,text/xml,text/calendar;q=0.9,text/plain;q=0.8",
            "accept-encoding": "identity",
            "user-agent": "Mozilla/5.0 (compatible; Lineup/1.0; +https://www.meetlineup.app)",
          },
        },
        (res: IncomingMessage) => {
          const headers: Record<string, string | undefined> = {};
          for (const [key, value] of Object.entries(res.headers))
            headers[key.toLowerCase()] = headerValue(value);
          resolve({
            status: res.statusCode ?? 0,
            headers,
            body: res,
            cancel: () => {
              res.destroy();
            },
          });
        },
      );
      req.on("error", reject);
      req.end();
    });
}

export const MAX_REDIRECTS = 5;

/**
 * Http for user-pasted links. Text only: JSON isn't needed for add-by-link and is refused.
 */
export class SafeHttp implements Http {
  private readonly fetchOnce: FetchOnce;
  private readonly timeoutMs: number;

  constructor(fetchOnce: FetchOnce = nodeFetchOnce(), timeoutMs = 15_000) {
    this.fetchOnce = fetchOnce;
    this.timeoutMs = timeoutMs;
  }

  getJson(): Promise<unknown> {
    return Promise.reject(new UnsafeUrlError("not_html", "Only web pages can be added"));
  }

  async getText(rawUrl: string): Promise<string> {
    const signal = AbortSignal.timeout(this.timeoutMs);
    let url = new URL(rawUrl);
    for (let hop = 0; ; hop++) {
      assertSafeUrl(url);
      const response = await this.fetchOnce(url, signal);
      const location = response.headers.location;
      if (response.status >= 300 && response.status < 400 && location !== undefined) {
        response.cancel();
        if (hop >= MAX_REDIRECTS)
          throw new UnsafeUrlError("too_many_redirects", "That link redirects too many times");
        try {
          url = new URL(location, url);
        } catch {
          throw new UnsafeUrlError("bad_url", "That link redirects to an invalid address");
        }
        continue;
      }
      if (response.status < 200 || response.status > 299) {
        response.cancel();
        throw new HttpError(
          `GET ${url.toString()} failed: HTTP ${String(response.status)}`,
          response.status,
        );
      }
      const type = response.headers["content-type"] ?? "";
      if (
        type !== "" &&
        !(READABLE_TYPE.test(type) && /html|text\/plain|xml|calendar/i.test(type))
      ) {
        response.cancel();
        throw new UnsafeUrlError("not_html", "That link isn't a web page");
      }
      if (Number(response.headers["content-length"] ?? "0") > MAX_PAGE_BYTES) {
        response.cancel();
        throw new UnsafeUrlError("too_large", "That page is too large to read");
      }
      return readCapped(response, type);
    }
  }
}

async function readCapped(response: RawResponse, contentType: string): Promise<string> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.byteLength;
    if (total > MAX_PAGE_BYTES) {
      response.cancel();
      throw new UnsafeUrlError("too_large", "That page is too large to read");
    }
    chunks.push(chunk);
  }
  return decodeBody(Buffer.concat(chunks), contentType);
}
