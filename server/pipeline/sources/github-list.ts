import type { EventType } from "../event-type.js";
import type { Http } from "../http.js";
import type { SourceItem } from "../types.js";
import {
  cleanText,
  decodeEntities,
  feedName,
  fetchFeed,
  guessType,
  priorityFirst,
  priorityRegExp,
} from "./feed.js";
import type { Source, SourceResult } from "./types.js";

export interface GithubListConfig {
  name: string;
  url: string;
  type?: EventType | undefined;
  /** Optional case-insensitive regex to keep only matching locations (e.g. Europe / Remote). */
  locationPattern?: string | undefined;
  /** Rows whose place matches are kept first when `maxItems` cuts the list (e.g. Greece). */
  priorityPattern?: string | undefined;
  /** Cap the number of freshest matching rows per run (default 25). */
  maxItems?: number | undefined;
}

const DEFAULT_MAX_ITEMS = 25;
const ONLINE_RE = /\b(remote|online|virtual|anywhere)\b/i;

export interface ParsedTableRow {
  company: string;
  position: string;
  location: string;
  url: string;
  age: string | null;
}

function stripCellMarkup(cell: string): string {
  return cleanText(
    decodeEntities(
      cell
        .replace(/<br\s*\/?>/gi, ", ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*_`~]/g, ""),
    ),
  );
}

/** First absolute http(s) URL in an HTML `<a href>` or Markdown `[text](url)` cell. */
function cellUrl(cell: string): string | null {
  const href = /href\s*=\s*(?:"(https?:\/\/[^"]+)"|'(https?:\/\/[^']+)')/i.exec(cell);
  const rawHtml = href?.[1] ?? href?.[2];
  if (rawHtml !== undefined) return decodeEntities(rawHtml).trim();
  const md = /\]\((https?:\/\/[^)\s]+)\)/i.exec(cell);
  if (md?.[1] !== undefined) return decodeEntities(md[1]).trim();
  return null;
}

/** Splits a Markdown pipe table row into trimmed cells. */
function splitRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isSeparatorRow(cells: readonly string[]): boolean {
  return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell));
}

interface ColumnMap {
  company: number;
  position: number;
  location: number;
  posting: number;
  age: number;
}

function detectColumns(headerCells: readonly string[]): ColumnMap | null {
  const lower = headerCells.map((c) => stripCellMarkup(c).toLowerCase());
  const find = (...names: string[]): number =>
    lower.findIndex((col) => names.some((n) => col.includes(n)));
  const company = find("company", "organization", "organisation", "employer");
  const position = find("position", "role", "title", "program", "name");
  const location = find("location", "city", "country", "where");
  const posting = find("posting", "application", "apply", "link", "url");
  const age = find("age", "posted", "date");
  if (position === -1 || (posting === -1 && company === -1)) return null;
  return { company, position, location, posting, age };
}

/**
 * Parses curated GitHub Markdown internship/opportunity tables (e.g. SpeedyApply, SimplifyJobs).
 * Skips closed rows (`🔒`), inherits `↳` company names, and extracts clean listing text.
 */
