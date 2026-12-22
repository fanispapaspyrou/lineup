import { createHash } from "node:crypto";
import { z } from "zod";
import type { Store } from "../store/store.js";
import { HttpError, type Http } from "./http.js";

/**
 * Firecrawl (firecrawl.dev) renders a page in a real browser from its own network. Used only for
 * pages that refuse us (401/403/429) and for `page` sources marked `render: true` (JavaScript-built
 * listings). Every page counts against a monthly and a per-run cap (config/sources.yaml `limits`).
 */
export interface Scraper {
  /** The rendered page's HTML. */
  scrapeHtml(url: string): Promise<string>;
}

export const FIRECRAWL_SCRAPE_URL = "https://api.firecrawl.dev/v2/scrape";

const responseSchema = z.object({
  success: z.boolean(),
  data: z
    .object({
      rawHtml: z.string(),
      // The target site's own answer: Firecrawl reports success even for a block or 404 page.
      metadata: z.object({ statusCode: z.number().optional() }).optional(),
    })
    .optional(),
  error: z.string().optional(),
});

export class FirecrawlScraper implements Scraper {
  private readonly apiKey: string;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(
    apiKey: string,
    fetchFn: typeof fetch = fetch,
    // 25 s × the per-run cap (15) stays well inside the workflow's 20-minute job timeout.
    timeoutMs = 25_000,
  ) {
    this.apiKey = apiKey;
    this.fetchFn = fetchFn;
    this.timeoutMs = timeoutMs;
  }

  async scrapeHtml(url: string): Promise<string> {
    const fetchFn = this.fetchFn; // plain call: Workers reject `fetch` invoked with another `this` ("Illegal invocation")
    const response = await fetchFn(FIRECRAWL_SCRAPE_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ url, formats: ["rawHtml"], onlyMainContent: false }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    // Errors name the status only: the request carries the API key.
    if (!response.ok) throw new Error(`Firecrawl HTTP ${String(response.status)}`);
    const parsed = responseSchema.safeParse(await response.json());
    if (!parsed.success) throw new Error("Firecrawl: unexpected response shape");
    if (!parsed.data.success || parsed.data.data === undefined) {
      throw new Error(`Firecrawl: ${parsed.data.error ?? "no page returned"}`.slice(0, 200));
    }
    const status = parsed.data.data.metadata?.statusCode;
    if (status !== undefined && (status < 200 || status > 299)) {
      throw new HttpError(`Firecrawl: the site answered HTTP ${String(status)}`, status);
    }
    return parsed.data.data.rawHtml;
  }
}

export interface ScrapeLimits {
  perMonth: number;
  perRun: number;
  /** Optional per-user daily cap (add-by-link) so one account cannot drain the monthly pool. */
  perUserDay?: { userId: string; limit: number };
}

/** Settings key holding the month's page count, e.g. `firecrawl-pages:2026-12`. */
export function monthKey(now: Date): string {
  return `firecrawl-pages:${now.toISOString().slice(0, 7)}`;
}

/** Settings key holding one user's daily add-by-link Firecrawl count. */
export function userDayKey(userId: string, now: Date): string {
  return `firecrawl-user:${userId}:${now.toISOString().slice(0, 10)}`;
}

/**
 * Counts Firecrawl pages per month (in the shared DB, so every run and month boundary agrees) and
 * per run. A page is counted before it is requested: a failed scrape may still have been billed.
 * Runs never overlap (the workflow's concurrency group), so read-then-write is enough here.
 */
export class ScrapeBudget {
  private usedThisRun = 0;
  private rescued = 0;
  private failed = 0;
  /** Why a page was refused, if one was. */
  capReached: "month" | "run" | "user" | null = null;
  monthCount: number | null = null;

  private readonly store: Pick<Store, "getSetting" | "saveSetting" | "takeFirecrawlQuota">;
  private readonly limits: ScrapeLimits;
  private readonly now: () => Date;

  constructor(
    store: Pick<Store, "getSetting" | "saveSetting" | "takeFirecrawlQuota">,
    limits: ScrapeLimits,
    now: () => Date,
  ) {
    this.store = store;
    this.limits = limits;
    this.now = now;
  }

  async take(): Promise<boolean> {
    if (this.usedThisRun >= this.limits.perRun) {
      this.capReached ??= "run";
      return false;
    }
    const now = this.now();
    const key = monthKey(now);
    const perUser = this.limits.perUserDay;
    if (this.store.takeFirecrawlQuota !== undefined) {
      const result = await this.store.takeFirecrawlQuota(
        key,
        this.limits.perMonth,
        now,
        perUser === undefined
          ? undefined
          : { key: userDayKey(perUser.userId, now), limit: perUser.limit },
      );
      this.monthCount = result.monthCount;
      if (!result.allowed) {
        this.capReached = result.cap;
        return false;
      }
      this.usedThisRun++;
      return true;
    }
    let uKey: string | null = null;
    let userCount = 0;
    if (perUser !== undefined) {
      uKey = userDayKey(perUser.userId, now);
      const storedUser = Number(await this.store.getSetting(uKey));
      userCount = Number.isFinite(storedUser) ? storedUser : 0;
      if (userCount >= perUser.limit) {
        this.capReached = "user";
        return false;
      }
    }
    const stored = Number(await this.store.getSetting(key));
    const count = Number.isFinite(stored) ? stored : 0;
    if (count >= this.limits.perMonth) {
      this.capReached = "month";
      this.monthCount = count;
      return false;
    }
    if (uKey !== null) await this.store.saveSetting(uKey, String(userCount + 1), now);
    await this.store.saveSetting(key, String(count + 1), now);
    this.monthCount = count + 1;
    this.usedThisRun++;
    return true;
  }

