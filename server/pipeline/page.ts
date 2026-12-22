import { foldText } from "./normalize.js";
import { createHash } from "node:crypto";
import { isoDate } from "./dates.js";
import type { IsoDate } from "./types.js";

/** Text sent to the LLM is capped so one page can't blow the per-call cost (~15k tokens). */
export const MAX_PAGE_CHARS = 60_000;

export interface Page {
  url: string;
  /**
   * "page": the event's own web page. "listing": the source's listing data, used when the page
   * blocks us; weaker evidence, cached and logged under its own key so it never stands in for a
   * real page extraction later. "feed": the post's own text from its site's feed (often an
   * excerpt), used the same way; unlike listing data it is the organiser's own wording, so it can
   * state access, deadlines and links like a page can.
   */
  kind: "page" | "listing" | "feed";
  /** Key for the extraction cache, the LLM call log and replay fixtures. */
  cacheKey: string;
  /** Readable text: visible text plus any JSON-LD event data, whitespace collapsed. */
  text: string;
  /** True when `text` was cut at MAX_PAGE_CHARS. */
  truncated: boolean;
  /** Absolute http(s) link targets found on the page. */
  links: Set<string>;
  /** sha256 of `text`, stored with the cached extraction. */
  contentHash: string;
  /**
   * When the page says (in its meta tags) it was published or last modified: where the year of a
   * date quoted without one comes from (resolveYearless). Not part of `text`, so not of the model's
   * input or the extraction cache key.
   */
  stamps?: readonly IsoDate[];
}

/** Meta tags that date the page itself (property, name or itemprop). */
const STAMP_META =
  /^(?:article:published_time|article:modified_time|og:updated_time|datepublished|datemodified|date|pubdate|publish[-_]?date|dc\.date|dcterms\.(?:created|modified|issued)|last[-_]modified)$/i;

/** Dates from meta tags like article:published_time (see Page.stamps). */
export function metaStamps(html: string): IsoDate[] {
  const stamps: IsoDate[] = [];
  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = tag[0];
    const key = /(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i.exec(attributes)?.[1] ?? "";
    if (!STAMP_META.test(key.trim())) continue;
    const content = /content\s*=\s*["'](\d{4})-(\d{2})-(\d{2})/i.exec(attributes);
    const date =
      content === null ? null : isoDate(Number(content[1]), Number(content[2]), Number(content[3]));
    if (date !== null) stamps.push(date);
  }
  return stamps;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  euro: "€",
  pound: "£",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith("#x") || code.startsWith("#X")) {
      const point = Number.parseInt(code.slice(2), 16);
      return Number.isFinite(point) && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
    }
    if (code.startsWith("#")) {
      const point = Number.parseInt(code.slice(1), 10);
      return Number.isFinite(point) && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? whole;
  });
}

function collectLinks(html: string, baseUrl: string): Set<string> {
  const links = new Set<string>();
  for (const match of html.matchAll(/\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const raw = decodeEntities(match[1] ?? match[2] ?? match[3] ?? "").trim();
    try {
      const url = new URL(raw, baseUrl);
      if (url.protocol === "http:" || url.protocol === "https:") links.add(url.toString());
    } catch {
      // not a URL; ignore
    }
  }
  return links;
}

/**
 * Turns an event page into compact text for extraction. Scripts and styles are dropped, except
 * JSON-LD blocks, which often carry exact start/end times with offsets.
 */
export function readPage(url: string, html: string): Page {
  const jsonLd: string[] = [];
  for (const match of html.matchAll(
    /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    const body = (match[1] ?? "").replace(/\s+/g, " ").trim();
    if (body !== "") jsonLd.push(body);
  }

  const visible = decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(
        /<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|\/header|\/footer)\b[^>]*>/gi,
        "\n",
      )
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "")
    .join("\n");

  let text = jsonLd.length > 0 ? `${visible}\n\nStructured data:\n${jsonLd.join("\n")}` : visible;
  const truncated = text.length > MAX_PAGE_CHARS;
  if (truncated) text = text.slice(0, MAX_PAGE_CHARS);
  return {
    url,
    kind: "page",
    cacheKey: url,
    text,
    truncated,
    links: collectLinks(html, url),
    contentHash: createHash("sha256").update(text).digest("hex"),
    stamps: metaStamps(html),
  };
}

/** A source's listing text standing in for a blocked event page (see Page.kind). */
export function listingPage(
  url: string,
  listing: string,
  kind: "listing" | "feed" = "listing",
): Page {
  let text = listing;
  const truncated = text.length > MAX_PAGE_CHARS;
  if (truncated) text = text.slice(0, MAX_PAGE_CHARS);
  const links = new Set<string>();
  for (const match of text.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    try {
      links.add(new URL(match[0]).toString());
    } catch {
      // not a URL; ignore
    }
  }
  return {
    url,
    kind,
    cacheKey: `${url}#listing`,
    text,
    truncated,
    links,
    contentHash: createHash("sha256").update(text).digest("hex"),
  };
}

const MAX_TITLE_CHARS = 200;

function cleanTitle(raw: string): string | null {
  const title = decodeEntities(raw).replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_CHARS);
  return title === "" ? null : title;
}

/** The `name` of the first schema.org Event in a JSON-LD value (objects, arrays, @graph). */
function jsonLdEventName(value: unknown, depth = 0): string | null {
  if (depth > 4 || value === null || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const name = jsonLdEventName(item, depth + 1);
      if (name !== null) return name;
    }
    return null;
  }
  const record = value as Record<string, unknown>;
  const type = record["@type"];
  const types = Array.isArray(type) ? type : [type];
  if (
    types.some((entry) => typeof entry === "string" && /Event$/.test(entry)) &&
    typeof record.name === "string"
  ) {
    return cleanTitle(record.name);
  }
  return jsonLdEventName(record["@graph"], depth + 1);
}

/**
 * The event's title from its own page, for events added by link (no source listing): a JSON-LD
 * Event name, else og:title, else <title>.
 */
export function pageTitle(html: string): string | null {
  for (const match of html.matchAll(
    /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const name = jsonLdEventName(JSON.parse(match[1] ?? ""));
      if (name !== null) return name;
    } catch {
      // malformed JSON-LD; try the next block
    }
  }
  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = tag[0];
    if (!/(?:property|name)\s*=\s*["']og:title["']/i.test(attributes)) continue;
    const content = /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attributes);
    const title = cleanTitle(content?.[1] ?? content?.[2] ?? "");
    if (title !== null) return title;
  }
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return title === null ? null : cleanTitle(title[1] ?? "");
}

/**
 * The page's own spelling of a name we only know from its URL ("devfest 2027 athens"): "DevFest
 * 2027 · Athens | Google Developer Groups" without the site's name. Null when the page's title
 * isn't about that event (a login or error page).
 */
export function titleMatching(html: string, known: string): string | null {
  const full = pageTitle(html);
  if (full === null) return null;
  const words = foldText(known).split(" ").filter(Boolean);
  const shared = (title: string): number => {
    const found = new Set(foldText(title).split(" "));
    return words.filter((word) => found.has(word)).length;
  };
  // The last part goes only when it names nothing of the event ("Study Jam | Cloud Track" stays).
  const short = full.replace(/\s+\|\s+[^|]+$/, "");
  const best = shared(short) === shared(full) ? short : full;
  return shared(best) * 2 >= words.length ? best : null;
}