export function parseGithubList(markdown: string): ParsedTableRow[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const rows: ParsedTableRow[] = [];
  const seenUrls = new Set<string>();
  let columns: ColumnMap | null = null;
  let lastCompany = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]?.trim() ?? "";
    if (!line.startsWith("|")) {
      columns = null;
      lastCompany = "";
      continue;
    }
    const cells = splitRow(line);
    if (isSeparatorRow(cells)) continue;

    // Check if the next line is a separator row -> this line is a table header.
    const nextLine = lines[i + 1]?.trim() ?? "";
    if (nextLine.startsWith("|") && isSeparatorRow(splitRow(nextLine))) {
      columns = detectColumns(cells);
      lastCompany = "";
      continue;
    }

    if (columns === null) continue;

    const rawCompany = columns.company >= 0 ? (cells[columns.company] ?? "") : "";
    const companyText = stripCellMarkup(rawCompany);
    const company = companyText === "" || companyText === "↳" ? lastCompany : companyText;
    // Track company even across closed rows so a following `↳` row inherits the right employer.
    if (company !== "") lastCompany = company;

    // Closed listing marker used across GitHub internship lists.
    if (line.includes("🔒")) continue;

    const rawPosition = cells[columns.position] ?? "";
    const rawLocation = columns.location >= 0 ? (cells[columns.location] ?? "") : "";
    const rawPosting = columns.posting >= 0 ? (cells[columns.posting] ?? "") : "";
    const rawAge = columns.age >= 0 ? (cells[columns.age] ?? "") : "";

    const position = stripCellMarkup(rawPosition);
    const location = stripCellMarkup(rawLocation);
    const age = stripCellMarkup(rawAge) || null;
    const url = cellUrl(rawPosting) ?? cellUrl(rawPosition);

    if (position === "" || url === null) continue;
    if (seenUrls.has(url)) continue;
    seenUrls.add(url);

    rows.push({ company, position, location, url, age });
  }

  return rows;
}

/**
 * Curated Markdown opportunity list on GitHub (`kind: github-list`): reads raw Markdown directly
 * with 0 Firecrawl calls, optionally filters by `locationPattern`, and populates rich `listingText`
 * so extraction works even when job boards block automated scraping.
 */
export class GithubListSource implements Source {
  readonly name: string;

  private readonly http: Http;
  private readonly config: GithubListConfig;
  private readonly locationRe: RegExp | null;
  private readonly priorityRe: RegExp | null;
  private readonly maxItems: number;

  constructor(http: Http, config: GithubListConfig) {
    this.http = http;
    this.config = config;
    this.name = feedName("github-list", config);
    this.locationRe =
      config.locationPattern === undefined ? null : new RegExp(config.locationPattern, "i");
    this.priorityRe = priorityRegExp(config.priorityPattern);
    this.maxItems = config.maxItems ?? DEFAULT_MAX_ITEMS;
  }

  async fetch(): Promise<SourceResult> {
    const markdown = await fetchFeed(this.http, this.config.url);
    const allRows = parseGithubList(markdown);
    if (allRows.length === 0) throw new Error("no rows parsed from github-list table");

    const matching =
      this.locationRe === null
        ? allRows
        : allRows.filter((row) => this.locationRe?.test(row.location) ?? true);

    const warnings: string[] = [];
    if (matching.length > this.maxItems) {
      warnings.push(
        `${this.name}: kept the first ${String(this.maxItems)} of ${String(matching.length)} matching rows`,
      );
    }

    const items: SourceItem[] = priorityFirst(
      matching,
      this.priorityRe,
      (row) => row.location,
      this.maxItems,
    ).map((row) => {
      const title =
        row.company !== "" && !row.position.toLowerCase().includes(row.company.toLowerCase())
          ? `${row.company} — ${row.position}`
          : row.position;
      const listingLines = [
        `Opportunity: ${title}`,
        row.company !== "" ? `Company / Organiser: ${row.company}` : "",
        `Role: ${row.position}`,
        row.location !== "" ? `Location: ${row.location}` : "",
        row.age !== null ? `Posted: ${row.age} ago` : "",
        `Application URL: ${row.url}`,
      ].filter((line) => line !== "");

      return {
        source: "github-list",
        sourceId: row.url,
        url: row.url,
        title,
        organiser: row.company !== "" ? row.company : null,
        type: guessType(title) ?? this.config.type ?? "internship",
        startDate: null,
        endDate: null,
        locationText: row.location,
        isOnline: ONLINE_RE.test(row.location),
        accessType: "application",
        registerUrl: row.url,
        prizes: null,
        tags: [],
        unverifiedFields: ["dates", "access"],
        listingText: listingLines.join("\n"),
      };
    });

    return { items, warnings };
  }
}