  /** Settings key marking a URL Firecrawl could not read, so it is not paid for again. */
  private failedKey(url: string): string {
    return `firecrawl-failed:${createHash("sha256").update(url).digest("hex").slice(0, 32)}`;
  }

  async hasFailed(url: string): Promise<boolean> {
    return (await this.store.getSetting(this.failedKey(url))) !== null;
  }

  async markFailed(url: string): Promise<void> {
    await this.store.saveSetting(this.failedKey(url), "1", this.now());
  }

  /** A budget read or write that failed (DB down): noted, and Firecrawl is skipped. */
  storeError: string | null = null;

  record(ok: boolean): void {
    if (ok) this.rescued++;
    else this.failed++;
  }

  /** Lines for the run's notes (empty when Firecrawl was not used). */
  notes(): string[] {
    const notes: string[] = [];
    if (this.usedThisRun > 0) {
      notes.push(
        `Firecrawl: ${String(this.usedThisRun)} pages (${String(this.rescued)} read, ${String(this.failed)} failed); ${String(this.monthCount ?? 0)}/${String(this.limits.perMonth)} this month`,
      );
    }
    if (this.capReached === "run") {
      notes.push(`Firecrawl: per-run cap of ${String(this.limits.perRun)} pages reached`);
    }
    if (this.capReached === "month") {
      notes.push(`Firecrawl: monthly cap of ${String(this.limits.perMonth)} pages reached`);
    }
    if (this.storeError !== null)
      notes.push(`Firecrawl skipped: budget store failed: ${this.storeError}`);
    return notes;
  }
}

/** Statuses that mean "this site refuses automated fetches", where a rendered fetch may get through. */
const FALLBACK_STATUSES = new Set([401, 403, 429]);

/** Renders a page through Firecrawl (for listings built by JavaScript), within the budget. */
export interface Renderer {
  render(url: string): Promise<string>;
}

/**
 * For event pages only (never feeds: a feed URL can hold a secret token, and a browser render of
 * XML or ICS is not the feed). Plain fetch first; a page that refuses us is fetched again through
 * Firecrawl while the budget lasts, once per URL: a URL Firecrawl could not read is remembered and
 * not paid for again. If Firecrawl fails, the original HttpError (same status) is thrown with the
 * reason appended, so callers keep their blocked-page handling (e.g. Devpost listing text).
 */
export class FirecrawlFallbackHttp implements Http, Renderer {
  private readonly inner: Http;
  private readonly scraper: Scraper;
  readonly budget: ScrapeBudget;

  /** False for add-by-link: a failed scrape there is retried ("Try again"), never remembered. */
  private readonly rememberFailures: boolean;

  constructor(
    inner: Http,
    scraper: Scraper,
    budget: ScrapeBudget,
    { rememberFailures = true }: { rememberFailures?: boolean } = {},
  ) {
    this.inner = inner;
    this.scraper = scraper;
    this.budget = budget;
    this.rememberFailures = rememberFailures;
  }

  getJson(url: string): Promise<unknown> {
    return this.inner.getJson(url);
  }

  async getText(url: string): Promise<string> {
    try {
      return await this.inner.getText(url);
    } catch (error) {
      if (!(error instanceof HttpError) || !FALLBACK_STATUSES.has(error.status)) throw error;
      // A DB failure here must not hide the 403 from the caller's blocked-page handling.
      try {
        if (this.rememberFailures && (await this.budget.hasFailed(url))) throw error;
        if (!(await this.budget.take())) throw error;
      } catch (budgetError) {
        if (budgetError !== error) {
          this.budget.storeError ??=
            budgetError instanceof Error ? budgetError.message : String(budgetError);
        }
        throw error;
      }
      try {
        const html = await this.scraper.scrapeHtml(url);
        this.budget.record(true);
        return html;
      } catch (scrapeError) {
        this.budget.record(false);
        if (this.rememberFailures) await this.budget.markFailed(url).catch(() => undefined);
        const reason = scrapeError instanceof Error ? scrapeError.message : String(scrapeError);
        throw new HttpError(
          `${error.message}; Firecrawl fallback failed: ${reason}`,
          // Seen from Firecrawl's network, the site says the page was removed: it isn't just blocked.
          scrapeError instanceof HttpError && scrapeError.status === 410 ? 410 : error.status,
          {
            cause: scrapeError,
          },
        );
      }
    }
  }

  async render(url: string): Promise<string> {
    if (!(await this.budget.take())) {
      throw new Error(`Firecrawl ${this.budget.capReached ?? "page"} cap reached`);
    }
    try {
      const html = await this.scraper.scrapeHtml(url);
      this.budget.record(true);
      return html;
    } catch (error) {
      this.budget.record(false);
      throw error;
    }
  }
}

/** Replay and tests: serves recorded HTML by URL, never the network. */
export class FakeScraper implements Scraper {
  readonly requested: string[] = [];
  private readonly pages: Record<string, string>;

  constructor(pages: Record<string, string>) {
    this.pages = pages;
  }
  scrapeHtml(url: string): Promise<string> {
    this.requested.push(url);
    const body = this.pages[url];
    return body === undefined
      ? Promise.reject(new Error(`Firecrawl: no recorded page for ${url}`))
      : Promise.resolve(body);
  }
}
