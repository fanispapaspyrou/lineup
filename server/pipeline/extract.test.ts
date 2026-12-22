import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LlmBudget, monthStart } from "./enrich.js";
import {
  cleanTags,
  decideStatus,
  ENUM_SUPPORT,
  evidenceMatchesDate,
  hybridNeedsPresence,
  linkIsTrusted,
  numbersSupported,
  parseExtraction,
  parseLocal,
  prizeCash,
  validateExtraction as validateAt,
  worthEscalating,
  type Extraction,
  checkedSummary,
  dateQuoteVerdict,
  undatedClosesAt,
  MAX_SUMMARY_CHARS,
} from "./extract.js";
import { costUsd, HAIKU, SONNET, worstCaseCostUsd } from "./llm.js";
import { normalizeItem } from "./normalize.js";
import { decodeEntities, listingPage, MAX_PAGE_CHARS, readPage, type Page } from "./page.js";
import { NO_DETAILS, type SourceItem, type StoredEvent } from "./types.js";

const now = new Date("2026-12-01T09:00:00Z");

/** Checks an extraction as of `at`: the suite's `now` (1 December 2026) unless a test says. */
const validateExtraction = (raw: Extraction, ev: StoredEvent, page: Page, at: Date = now) =>
  validateAt(raw, ev, page, at);

const item: SourceItem = {
  source: "devpost",
  sourceId: "1",
  url: "https://hack.devpost.com/",
  title: "AI Hackathon",
  organiser: "Org",
  type: "hackathon",
  startDate: "2026-12-10",
  endDate: "2026-12-12",
  locationText: "Online",
  isOnline: true,
  accessType: "open",
  registerUrl: "https://hack.devpost.com/",
  prizes: null,
  tags: [],
  unverifiedFields: ["access"],
};
const event: StoredEvent = {
  ...normalizeItem(item),
  ...NO_DETAILS,
  id: 1,
  status: "pending_extraction",
  origin: "scout",
  addedBy: null,
};

const PAGE_HTML = `<html><body>
<h1>AI Hackathon</h1>
<p>Runs 10 December 2026, 10:00 to 12 December 2026, 18:00 (Athens time, Europe/Athens).</p>
<p>Anyone can join &amp; register for free. <a href="https://forms.example.org/x">Sign up</a></p>
<p>Apply by 5 December 2026.</p>
<p>Selected teams hear back on 7 December 2026.</p>
</body></html>`;
const page = readPage("https://hack.devpost.com/", PAGE_HTML);

const none = { value: null, evidence: null, confidence: "high" as const };
function extraction(overrides: Partial<Extraction> = {}): Extraction {
  return {
    organiser: none,
    start: {
      value: "2026-12-10T10:00",
      evidence: "Runs 10 December 2026, 10:00",
      confidence: "high",
    },
    end: { value: "2026-12-12T18:00", evidence: "12 December 2026, 18:00", confidence: "high" },
    timezone: {
      value: "Europe/Athens",
      evidence: "Athens time, Europe/Athens",
      confidence: "high",
    },
    location: none,
    city: none,
    country: none,
    attendance: none,
    access: { value: "open", evidence: "Anyone can join & register for free.", confidence: "high" },
    participation: none,
    skill_level: none,
    selectivity: none,
    expected_size: none,
    perks: none,
    payoff: none,
    hands_on: none,
    register_url: { value: "https://forms.example.org/x", evidence: "Sign up", confidence: "high" },
    register_steps: none,
    apply_deadline: none,
    results_date: none,
    cost: { value: "Free", evidence: "register for free", confidence: "medium" },
    travel_support: none,
    prizes: none,
    eligibility: none,
    is_tech_event: { value: true, evidence: "AI Hackathon", confidence: "high" },
    summary: "A weekend AI hackathon.",
    tags: ["AI", "machine learning"],
    ...overrides,
  };
}

describe("readPage", () => {
  it("keeps visible text and JSON-LD, drops scripts and styles, resolves links", () => {
    const read = readPage(
      "https://e.com/a/",
      `<script>evil()</script><style>p{}</style><p>Hello&nbsp;&amp; welcome</p>
       <script type="application/ld+json">{"startDate":"2027-01-01T10:00+02:00"}</script>
       <a href="../b">B</a><a href='mailto:x@y.z'>mail</a>`,
    );
    expect(read.text).toContain("Hello & welcome");
    expect(read.text).toContain('Structured data:\n{"startDate":"2027-01-01T10:00+02:00"}');
    expect(read.text).not.toContain("evil");
    expect([...read.links]).toEqual(["https://e.com/b"]);
    expect(read.truncated).toBe(false);
  });

  it("caps long pages and says so", () => {
    const read = readPage("https://e.com/", `<p>${"word ".repeat(20_000)}</p>`);
    expect(read.text).toHaveLength(MAX_PAGE_CHARS);
    expect(read.truncated).toBe(true);
  });

  it("decodes numeric entities and leaves unknown ones", () => {
    expect(decodeEntities("&#8364;5 &#x20AC;5 &bogus;")).toBe("€5 €5 &bogus;");
  });
});

describe("parseExtraction / parseLocal", () => {
  it("rejects output that doesn't match the schema", () => {
    expect(parseExtraction("not json")).toBeNull();
    expect(parseExtraction(JSON.stringify({ summary: "x", tags: [] }))).toBeNull();
    const wire = {
      ...extraction(),
      payoff: { value: -1, evidence: "", confidence: "high" },
      hands_on: { value: -1, evidence: "", confidence: "high" },
    };
    expect(parseExtraction(JSON.stringify(wire))).toEqual(extraction());
    // An out-of-range rating drops only that rating, never the whole extraction.
    const outOfRange = {
      ...extraction(),
      payoff: { value: 4, evidence: "x", confidence: "high" },
      hands_on: { value: -2, evidence: "", confidence: "high" },
    };
    expect(parseExtraction(JSON.stringify(outOfRange))).toEqual(extraction());
  });

  it.each([
    ["2026-12-10", { date: "2026-12-10", time: null }],
    ["2026-12-10T09:30", { date: "2026-12-10", time: "09:30:00" }],
    ["2026-02-30", null],
    ["2026-12-10T24:00", null],
    ["10 Dec 2026", null],
  ])("parseLocal(%s)", (input, expected) => {
    expect(parseLocal(input)).toEqual(expected);
  });
});

describe("validateExtraction", () => {
  it("uses verified page facts and clears the listing's flags", () => {
    const { update, weak, isTech } = validateExtraction(extraction(), event, page);
    expect(weak).toEqual([]);
    expect(isTech).toBe(true);
    expect(update).toMatchObject({
      startsAt: "2026-12-10T08:00:00.000Z",
      endsAt: "2026-12-12T16:00:00.000Z",
      timezone: "Europe/Athens",
      accessType: "open",
      registerUrl: "https://forms.example.org/x",
      cost: "Free",
      summary: "A weekend AI hackathon.",
      tags: ["ai", "machine learning"],
      unverifiedFields: [],
    });
  });

  it("keeps and flags values whose quote is not on the page, without a paid re-check", () => {
    const unconfirmed = extraction({
      start: { value: "2026-12-11T10:00", evidence: "Starts 11 December", confidence: "high" },
      cost: { value: "€50", evidence: "Tickets cost €50", confidence: "high" },
    });
    const { update, weak } = validateExtraction(unconfirmed, event, page);
    // A better model would give the same answer: not weak.
    expect(weak).toEqual([]);
    // An unconfirmed page date doesn't replace the date the source listed; it stays flagged.
    expect(update.startsAt).toBe(event.startsAt);
    // Cost restricts the score: kept, and flagged for the card.
    expect(update.cost).toBe("€50");
    expect(update.unverifiedFields).toEqual(expect.arrayContaining(["dates", "time", "cost"]));

    // With no listed date, the unconfirmed page date is used (flagged) rather than none at all.
    const undated = validateExtraction(
      unconfirmed,
      { ...event, startsAt: null, endsAt: null },
      page,
    ).update;
    // Keep Dec 11 in Athens as date-only. No quote supports the claimed 10:00 clock.
    expect(undated.startsAt).toBe("2026-12-10T22:00:00.000Z");
    expect(undated.unverifiedFields).toContain("time");
    expect(undated.unverifiedFields).toContain("dates");
  });

  it.each([
    ["18:00–21:00", "11:00", "12:00", false],
    ["18:00–21:00", "18:00", "21:00", true],
    ["18:00-21:00", "18:00", "21:00", true],
    ["6:00 PM to 9:00 PM", "18:00", "21:00", true],
    ["6:00-9:00 PM", "18:00", "21:00", true],
    ["6:00–9:00 PM", "06:00", "21:00", false],
    ["6:00 PM to 9:00 PM", "06:00", "09:00", false],
    ["18:00:00+02:00", "02:00", "02:00", false],
    ["", "11:00", "12:00", false],
  ])("checks clock evidence %s for %s to %s", (clock, from, to, verified) => {
    const evidence = "December 15, 2026 " + clock;
    const at = (time: string) => ({
      value: "2026-12-15T" + time,
      evidence,
      confidence: "high" as const,
    });
    const { update } = validateExtraction(
      extraction({ start: at(from), end: at(to), timezone: none }),
      { ...event, startsAt: null, endsAt: null },
      readPage(item.url, evidence),
    );
    expect(update.unverifiedFields.includes("time")).toBe(!verified);
    expect(update.startsAt).toBe(
      verified ? "2026-12-15T18:00:00.000Z" : "2026-12-15T00:00:00.000Z",
    );
  });

  it("cannot verify a morning time by cutting PM off a quote", () => {
    const evidence = "December 15, 2026 6:00";
    const { update } = validateExtraction(
      extraction({
        start: { value: "2026-12-15T06:00", evidence, confidence: "high" },
        end: none,
        timezone: none,
      }),
      { ...event, startsAt: null, endsAt: null },
      readPage(item.url, evidence + " PM"),
    );
    expect(update.startsAt).toBe("2026-12-15T00:00:00.000Z");
    expect(update.unverifiedFields).toContain("time");
  });

  it("keeps a calendar's exact schedule through extraction and subsequent revalidation", () => {
    const schedule = {
      startsAt: "2026-12-15T16:00:00.000Z",
      endsAt: "2026-12-15T19:00:00.000Z",
      timezone: "Europe/Athens",
    };
    const listed = {
      ...event,
      ...normalizeItem({
        ...item,
        source: "ics",
        schedule,
        startDate: "2026-12-15",
        endDate: "2026-12-15",
      }),
    };
    const first = validateExtraction(extraction(), listed, page);
    const second = validateExtraction(
      extraction({ start: none, end: none }),
      { ...listed, ...first.update },
      page,
    );
    for (const result of [first, second]) {
      expect(result.update).toMatchObject(schedule);
      expect(result.update.unverifiedFields).not.toContain("time");
      expect(result.weak).not.toContain("dates");
    }
  });

  it("keeps a structured start, verifies the display zone independently and retains multi-day ends", () => {
    const schedule = { startsAt: "2026-12-10T08:00:00.000Z", timezone: "UTC", assumedZone: true };
    const listed = { ...event, ...normalizeItem({ ...item, source: "luma", schedule }) };
    expect(listed.unverifiedFields).toContain("timezone");
    const fallback = validateExtraction(extraction({ timezone: none }), listed, page).update;
    expect(fallback.unverifiedFields).toContain("timezone");
    const answer = extraction({
      end: { value: "2026-12-12", evidence: "12 December 2026", confidence: "high" },
    });
    const { update } = validateExtraction(answer, listed, page);
    expect(update).toMatchObject({
      startsAt: schedule.startsAt,
      endsAt: "2026-12-12T21:59:59.000Z",
      timezone: "Europe/Athens",
    });
    expect(update.unverifiedFields).toContain("time");
    expect(update.unverifiedFields).not.toContain("timezone");
  });

  it("drops (and re-checks) values that are low confidence, unquoted or invented", () => {
    const { update, weak } = validateExtraction(
      extraction({
        start: { value: "2026-12-11T10:00", evidence: null, confidence: "high" },
        cost: { value: "€500", evidence: "Tickets cost €500", confidence: "high" },
        eligibility: { value: "Students", evidence: "Students only", confidence: "low" },
      }),
      { ...event, startsAt: null, endsAt: null },
      page,
    );
    expect(weak).toEqual(["dates"]);
    expect(update).toMatchObject({ startsAt: null, cost: null, eligibility: null });
    // Nothing shown, so nothing to flag but the missing dates.
    expect(update.unverifiedFields).toContain("dates");
    expect(update.unverifiedFields).not.toContain("cost");
  });

  it("rejects a date whose quote names a different day or year", () => {
    const wrongDay = validateExtraction(
      extraction({
        start: {
          value: "2026-12-09T10:00",
          evidence: "Runs 10 December 2026, 10:00",
          confidence: "high",
        },
      }),
      event,
      page,
    );
    expect(wrongDay.weak).toContain("dates");
    const wrongYear = validateExtraction(
      extraction({
        start: {
          value: "2027-12-10T10:00",
          evidence: "Runs 10 December 2026, 10:00",
          confidence: "high",
        },
      }),
      event,
      page,
    );
    expect(wrongYear.weak).toContain("dates");
  });

  it("accepts Greek ordinal day forms like 1η Νοεμβρίου and dates followed by a clock time", () => {
    expect(
      evidenceMatchesDate("Tech and the City AUEB 2022, Τρίτη 1η Νοεμβρίου, 17:30", "2022-11-01"),
    ).toBe(true);
    expect(evidenceMatchesDate("Έναρξη 1ης Ιουνίου 2027", "2027-06-01")).toBe(true);
    expect(evidenceMatchesDate("12 December, 18:00", "2026-12-12")).toBe(true);
    expect(evidenceMatchesDate("12 December, 18:00:00", "2026-12-12")).toBe(true);
    expect(evidenceMatchesDate("15 Μαρτίου, 2ος όροφος", "2026-03-15")).toBe(true);
    expect(evidenceMatchesDate("15 Μαρτίου, 2ος όροφος", "2026-03-02")).toBe(false);
  });

  it("treats low confidence as unverified, even with a good quote", () => {
    const { update, weak } = validateExtraction(
      extraction({
        access: { value: "application", evidence: "Anyone can join", confidence: "low" },
      }),
      event,
      page,
    );
    expect(weak).toEqual(["access"]);
    expect(update.accessType).toBe("open"); // listing value kept
    expect(update.unverifiedFields).toContain("access");
  });

  it("flags times without a stated zone, and an end date the page doesn't give", () => {
    const { update } = validateExtraction(extraction({ timezone: none, end: none }), event, page);
    expect(update.timezone).toBe("UTC"); // online, no scouted city: UTC
    expect(update.unverifiedFields).toEqual(expect.arrayContaining(["timezone", "end date"]));
  });

  it("requires deadline and results date for application events", () => {
    const application = extraction({
      access: { value: "application", evidence: "Apply by 5 December 2026", confidence: "high" },
    });
    // A missing deadline is worth a look on the page; a missing results date shows nothing to check.
    const missing = validateExtraction(application, event, page).update.unverifiedFields;
    expect(missing).toContain("deadline");
    expect(missing).not.toContain("results date");
    const full = validateExtraction(
      {
        ...application,
        apply_deadline: {
          value: "2026-12-05",
          evidence: "Apply by 5 December 2026",
          confidence: "high",
        },
        results_date: {
          value: "2026-12-07",
          evidence: "hear back on 7 December 2026",
          confidence: "high",
        },
      },
      event,
      page,
    ).update;
    expect(full.applyDeadline).toBe("2026-12-05T21:59:59.000Z"); // end of that day, Athens
    expect(full.resultsDate).toBe("2026-12-06T22:00:00.000Z");
    expect(full.unverifiedFields).toEqual([]);
  });

  it("trusts only the exact links of listing data, not other paths on the host", () => {
    const listing = listingPage(
      "https://hack.devpost.com/",
      "Hackathon: Hack\nHackathon page: https://hack.devpost.com/",
    );
    expect(listing).toMatchObject({
      kind: "listing",
      cacheKey: "https://hack.devpost.com/#listing",
    });
    expect(linkIsTrusted("https://hack.devpost.com/", listing)).toBe(true);
    expect(linkIsTrusted("https://hack.devpost.com/register", listing)).toBe(false);
  });

  it("refuses links the page doesn't contain on other domains", () => {
    expect(linkIsTrusted("https://forms.example.org/x", page)).toBe(true);
    expect(linkIsTrusted("https://hack.devpost.com/apply", page)).toBe(true); // same host
    // Neighbouring subdomains and public suffixes are not trusted unless linked.
    expect(linkIsTrusted("https://other-hack.devpost.com/register", page)).toBe(false);
    expect(linkIsTrusted("https://evil.example.com/x", page)).toBe(false);
    expect(linkIsTrusted("javascript:alert(1)", page)).toBe(false);
    const { update } = validateExtraction(
      extraction({
        register_url: {
          value: "https://evil.example.com/x",
          evidence: "Sign up",
          confidence: "high",
        },
      }),
      event,
      page,
    );
    expect(update.registerUrl).toBe(event.registerUrl);
    expect(update.unverifiedFields).toContain("register link");
  });

  it("re-reads the location and zones an unstated time in the curated city it names", () => {
    const { update } = validateExtraction(
      extraction({
        attendance: { value: "in_person", evidence: "Runs 10 December 2026", confidence: "medium" },
        city: { value: "Athens", evidence: "Athens time", confidence: "high" },
        country: { value: "Greece", evidence: "AI Hackathon", confidence: "high" },
        timezone: none,
      }),
      event,
      page,
    );
    expect(update).toMatchObject({ isOnline: false, city: "Athens", timezone: "Europe/Athens" });
  });
});

describe("review regressions", () => {
  it.each([
    ["Hacking starts Feb 20, 2027", "2026-02-20", false], // year slip
    ["Starts 2026-11-03", "2026-03-11", false], // ISO order is fixed
    ["March 3 - April 10, 2027", "2027-04-03", false], // other end of the range
    ["March 3 - April 10, 2027", "2027-04-10", true],
    ["Doors open 10.30, Main stage", "2026-10-30", false], // a time, not a date
    ["3/15/2027", "2027-03-03", false],
    ["20/02/2027", "2027-02-20", true],
    ["February 20 - 22, 2027", "2027-02-22", true],
    ["12 December 2026, 18:00", "2026-12-12", true],
  ])("evidenceMatchesDate(%s, %s) → %s", (quote, date, expected) => {
    expect(evidenceMatchesDate(quote, date)).toBe(expected);
  });

  it("re-reads a kept listing end in the page's zone", () => {
    const abroad: StoredEvent = {
      ...event,
      timezone: "UTC",
      endsAt: "2026-12-12T23:59:59.000Z",
    };
    const { update } = validateExtraction(
      extraction({
        end: none,
        timezone: {
          value: "Asia/Tokyo",
          evidence: "Athens time, Europe/Athens",
          confidence: "high",
        },
      }),
      abroad,
      page,
    );
    expect(update.timezone).toBe("Asia/Tokyo");
    expect(update.endsAt).toBe("2026-12-12T14:59:59.000Z"); // 12 Dec 23:59:59 in Tokyo
  });

  it.each([
    ["Teams may register until March 3, 2027", "2027-03-03"],
    ["Startup marketing day: March 12, 2027", "2027-03-12"],
    ["Junior track opens 3 March 2027", "2027-03-03"],
  ])("ignores words that only look like months: %s", (quote, date) => {
    expect(evidenceMatchesDate(quote, date)).toBe(true);
  });

  it("keeps a zone the source stated when the page gives none", () => {
    const luma: StoredEvent = {
      ...event,
      timezone: "America/New_York",
      unverifiedFields: ["time"],
    };
    const { update } = validateExtraction(extraction({ timezone: none }), luma, page);
    expect(update.timezone).toBe("America/New_York");
    expect(update.unverifiedFields).not.toContain("timezone");
  });

  it("accepts a cross-year range quote and rejects a quote for another month", () => {
    expect(evidenceMatchesDate("Dec 10 - Jan 15, 2027", "2026-12-10")).toBe(true);
    expect(evidenceMatchesDate("Dec 10 - Jan 15, 2027", "2027-01-15")).toBe(true);
    expect(evidenceMatchesDate("10 December 2026", "2026-03-10")).toBe(false);
    expect(evidenceMatchesDate("Round 1 starts in March", "2027-03-01")).toBe(false);
    expect(evidenceMatchesDate("2027-02-20T09:00+02:00", "2027-02-20")).toBe(true);
    expect(evidenceMatchesDate("20 Φεβρουαρίου 2027", "2027-02-20")).toBe(true);
  });

  it("does not verify access from a vague one-word quote, but keeps it flagged", () => {
    const { update, weak } = validateExtraction(
      extraction({ access: { value: "open", evidence: "join", confidence: "high" } }),
      { ...event, accessType: null },
      page,
    );
    expect(weak).toEqual([]);
    expect(update.accessType).toBe("open");
    expect(update.unverifiedFields).toContain("access");
  });

  it("verifies access from a short quote in the value's own words (Devpost's 'Public')", () => {
    const devpost = readPage(
      "https://hack.devpost.com/",
      "<p>Online</p><p>Public</p><p>$ 30,000 in cash</p><p>Invite only</p><p>Apply</p>",
    );
    const access = (value: "open" | "application" | "invite", evidence: string) =>
      validateExtraction(
        extraction({ access: { value, evidence, confidence: "high" } }),
        { ...event, accessType: null },
        devpost,
      ).update;
    expect(access("open", "Public")).toMatchObject({ accessType: "open" });
    expect(access("open", "Public").unverifiedFields).not.toContain("access");
    expect(access("invite", "Invite only").unverifiedFields).not.toContain("access");
    expect(access("application", "Apply").unverifiedFields).not.toContain("access");
    // A quote stating another value is a contradiction: dropped and re-checked.
    const contradicted = validateExtraction(
      extraction({ access: { value: "open", evidence: "Apply", confidence: "high" } }),
      { ...event, accessType: null },
      devpost,
    );
    expect(contradicted.update.accessType).toBeNull();
    expect(contradicted.weak).toEqual(["access"]);
  });

  it("keeps the location flag when attendance is unclear, even if the place is verified", () => {
    const { update } = validateExtraction(
      extraction({
        attendance: { value: "in_person", evidence: "Runs 10 December 2026", confidence: "low" },
        location: { value: "Athens", evidence: "Athens time", confidence: "high" },
      }),
      event,
      page,
    );
    expect(update.isOnline).toBe(true);
    expect(update.unverifiedFields).toContain("location");
  });

  it("keeps the listing's end date when the page's end is unclear", () => {
    const { update } = validateExtraction(extraction({ end: none }), event, page);
    expect(update.startsAt).toBe("2026-12-10T08:00:00.000Z");
    // 12 Dec from the listing (not 10 Dec), re-read as the end of that day in the page's zone.
    expect(update.endsAt).toBe("2026-12-12T21:59:59.000Z");
    expect(update.unverifiedFields).toEqual(expect.arrayContaining(["end date", "time"]));
  });

  it("closes an open event whose registration deadline passed, and shows date-only deadlines as dates", () => {
    const { update } = validateExtraction(
      extraction({
        apply_deadline: {
          value: "2026-12-05",
          evidence: "Apply by 5 December 2026",
          confidence: "high",
        },
      }),
      event,
      page,
    );
    expect(decideStatus(update, true, new Date("2026-12-06T00:00:00Z"))).toBe("closed");
    // Date-only deadlines are stored as the end of that day in the event's zone.
    expect(update.applyDeadline).toBe("2026-12-05T21:59:59.000Z");
  });
});

describe("Devpost submission periods", () => {
  it("keeps the corroborated start when the model copies the closing date", () => {
    const recording = JSON.parse(
      readFileSync("fixtures/answer-key/pages/devpost-hackrise.json", "utf8"),
    ) as { event: StoredEvent; page: { text: string; url: string } };
    const source = readPage(recording.page.url, "<p>" + recording.page.text + "</p>");
    const listing = { ...event, ...recording.event };
    const deadline = {
      value: "2027-01-31",
      evidence: "Deadline: Jan 31, 2027 @ 5:00pm IST",
      confidence: "high" as const,
    };
    const raw = extraction({
      start: deadline,
      end: deadline,
      apply_deadline: deadline,
      timezone: none,
    });
    const { update } = validateExtraction(raw, listing, source);
    expect(update.startsAt).toBe("2026-11-29T00:00:00.000Z");
    expect(update.endsAt).toBe("2027-01-31T23:59:59.000Z");
    expect(update.applyDeadline?.slice(0, 10)).toBe("2027-01-31");
    expect(update.unverifiedFields).toContain("time");
    // A changed single-day event must not be forced back to a stale range.
    const changed = { ...source, text: source.text.replaceAll("2026-11-29", "2027-01-31") };
    expect(validateExtraction(raw, listing, changed).update.startsAt).toBe(
      "2027-01-31T00:00:00.000Z",
    );
  });
});

describe("MLH venue evidence", () => {
  it.each([
    ["deltahacks", "Hamilton"],
    ["sbhacks", "Isla Vista"],
    ["uottahack", "Ottawa"],
  ])("retains the listed city for %s on a sparse page", (slug, city) => {
    const recording = JSON.parse(
      readFileSync("fixtures/answer-key/pages/mlh-" + slug + ".json", "utf8"),
    ) as { event: StoredEvent; page: { text: string; url: string } };
    const source = readPage(recording.page.url, "<p>" + recording.page.text + "</p>");
    const listing = { ...event, ...recording.event };
    expect(validateExtraction(extraction(), listing, source).update.city).toBe(city);
    expect(
      validateExtraction(extraction(), { ...listing, isOnline: true }, source).update.city,
    ).toBeNull();
  });
});

describe("internship evidence", () => {
  it("does not mistake the UNDP living stipend for funded travel", () => {
    const recording = JSON.parse(
      readFileSync("fixtures/answer-key/pages/oppdesk-undp-internship.json", "utf8"),
    ) as { event: StoredEvent; page: { text: string; url: string } };
    const source = readPage(recording.page.url, "<p>" + recording.page.text + "</p>");
    const evidence = "will provide a monthly stipend";
    const raw = extraction({
      payoff: { value: 3, confidence: "high", evidence },
      travel_support: { value: "Monthly stipend", evidence, confidence: "high" },
    });
    expect(validateExtraction(raw, { ...event, ...recording.event }, source).update).toMatchObject({
      payoff: 1,
      travelSupport: null,
      city: "Seoul",
    });
  });
  it("caps a self-funded internship and flags a title-only host city as tentative", () => {
    const title = "UNDP Seoul Policy Centre Internship";
    const text =
      "Monthly stipend for this internship. All other expenses connected with the internship will be borne by the intern.";
    const source = readPage("https://example.org/", "<p>" + title + "</p><p>" + text + "</p>");
    const raw = extraction({ payoff: { value: 3, confidence: "high", evidence: text } });
    const vacancy = {
      ...event,
      title,
      type: "internship" as const,
      isOnline: false,
      locationText: "",
    };
    const { update } = validateExtraction(raw, vacancy, source);
    expect(update).toMatchObject({ payoff: 1, city: "Seoul" });
    expect(update.unverifiedFields).toContain("location");
    expect(validateExtraction(raw, { ...vacancy, isOnline: true }, source).update.city).toBeNull();
    const funded = readPage(
      "https://example.org/",
      "<p>Monthly stipend with housing and travel paid</p>",
    );
    expect(
      validateExtraction(
        extraction({
          payoff: {
            value: 3,
            confidence: "high",
            evidence: "Monthly stipend with housing and travel paid",
          },
        }),
        vacancy,
        funded,
      ).update.payoff,
    ).toBe(3);
  });
});

describe("worthEscalating", () => {
  it("never pays to repair access on a confirmed non-tech listing", () => {
    const result = validateExtraction(extraction(), event, page);
    expect(worthEscalating({ ...result, isTech: false, weak: ["access"] })).toBe(false);
  });
  it("re-checks weak critical fields only", () => {
    // The quote states another day: the model misread the page, so a re-check can help.
    const weakStart = validateExtraction(
      extraction({
        start: { value: "2026-12-11T10:00", evidence: "Runs 10 December 2026", confidence: "high" },
      }),
      event,
      page,
    );
    expect(weakStart.weak).toEqual(["dates"]);
    expect(worthEscalating(weakStart)).toBe(true);
    expect(worthEscalating(validateExtraction(extraction(), event, page))).toBe(false);
    // A quote that just doesn't state the date isn't a misreading: no paid re-check.
    const silent = validateExtraction(
      extraction({
        start: { value: "2026-12-10T10:00", evidence: "Starts on the tenth", confidence: "high" },
      }),
      event,
      page,
    );
    expect(worthEscalating(silent)).toBe(false);
  });

  it("does not escalate weak non-critical fields (location, results date)", () => {
    const { weak } = validateExtraction(
      extraction({
        attendance: { value: "in_person", evidence: "Held in person downtown", confidence: "high" },
        results_date: { value: "2026-12-07", evidence: "results soon", confidence: "high" },
      }),
      event,
      page,
    );
    expect(weak).toEqual([]);
  });
});

describe("tech check, summary and tags", () => {
  it("rejects only a confident, quoted 'not tech'", () => {
    const quoted = validateExtraction(
      extraction({
        is_tech_event: {
          value: false,
          evidence: "Anyone can join & register for free.",
          confidence: "high",
        },
      }),
      event,
      page,
    );
    expect(quoted.isTech).toBe(false);
    const unquoted = validateExtraction(
      extraction({ is_tech_event: { value: false, evidence: "a party", confidence: "high" } }),
      event,
      page,
    );
    expect(unquoted.isTech).toBe(true);
    const unsure = validateExtraction(
      extraction({ is_tech_event: { value: null, evidence: null, confidence: "low" } }),
      event,
      page,
    );
    expect(unsure.isTech).toBe(true);
    expect(unsure.isTechConfirmed).toBe(false);

    // Short verbatim event headings (< 12 chars) still confirm a tech event for add-by-link.
    const shortHeading = validateExtraction(
      extraction({
        is_tech_event: { value: true, evidence: "AI Meetup", confidence: "high" },
      }),
      event,
      { ...page, text: "AI Meetup — May 15 in Athens. Register free." },
    );
    expect(shortHeading.isTechConfirmed).toBe(true);
  });

  it("caps the summary at MAX_SUMMARY_CHARS and drops an empty one", () => {
    const long = validateExtraction(extraction({ summary: "x".repeat(400) }), event, page);
    expect(long.update.summary).toHaveLength(MAX_SUMMARY_CHARS);
    expect(
      validateExtraction(extraction({ summary: "  " }), event, page).update.summary,
    ).toBeNull();
  });

  it("drops a summary with a number the page doesn't state, or with hype, and flags it", () => {
    const invented = validateExtraction(
      extraction({ summary: "An AI hackathon with $50,000 in prizes." }),
      event,
      page,
    );
    expect(invented.update.summary).toBeNull();
    // Nothing is shown, so there is nothing to flag.
    expect(invented.update.unverifiedFields).not.toContain("summary");
    expect(
      validateExtraction(extraction({ summary: "An exciting AI hackathon." }), event, page).update
        .summary,
    ).toBeNull();
    // Numbers on the page (dates here) are fine, whatever separators they use.
    expect(checkedSummary("Runs 10 to 12 December 2026; apply by 5 December.", page.text)).toBe(
      "Runs 10 to 12 December 2026; apply by 5 December.",
    );
    expect(checkedSummary("$25,000 in prizes", "Win $25.000 or more")).toBe("$25,000 in prizes");
    expect(checkedSummary("Don’t miss it", "anything")).toBeNull();
    // Shorthands and small numbers (days, times, ordinals) aren't compared.
    expect(checkedSummary("€10k in prizes, 3rd edition", "Win €10,000. Our third edition.")).toBe(
      "€10k in prizes, 3rd edition",
    );
    expect(checkedSummary("$12,000 in prizes", "Prize pool: $12k")).toBe("$12,000 in prizes");
    // A shorthand amount in the summary is checked as the full number.
    expect(checkedSummary("$50k in prizes", "$5,000 in prizes")).toBeNull();
    // Amounts that look like years are still checked.
    expect(checkedSummary("$2,000 in prizes", "$500 in prizes")).toBeNull();
    expect(checkedSummary("Up to 2000 hackers", "Up to 200 hackers")).toBeNull();
    // Years come from the verified dates, not the summary check.
    expect(checkedSummary("Runs 12 December 2026", "Saturday 12 December")).toBe(
      "Runs 12 December 2026",
    );
    // The event's own name may contain a hype word; the summary may not add one.
    expect(
      checkedSummary("Awesome AI Hackathon is a 2-day build.", "x", "Awesome AI Hackathon"),
    ).toBe("Awesome AI Hackathon is a 2-day build.");
    expect(checkedSummary("An awesome 2-day build.", "x", "Awesome AI Hackathon")).toBeNull();
  });

  it("clears an old page-only unverified flag when the page no longer states the field", () => {
    const flagged = { ...event, unverifiedFields: ["cost", "eligibility", "access"] };
    const result = validateExtraction(extraction(), flagged, page);
    expect(result.update.unverifiedFields).not.toContain("cost");
    expect(result.update.unverifiedFields).not.toContain("eligibility");
  });

  it("reads participation, skill level, selectivity, size and perks with a quote", () => {
    const detailPage = readPage(
      "https://hack.devpost.com/",
      `<html><body><h1>AI Hackathon</h1>
      <p>Build in teams of 2 to 4 people. Open to builders of every experience level.</p>
      <p>Last year 200 of 2,000 applicants were accepted, and we expect 300 participants.</p>
      <p>Finalists get interviews with our sponsor companies.</p></body></html>`,
    );
    const quoted = validateExtraction(
      extraction({
        participation: {
          value: "team",
          evidence: "Build in teams of 2 to 4 people.",
          confidence: "high",
        },
        skill_level: {
          value: "all",
          evidence: "Open to builders of every experience level.",
          confidence: "high",
        },
        selectivity: {
          value: "200 of 2,000 applicants accepted",
          evidence: "200 of 2,000 applicants were accepted",
          confidence: "high",
        },
        expected_size: { value: 300, evidence: "we expect 300 participants", confidence: "high" },
        perks: {
          value: "Interviews with sponsor companies",
          evidence: "Finalists get interviews with our sponsor companies.",
          confidence: "high",
        },
      }),
      event,
      detailPage,
    );
    expect(quoted.update).toMatchObject({
      participation: "team",
      skillLevel: "all",
      selectivity: "200 of 2,000 applicants accepted",
      expectedSize: 300,
      perks: "Interviews with sponsor companies",
    });

    const unquoted = validateExtraction(
      extraction({
        participation: {
          value: "solo",
          evidence: "Solo hackers only, please.",
          confidence: "high",
        },
        expected_size: { value: 500, evidence: "we expect 300 participants", confidence: "high" },
        perks: { value: "Accelerator place", evidence: null, confidence: "high" },
      }),
      event,
      detailPage,
    );
    // Participation only describes the event: kept and flagged. Size and perks make it look better,
    // so they need a verified quote; dropped, and with nothing shown, not flagged.
    expect(unquoted.update).toMatchObject({
      participation: "solo",
      expectedSize: null,
      perks: null,
    });
    expect(unquoted.update.unverifiedFields).toContain("participation");
    expect(unquoted.update.unverifiedFields).not.toContain("size");
    expect(unquoted.update.unverifiedFields).not.toContain("perks");
  });

  it("drops a small sign-up count so far as the event's size, but keeps capacities and big counts", () => {
    const page = readPage(
      "https://example.org/night",
      `<body><p>7 Going</p><p>Participants registered: 34</p><p>Up to 30 participants</p>
        <p>1,200 participants registered</p><p>A course for 20 participants</p>
        <p>26 participants</p></body>`,
    );
    const size = (value: number, evidence: string, source = "devpost") =>
      validateExtraction(
        extraction({ expected_size: { value, evidence, confidence: "high" } }),
        { ...event, source },
        page,
      ).update.expectedSize;
    expect(size(7, "7 Going")).toBeNull();
    expect(size(34, "Participants registered: 34")).toBeNull();
    expect(size(26, "26 participants")).toBeNull();
    expect(size(26, "26 participants", "page")).toBe(26);
    expect(size(20, "A course for 20 participants")).toBe(20);
    expect(size(30, "Up to 30 participants")).toBe(30);
    expect(size(1200, "1,200 participants registered")).toBe(1200);
  });

  it("raises payoff to at least 2 for $3k+ verified cash prizes, never for other currencies", () => {
    expect(prizeCash("$120,000 in cash; 1st place $15,000")).toBe(120_000);
    expect(prizeCash("$ 7,800 in prizes")).toBe(7800);
    expect(prizeCash("1,000 EUR in total")).toBe(1000);
    expect(prizeCash("$10k grand prize")).toBe(10_000);
    expect(prizeCash("$CAD 5,050 in cash")).toBeNull();
    expect(prizeCash("Prize pool ₹2,50,000")).toBeNull();
    expect(prizeCash("$5,000 CAD in prizes")).toBeNull();
    expect(prizeCash("CA$5,000")).toBeNull();
    expect(prizeCash("$25,000 in AWS credits")).toBeNull();
    expect(prizeCash("$7.5k in prizes")).toBe(7500);
    expect(prizeCash("$1M prize pool")).toBe(1_000_000);
    expect(prizeCash("Cash prizes of 3.000 €, 2.000 € and 1.000 €")).toBe(3000);
    expect(prizeCash("1.200 ευρώ cash prize")).toBe(1200);
    expect(prizeCash("Βραβείο 3.000,00 €")).toBe(3000);
    expect(prizeCash("3,000.00 € grand prize")).toBe(3000);
    expect(prizeCash("$12.50 entry")).toBe(12.5);
    expect(prizeCash("3 non-cash prizes")).toBeNull();
    // A live Devpost answer: prize value, not cash, so it never raises payoff.
    expect(
      prizeCash(
        "9 non-cash prizes; top overall prize worth $1,720 for a solo winner or up to $5,380 for a team of 4",
      ),
    ).toBeNull();
    expect(prizeCash("$3,600+ in prizes, 1st place $1,000 cash")).toBe(3600);
    expect(prizeCash("Prizes valued at $8,000; $2,000 cash for the winner")).toBe(2000);
    // Only the clause that speaks of value is skipped.
    expect(prizeCash("$10,000 in cash prizes and $20,000 worth of AWS credits")).toBe(10000);
    expect(prizeCash("Grand prize $5,000 cash, total pool valued at $12,000")).toBe(5000);

    const page = readPage(
      "https://hack.devpost.com/",
      `<html><body><h1>Fashion Hackathon</h1><p>$10,000 in cash: winner $5,000.</p>
      <p>Teams build a try-on app.</p></body></html>`,
    );
    const rated = (value: number) =>
      validateExtraction(
        extraction({
          prizes: { value: "$10,000 in cash", evidence: "$10,000 in cash", confidence: "high" },
          payoff: { value, evidence: "$10,000 in cash: winner $5,000.", confidence: "high" },
        }),
        { ...event, prizes: null },
        page,
      ).update.payoff;
    expect(rated(1)).toBe(2);
    expect(rated(3)).toBe(3);

    // Only prizes the page itself confirms count, never the listing's fallback text.
    const unconfirmed = validateExtraction(
      extraction({
        prizes: { value: "$10,000 in cash", evidence: "Not on the page", confidence: "high" },
        payoff: { value: 1, evidence: "Teams build a try-on app.", confidence: "high" },
      }),
      { ...event, prizes: "$10,000 in cash" },
      page,
    );
    expect(unconfirmed.update.payoff).toBe(1);
  });

  it("skips totals across past editions and credit pools when raising payoff (issue #45)", () => {
    expect(prizeCash("$26000+ in prizes since 2015 (cumulative across past events)")).toBeNull();
    expect(prizeCash("Over $100,000 in prizes to date")).toBeNull();
    expect(prizeCash("$12,300 prize pool: $1,000 cash plus credits and memberships")).toBe(1000);
    expect(prizeCash("$35,000 in cash: Best Daily Game $15,000, Honorable Mentions $1,000")).toBe(
      35_000,
    );
    expect(prizeCash("$ 11,000 in cash plus other prizes")).toBe(11_000);
    // Only a pool's total gives way to its named cash, never another cash prize.
    expect(prizeCash("$20,000 grand prize; best beginner $1,000 cash; plus AWS credits")).toBe(
      20_000,
    );
    expect(prizeCash("$ 7,800 in prizes")).toBe(7800);
  });

  it("rates a hackathon with only negligible prizes payoff 0, unless a career perk or TBA", () => {
    const html = (body: string) =>
      readPage("https://hack.devpost.com/", `<html><body><h1>Hack</h1>${body}</body></html>`);
    const run = (
      prizes: string,
      value: number,
      body: string,
      overrides: Partial<Extraction> = {},
      type: StoredEvent["type"] = "hackathon",
    ) =>
      validateExtraction(
        extraction({
          prizes: { value: prizes, evidence: prizes, confidence: "high" },
          payoff: { value, evidence: body, confidence: "high" },
          ...overrides,
        }),
        { ...event, type, prizes: null },
        html(`<p>${prizes}</p><p>${body}</p>`),
      ).update.payoff;
    const small = "$35 in cash: 1st $20, 2nd $10, 3rd $5";
    expect(run(small, 1, "Build an accessibility app.")).toBe(0);
    expect(run("Certificates for the top 3 teams", 1, "Build an AI app.")).toBe(0);
    expect(run(small, 1, "Build an app.", {}, "competition")).toBe(0);
    // Not a contest, real prizes, or a career perk: the model's rating stands.
    expect(run(small, 1, "Talks on AI.", {}, "meetup")).toBe(1);
    expect(run("$500 in cash", 1, "Build an app.")).toBe(1);
    expect(
      run(small, 1, "Winners get internship interviews.", {
        perks: {
          value: "internship interviews",
          evidence: "Winners get internship interviews.",
          confidence: "high",
        },
      }),
    ).toBe(1);
    // A 2 or 3 stands: the model saw something else worth it (an olympiad's medals).
    expect(
      run("Gold, silver and bronze medals", 3, "Top students compete.", {}, "competition"),
    ).toBe(3);
    // A career prize counts like a career perk.
    expect(run("Certificates and internship interviews for winners", 1, "Build an app.")).toBe(1);
    // The listing's prizes count when the page states none (this only ever lowers payoff).
    const listingOnly = validateExtraction(
      extraction({ payoff: { value: 1, evidence: "Build an app.", confidence: "high" } }),
      { ...event, prizes: "3 non-cash prizes: winner certificates" },
      html("<p>Build an app.</p>"),
    );
    expect(listingOnly.update.payoff).toBe(0);
    // Prizes still to be announced are unknown, not nothing.
    expect(run("Prize pool to be announced", 0, "Capture the flag.", {}, "competition")).toBe(1);
    expect(run("Prize pool to be announced", 0, "Talks.", {}, "meetup")).toBe(0);
  });

  it("reads payoff and hands-on only from quoted page facts", () => {
    const detailPage = readPage(
      "https://hack.devpost.com/",
      `<html><body><h1>AI Hackathon</h1>
      <p>Teams build a working prototype in 48 hours and pitch to investors.</p>
      <p>Winners receive interviews with sponsor companies.</p></body></html>`,
    );
    const quoted = validateExtraction(
      extraction({
        payoff: {
          value: 3,
          evidence:
            "Teams build a working prototype in 48 hours; Winners receive interviews with sponsor companies.",
          confidence: "high",
        },
        hands_on: {
          value: 2,
          evidence: "Teams build a working prototype in 48 hours",
          confidence: "high",
        },
      }),
      event,
      detailPage,
    );
    expect(quoted.update).toMatchObject({ payoff: 3, handsOn: 2 });

    const unsupported = validateExtraction(
      extraction({
        payoff: { value: 3, evidence: "Not on the page.", confidence: "high" },
        hands_on: { value: 2, evidence: "Teams build; then fly to Mars", confidence: "high" },
      }),
      event,
      detailPage,
    );
    expect(unsupported.update).toMatchObject({ payoff: null, handsOn: null });

    // A rating is a judgement: low confidence keeps it when its facts are on the page.
    const hedged = validateExtraction(
      extraction({
        hands_on: {
          value: 2,
          evidence: "Teams build a working prototype in 48 hours",
          confidence: "low",
        },
      }),
      event,
      detailPage,
    );
    expect(hedged.update).toMatchObject({ handsOn: 2 });
  });

  it("lowercases, dedupes and caps tags at 6, page tags first", () => {
    expect(cleanTags(["AI", " ai ", "Robotics"], ["robotics", "web"])).toEqual([
      "ai",
      "robotics",
      "web",
    ]);
    expect(cleanTags(["a", "b", "c", "d", "e", "f", "g"], [])).toHaveLength(6);
  });
});

describe("decideStatus", () => {
  const base = validateExtraction(extraction(), event, page).update;
  it.each([
    [{}, true, "ready"],
    [{}, false, "rejected"],
    [{ endsAt: "2026-11-30T00:00:00.000Z" }, true, "closed"],
    [{ applyDeadline: "2026-11-30T00:00:00.000Z" }, true, "closed"],
  ])("%j tech=%s → %s", (patch, isTech, status) => {
    expect(decideStatus({ ...base, ...patch }, isTech, now)).toBe(status);
  });
});

describe("LLM cost and caps", () => {
  it("prices calls per model", () => {
    expect(costUsd(HAIKU, { inputTokens: 50_000, outputTokens: 50_000 })).toBeCloseTo(0.03);
    expect(costUsd(HAIKU, { inputTokens: 200_000, outputTokens: 0 })).toBeCloseTo(0.1); // long-prompt tier
    expect(costUsd(SONNET, { inputTokens: 1_000_000, outputTokens: 1_000_000 })).toBeCloseTo(12);
    // One token per character: an upper bound even for Greek pages.
    expect(worstCaseCostUsd(HAIKU, 3000, 1000)).toBeCloseTo((3000 * 0.1 + 1000 * 0.5) / 1e6);
  });

  it("caps calls per run and the monthly budget", () => {
    const budget = new LlmBudget(2, 1, 0.99);
    expect(budget.check(0.005)).toBeNull();
    expect(budget.check(0.02)).toBe("budget");
    budget.record(0.001);
    budget.record(0.001);
    expect(budget.check(0)).toBe("calls");
    expect(monthStart(new Date("2026-12-31T23:59:00Z")).toISOString()).toBe(
      "2026-12-01T00:00:00.000Z",
    );
  });
});

describe("dates quoted without a year", () => {
  const yearless = (html: string, url = "https://hack.devpost.com/") =>
    validateExtraction(
      extraction({
        start: { value: "2027-03-03", evidence: "March 3-5", confidence: "high" },
        end: { value: "2027-03-05", evidence: "March 3-5", confidence: "high" },
      }),
      event,
      readPage(url, html),
    );

  it("rejects them when the page never shows the year (last year's page rolled forward)", () => {
    const stale = yearless("<h1>AI Hackathon</h1><p>March 3-5</p><p>© 2025 Org</p>");
    expect(stale.update.startsAt).toBe(event.startsAt);
    expect(stale.update.unverifiedFields).toContain("dates");
    // Not worth a paid re-check: a better model can't find a year the page doesn't have.
    expect(stale.weak).not.toContain("dates");
  });

  it("accepts them when the page, its URL or the listing title shows the year", () => {
    const inText = yearless("<h1>AI Hackathon 2027</h1><p>March 3-5</p>");
    expect(inText.update.startsAt).toBe("2027-03-03T00:00:00.000Z");
    expect(inText.update.unverifiedFields).not.toContain("dates");
    const inUrl = yearless("<h1>AI Hackathon</h1><p>March 3-5</p>", "https://ai.example.org/2027/");
    expect(inUrl.update.startsAt).toBe("2027-03-03T00:00:00.000Z");
    // Amounts aren't years.
    const prices = yearless("<h1>AI Hackathon</h1><p>March 3-5</p><p>Prices from €2027</p>");
    expect(prices.update.startsAt).toBe(event.startsAt);
    expect(prices.update.unverifiedFields).toContain("dates");
  });

  it("reads the year of a stale page from when it was published, not from today", () => {
    // Last updated in 2024: its "March 3-5" was in 2024, so the event is over.
    const updated = yearless(
      "<h1>AI Hackathon</h1><p>March 3-5</p><p>Last updated: 12 January 2024</p><p>© 2027 Org</p>",
    );
    expect(updated.update.startsAt).toBe("2024-03-03T00:00:00.000Z");
    expect(decideStatus(updated.update, true, now)).toBe("closed");
    const meta = yearless(
      '<head><meta property="article:published_time" content="2025-02-01T10:00:00Z"></head><h1>AI Hackathon</h1><p>March 3-5</p>',
    );
    expect(meta.update.startsAt).toBe("2025-03-03T00:00:00.000Z");
  });

  it("reads a December deadline against the January event it comes before, and ends after starts", () => {
    const hack = { ...event, title: "Hack Canada", startsAt: "2027-01-08T00:00:00.000Z" };
    const { update } = validateExtraction(
      extraction({
        start: none,
        end: none,
        apply_deadline: {
          value: "2027-12-07",
          evidence: "Apply by December 7",
          confidence: "high",
        },
      }),
      hack,
      readPage("https://hackcanada.org/", "<h1>Hack Canada</h1><p>Apply by December 7</p>"),
    );
    expect(update.applyDeadline).toBe("2026-12-07T23:59:59.000Z");
    // A Devpost submission deadline is the event's last day, after a start half a year earlier
    // (live #40 "Code for Humanity", 16 July 2026 – 15 January 2027).
    const devpost = validateExtraction(
      extraction({
        start: none,
        end: none,
        apply_deadline: {
          value: "2026-01-15",
          evidence: "Submissions due January 15",
          confidence: "high",
        },
      }),
      { ...event, startsAt: "2026-07-16T00:00:00.000Z", endsAt: "2027-01-15T23:59:59.000Z" },
      readPage(
        "https://code.devpost.com/",
        "<h1>Code for Humanity</h1><p>Submissions due January 15</p>",
      ),
    );
    expect(devpost.update.applyDeadline?.slice(0, 10)).toBe("2027-01-15");
    expect(decideStatus(devpost.update, true, now)).toBe("ready");
    const winter = validateExtraction(
      extraction({
        start: { value: "2026-12-28", evidence: "Dec 28 – Jan 3", confidence: "high" },
        end: { value: "2026-01-03", evidence: "Dec 28 – Jan 3", confidence: "high" },
      }),
      { ...event, title: "Winter School 2026" },
      readPage("https://school.example.org/", "<h1>Winter School 2026</h1><p>Dec 28 – Jan 3</p>"),
    );
    expect(winter.update.startsAt).toBe("2026-12-28T00:00:00.000Z");
    expect(winter.update.endsAt).toBe("2027-01-03T23:59:59.000Z");
  });

  it("treats a year-less deadline the same way", () => {
    const deadline = validateExtraction(
      extraction({
        apply_deadline: {
          value: "2027-01-20",
          evidence: "Apply by January 20",
          confidence: "high",
        },
      }),
      event,
      readPage("https://hack.devpost.com/", "<p>Apply by January 20</p><p>© 2024 Org</p>"),
    );
    // The event starts 10 December 2026: the January 20 before it is eleven months earlier,
    // which is no deadline of this event, and the page shows no year.
    expect(deadline.update.applyDeadline).toBeNull();
    expect(deadline.update.unverifiedFields).toContain("deadline");
  });
});

describe("quotes must state the value they are given for", () => {
  const pageWith = (text: string) => readPage("https://hack.devpost.com/", `<p>${text}</p>`);

  it("doesn't take open registration from a quote about applications", () => {
    const text = "Applications close on 3 March 2027 for all teams.";
    const result = validateExtraction(
      extraction({ access: { value: "open", evidence: text, confidence: "high" } }),
      event,
      pageWith(text),
    );
    expect(result.update.accessType).toBe(event.accessType);
    expect(result.update.unverifiedFields).toContain("access");
    expect(result.weak).toContain("access");
  });

  it("keeps each access value only with its own wording", () => {
    const { access } = ENUM_SUPPORT;
    expect(access.open("register for free on our website")).toBe(true);
    expect(access.open("anyone can join")).toBe(true);
    expect(access.open("apply to join the cohort")).toBe(false);
    expect(access.application("apply to join the cohort")).toBe(true);
    expect(access.application("register for free")).toBe(false);
    expect(access.invite("by invitation only")).toBe(true);
    expect(access.open("εγγραφη δωρεαν")).toBe(true);
    expect(access.application("υποβολη αιτησης εως")).toBe(true);
    // Luma's host approval and Devpost's public listing.
    expect(access.application("your registration is subject to host approval")).toBe(true);
    expect(access.open("your registration is subject to host approval")).toBe(false);
    expect(access.open("online public $ 30,000 in cash")).toBe(true);
    expect(access.open("who can participate: above legal age of majority")).toBe(true);
    // Registration wording doesn't make a selective event open.
    expect(access.open("registration closes dec 7; selected applicants will be notified")).toBe(
      false,
    );
  });

  it("checks attendance, participation and skill level wording", () => {
    const { attendance, participation, skill_level: skill } = ENUM_SUPPORT;
    expect(attendance.online("join us on zoom")).toBe(true);
    expect(attendance.online("technopolis athens")).toBe(false);
    expect(attendance.in_person("technopolis athens pireos 100")).toBe(true);
    expect(attendance.in_person("fully online event")).toBe(false);
    expect(attendance.hybrid("in person in athens and online")).toBe(true);
    expect(participation.team("teams of 2 to 4")).toBe(true);
    expect(participation.solo("teams of 2 to 4")).toBe(false);
    expect(participation.either("join solo or as a team")).toBe(true);
    expect(skill.beginner("no prior experience needed")).toBe(true);
    expect(skill.advanced("no prior experience needed")).toBe(false);
    expect(skill.all("open to all levels")).toBe(true);
    expect(skill.all("everyone is welcome regardless of experience")).toBe(true);
    expect(attendance.online("held on google meet")).toBe(true);
    expect(attendance.online("digital event hosted on discord")).toBe(true);
    expect(participation.either("teams of 1-4 people")).toBe(true);
    expect(participation.either("teams of 2-4 people")).toBe(false);
  });

  it("needs every number of a free-text value in its quote", () => {
    expect(numbersSupported("$25,000 in prizes", "Win from a $25k prize pool")).toBe(true);
    expect(numbersSupported("€10.000", "Prizes worth 10,000 euros")).toBe(true);
    expect(numbersSupported("$50k", "$50,000 in prizes")).toBe(true);
    expect(numbersSupported("Ages 15-25", "open to people aged 15 to 25")).toBe(true);
    expect(numbersSupported("$100,000 in prizes", "Prizes for the top three teams")).toBe(false);
    expect(numbersSupported("Free", "register for free")).toBe(true);
    // Paraphrases of small numbers, years and "M"/spaced thousands are fine.
    expect(numbersSupported("1st place: $5,000", "First place: $5,000")).toBe(true);
    expect(numbersSupported("$1M in prizes", "$1,000,000 in prizes")).toBe(true);
    expect(numbersSupported("Teams of up to 4", "teams of up to four people")).toBe(true);
    expect(numbersSupported("€25 000", "€25,000 for the winners")).toBe(true);
    expect(numbersSupported("Submit by Jan 25, 2027", "Submit your project on Devpost")).toBe(true);
    expect(numbersSupported("€500 stipend", "a monthly stipend is provided")).toBe(false);

    const text = "Prizes for the top three teams, plus mentoring.";
    const invented = validateExtraction(
      extraction({ prizes: { value: "$100,000", evidence: text, confidence: "high" } }),
      event,
      pageWith(text),
    );
    expect(invented.update.prizes).toBe(event.prizes);
    // Prizes make an event look better: never kept unconfirmed.
    const listed = validateExtraction(
      extraction({ prizes: { value: "$100,000", evidence: text, confidence: "high" } }),
      { ...event, prizes: "Prizes for the top three teams" },
      pageWith(text),
    ).update;
    expect(listed.prizes).toBe("Prizes for the top three teams");
  });
});

/**
 * Real model answers from the live database (December 2026 audit) that the old checks threw away,
 * so the events looked more open than they were: undated past events stayed in the feed, age
 * limits and costs vanished, and Sonnet was paid to repeat answers the checks would reject again.
 */
describe("real extractions the checks used to drop", () => {
  const pageWith = (text: string, url = "https://example.org/event") =>
    readPage(url, `<html><body>${text}</body></html>`);
  const undated: StoredEvent = { ...event, startsAt: null, endsAt: null, accessType: null };

  it.each([
    ["στις 21 και 22 Νοεμβρίου 2026", "2026-11-21", "match"],
    ["στις 21 και 22 Νοεμβρίου 2026", "2026-11-22", "match"],
    ["on 21 and 22 November 2026", "2026-11-21", "match"],
    ["du 11 au 13 décembre 2026", "2026-12-11", "match"],
    ["12. Dezember 2026", "2026-12-12", "match"],
    ["11th of December 2026", "2026-12-11", "match"],
    ["την Τρίτη 1 η Νοεμβρίου, στις 17:30-21:00", "2022-11-01", "match"],
    ["Dec 12 – 13, 2026; Event hours: 8:00 AM to 8:00 PM", "2026-12-12", "match"],
    [
      "Del viernes 11 de diciembre a las 15:00 (hora peninsular española) al sábado 12 a las 15:00.",
      "2026-12-11",
      "match",
    ],
    // The 12th is in the quote but not tied to a month: not stated, not contradicted either.
    [
      "Del viernes 11 de diciembre a las 15:00 (hora peninsular española) al sábado 12 a las 15:00.",
      "2026-12-12",
      "silent",
    ],
    ["Midnight (Fri into Sat): hacking starts", "2026-12-05", "silent"],
    ["Build window: 10:30 AM to 2:30 PM", "2026-12-09", "silent"],
    ["Join us on the main stage, 10 main hall", "2026-05-10", "silent"], // "main" isn't May
    ["Runs 10 December 2026, 10:00", "2026-12-09", "contradicts"],
    ["Ticket sales end December 10, 2025.", "2026-12-10", "contradicts"],
    // A day number inside another date is not a loose day: it names that other date.
    ["Deadline: 2026-11-15", "2026-12-15", "contradicts"],
    ["12 April 2027", "2027-03-12", "contradicts"],
    ["12/04/2027", "2027-03-12", "contradicts"],
    // Ranges across two months, written day-first and month-first.
    ["30 March – 2 April 2027", "2027-03-30", "match"],
    ["30 March – 2 April 2027", "2027-04-02", "match"],
    ["30 March – 2 April 2027", "2027-03-02", "contradicts"],
    ["March 30 – April 2, 2027", "2027-03-30", "match"],
    ["March 30 – April 2, 2027", "2027-04-02", "match"],
  ])("dateQuoteVerdict(%s, %s) → %s", (quote, date, verdict) => {
    expect(dateQuoteVerdict(quote, date)).toBe(verdict);
  });

  it("reads 'X και Y' dates, so a past hackathon closes instead of staying undated (Apps4Athens)", () => {
    const quote = "στις 21 και 22 Νοεμβρίου 2026";
    const { update, weak } = validateExtraction(
      extraction({
        start: { value: "2026-11-21", evidence: quote, confidence: "high" },
        end: { value: "2026-11-22", evidence: quote, confidence: "high" },
        timezone: none,
      }),
      { ...undated, isOnline: false, locationText: "Athens", scoutedCityId: "athens" },
      pageWith(
        `<h1>Apps4Athens 3.0 Gov Hackathon</h1><p>Ο Δήμος Αθηναίων διοργανώνει ${quote} στο Σεράφειο.</p>`,
      ),
    );
    expect(weak).toEqual([]);
    expect(update.startsAt).toBe("2026-11-20T22:00:00.000Z");
    expect(update.unverifiedFields).not.toContain("dates");
    expect(decideStatus(update, true, new Date("2026-12-10T12:00:00Z"))).toBe("closed");
  });

  it("checks each excerpt of a multi-part quote on its own", () => {
    const text =
      "<p>Travel expenses will be reimbursed after the training.</p><p>The organisers will arrange and fully cover accommodation and meals.</p><p>Travel budget €211 to €535 by distance band.</p>";
    const value =
      "Travel reimbursed up to Erasmus+ distance-band budget (€211–€535); accommodation and meals covered";
    const travel = (evidence: string) =>
      validateExtraction(
        extraction({ travel_support: { value, evidence, confidence: "high" } }),
        event,
        pageWith(text),
      ).update;
    // Travel funding raises logistics, so it needs a verified quote: three excerpts, each on the page.
    const verified = travel(
      "Travel expenses will be reimbursed after the training; The organisers will arrange and fully cover accommodation and meals; Travel budget €211 to €535 by distance band",
    );
    expect(verified.travelSupport).toBe(value);
    expect(verified.unverifiedFields).not.toContain("travel support");
    // Amounts the quote doesn't state are invented as far as the check can tell: dropped.
    const missing = travel(
      "Travel expenses will be reimbursed after the training; The organisers will arrange and fully cover accommodation and meals",
    );
    expect(missing.travelSupport).toBeNull();
  });

  it("keeps high-school-only and age limits the page paraphrases, so the pre-filter applies", () => {
    const { update } = validateExtraction(
      extraction({
        eligibility: {
          value: "High school students aged 13 to 18; teams of 2 to 4 members",
          evidence: "Ages 13 to 18 only",
          confidence: "high",
        },
      }),
      event,
      pageWith("<p>Ages 13-18 only. High school students worldwide.</p>"),
    );
    expect(update).toMatchObject({ minAge: 13, maxAge: 18, audience: ["high_school"] });
    expect(update.unverifiedFields).toContain("eligibility");
  });

  it("keeps a cost the structured data states, flagged, so the cost cap applies (IT-Tage)", () => {
    const { update } = validateExtraction(
      extraction({
        cost: {
          value: "EUR 1190 (1 day) to EUR 2390 (4 days)",
          evidence:
            '"price": "2390", "priceCurrency": "eur"; "itemOffered": "1-TAGES-TICKET", "Description": "IT-Tage 2026", "price": "1190"',
          confidence: "medium",
        },
      }),
      event,
      pageWith(
        '<p>IT-Tage 2026</p><script type="application/ld+json">{"offers":[{"price":"1190","priceCurrency":"EUR"},{"price":"2390","priceCurrency":"EUR"}]}</script>',
      ),
    );
    expect(update.cost).toBe("EUR 1190 (1 day) to EUR 2390 (4 days)");
  });

  it("reads team sizes like 'one to four' and folded '1-4' as solo or team", () => {
    const either = (evidence: string) =>
      validateExtraction(
        extraction({ participation: { value: "either", evidence, confidence: "high" } }),
        event,
        pageWith(`<p>${evidence}</p>`),
      ).update;
    expect(either("Teams of 1-4 people.").unverifiedFields).not.toContain("participation");
    expect(either("Teams can have one to four people.").unverifiedFields).not.toContain(
      "participation",
    );
    // "2-4" states team, not either: a contradiction, so dropped (and nothing left to flag).
    expect(either("Teams of 2-4 people.").participation).toBeNull();
  });

  it("closes a stale year-less page and keeps a real upcoming rollover open", () => {
    const december = new Date("2026-12-11T09:00:00Z");
    const yearless = (value: string, quote: string) =>
      validateExtraction(
        extraction({ start: { value, evidence: quote, confidence: "high" }, end: none }),
        undated,
        pageWith(`<h1>AI Night</h1><p>${quote}</p><p>© 2024 Org</p>`),
        december,
      );
    // "12 March" seen in December, whatever year the model gave it: three months ahead is too far
    // to roll into next year, so it is the March just gone, and the page is stale.
    for (const value of ["2026-03-12", "2027-03-12"]) {
      const stale = yearless(value, "12 March, 18:00");
      expect(stale.update.startsAt).toBeNull();
      expect(stale.update.unverifiedFields).toContain("dates");
      expect(stale.weak).not.toContain("dates");
      expect(decideStatus(stale.update, true, december, stale.unusedEndsAt)).toBe("closed");
    }
    // "15 January" seen in December is five weeks ahead: next year's. Visible (flagged, undated),
    // and it closes once that day is over.
    for (const value of ["2026-01-15", "2027-01-15"]) {
      const upcoming = yearless(value, "15 January, 18:00");
      expect(upcoming.update.startsAt).toBeNull();
      expect(decideStatus(upcoming.update, true, december, upcoming.unusedEndsAt)).toBe("ready");
      expect(undatedClosesAt(upcoming)).toBe("2027-01-15T23:59:59.000Z");
    }
    // Ten days ago: over. The weekday shows which year (21 November 2026 is a Saturday).
    const past = yearless("2026-11-21", "Saturday, 21 November");
    expect(past.update.startsAt).toBe("2026-11-21T00:00:00.000Z");
    expect(decideStatus(past.update, true, december)).toBe("closed");
    // "Tuesday, 3 March" was 2026 (3 March 2027 is a Wednesday): a stale page, even read as 2027.
    const tuesday = yearless("2027-03-03", "Tuesday, 3 March");
    expect(tuesday.update.startsAt).toBe("2026-03-03T00:00:00.000Z");
    expect(decideStatus(tuesday.update, true, december)).toBe("closed");
  });

  it("keeps a running event open when only its end names a weekday", () => {
    const december = new Date("2026-12-11T09:00:00Z");
    const result = validateExtraction(
      extraction({
        start: { value: "2026-12-10", evidence: "From 10 December", confidence: "high" },
        end: { value: "2026-12-14", evidence: "until Monday 14 December", confidence: "high" },
      }),
      undated,
      pageWith("<h1>Residency</h1><p>From 10 December until Monday 14 December</p>"),
      december,
    );
    expect(result.update.startsAt).toBeNull();
    expect(decideStatus(result.update, true, december, result.unusedEndsAt)).toBe("ready");
    expect(undatedClosesAt(result)).toBe("2026-12-14T23:59:59.000Z");
  });

  it("lets an unconfirmed access answer tighten listed access, never loosen it", () => {
    const access = (value: "open" | "application" | "invite", listed: StoredEvent["accessType"]) =>
      validateExtraction(
        extraction({
          access: { value, evidence: "Build AI agents over one weekend", confidence: "high" },
        }),
        { ...undated, accessType: listed, unverifiedFields: ["access"] },
        pageWith("<h1>Agents Hack</h1><p>Build AI agents over one weekend</p>"),
      ).update;
    // Devpost lists every hackathon as open (a guess): the page may say it screens entrants.
    expect(access("application", "open").accessType).toBe("application");
    // But a value an earlier check verified (not flagged) is never replaced by an unconfirmed one.
    const verifiedOpen = validateExtraction(
      extraction({
        access: {
          value: "application",
          evidence: "Build AI agents over one weekend",
          confidence: "high",
        },
      }),
      { ...undated, accessType: "open", unverifiedFields: [] },
      pageWith("<h1>Agents Hack</h1><p>Build AI agents over one weekend</p>"),
    ).update;
    expect(verifiedOpen.accessType).toBe("open");
    expect(access("open", "invite").accessType).toBe("invite");
    expect(access("open", null).accessType).toBe("open");
    expect(access("application", "open").unverifiedFields).toContain("access");
  });

  it("keeps a year-less multi-day event open until its last day", () => {
    const { update, unusedEndsAt } = validateExtraction(
      extraction({
        start: {
          value: "2026-11-25",
          evidence: "Residency: 25 November – 20 December",
          confidence: "high",
        },
        end: {
          value: "2026-12-20",
          evidence: "Residency: 25 November – 20 December",
          confidence: "high",
        },
      }),
      undated,
      pageWith("<h1>Residency</h1><p>Residency: 25 November – 20 December</p><p>© 2024 Org</p>"),
    );
    expect(update.startsAt).toBeNull();
    expect(decideStatus(update, true, now, unusedEndsAt)).toBe("ready");
  });

  it("doesn't trust a year the model added to a quote that isn't on the page", () => {
    const { update, weak } = validateExtraction(
      extraction({
        start: { value: "2027-03-03", evidence: "March 3–5, 2027", confidence: "high" },
        end: none,
      }),
      undated,
      pageWith("<h1>Hackathon</h1><p>Hackathon March 3–5</p><p>© 2024 Org</p>"),
    );
    expect(update.startsAt).toBeNull();
    expect(update.unverifiedFields).toContain("dates");
    expect(weak).toEqual([]);
  });

  it("treats a blank quote as no quote: dropped and re-checked", () => {
    const { update, weak } = validateExtraction(
      extraction({
        start: { value: "2027-03-03", evidence: "", confidence: "high" },
        end: none,
        access: { value: "open", evidence: "  ", confidence: "high" },
        cost: { value: "€50", evidence: "", confidence: "high" },
      }),
      undated,
      pageWith("<h1>Hackathon</h1><p>Build things in March 2027.</p>"),
    );
    expect(update.startsAt).toBeNull();
    expect(update.accessType).toBeNull();
    expect(update.cost).toBeNull();
    expect(weak).toEqual(expect.arrayContaining(["dates", "access"]));
  });

  it("never lets an unconfirmed access answer replace access the source listed", () => {
    const { update } = validateExtraction(
      extraction({
        access: { value: "open", evidence: "Build AI agents over one weekend", confidence: "high" },
      }),
      { ...undated, accessType: "invite" },
      pageWith("<h1>Agents Hack</h1><p>Build AI agents over one weekend</p>"),
    );
    expect(update.accessType).toBe("invite");
    expect(update.unverifiedFields).toContain("access");
  });

  it("reads a team size from one only when it is about teams", () => {
    const { participation } = ENUM_SUPPORT;
    expect(participation.either("teams of 1 4 people")).toBe(true); // folded "1-4"
    expect(participation.either("1 to 4 members per team")).toBe(true);
    expect(participation.either("teams compete for the 1 500 prize")).toBe(false); // "$1,500"
    expect(participation.either("teams register by december 1 2026")).toBe(false);
  });
});

describe("hybrid attendance", () => {
  // Quotes taken from live pages that were shown as "online" before this rule.
  const HYBRID_HTML = `<html><body>
<h1>Opportunity</h1>
<p>Runs 10 December 2026, 10:00 to 12 December 2026, 18:00 (Athens time, Europe/Athens).</p>
<p>Anyone can join &amp; register for free. <a href="https://forms.example.org/x">Sign up</a></p>
<p>A hybrid working model, combining collaboration in the Katowice office with the flexibility of remote work.</p>
<p>Round 1 – Idea Submission (Online | 10–20 January 2027); Round 3 – Grand Finale (Offline | Gurugram)</p>
<p>The hackathon follows a hybrid format.</p>
<p>Online idea submission; offline 24-hour grand finale at PICT, Pune</p>
<p>Join the largest challenge-driven in-person &amp; online hackathon</p>
<p>This will be a hybrid event hosted in the Coherent Solution Bulgaria Office.</p>
<p>Shortlisted teams demo them live at the finale in Mumbai.</p>
</body></html>`;
  const hybridPage = readPage("https://hack.devpost.com/", HYBRID_HTML);
  const hybrid = (evidence: string) => ({
    value: "hybrid" as const,
    evidence,
    confidence: "high" as const,
  });
  const run = (type: StoredEvent["type"], overrides: Partial<Extraction>) =>
    validateExtraction(extraction(overrides), { ...event, type }, hybridPage).update.isOnline;

  it("places a hybrid internship at its office: the person has to live there", () => {
    const quote =
      "A hybrid working model, combining collaboration in the Katowice office with the flexibility of remote work.";
    expect(run("internship", { attendance: hybrid(quote) })).toBe(false);
  });

  it("places a hybrid contest with an on-site final at its venue", () => {
    expect(
      run("hackathon", {
        attendance: hybrid(
          "Round 1 – Idea Submission (Online | 10–20 January 2027); Round 3 – Grand Finale (Offline | Gurugram)",
        ),
      }),
    ).toBe(false);
    // The on-site final is only in the location, not in the attendance quote.
    expect(
      run("hackathon", {
        attendance: hybrid("The hackathon follows a hybrid format"),
        location: {
          value: "Online idea submission; offline 24-hour grand finale at PICT, Pune",
          evidence: "Online idea submission; offline 24-hour grand finale at PICT, Pune",
          confidence: "high",
        },
      }),
    ).toBe(false);
  });

  it("places it on site even when the quote doesn't confirm hybrid, but only from a page quote", () => {
    // "finale in Mumbai" doesn't say hybrid (unconfirmed); dropping "online" only tightens.
    expect(run("hackathon", { attendance: hybrid("demo them live at the finale in Mumbai") })).toBe(
      false,
    );
    // A quote that isn't on the page, or a low-confidence one, changes nothing.
    expect(run("hackathon", { attendance: hybrid("Grand finale in Mumbai, on site") })).toBe(true);
    expect(
      run("hackathon", {
        attendance: { ...hybrid("demo them live at the finale in Mumbai"), confidence: "low" },
      }),
    ).toBe(true);
  });

  it("tells on-site rounds from other hybrid wording", () => {
    const needs = (type: string, quote: string, location: string | null = null) =>
      hybridNeedsPresence(type, [quote, location]);
    expect(needs("hackathon", "ROUND 2 – OFFLINE HACKATHON")).toBe(true);
    expect(needs("hackathon", "demo them live at the finale in Mumbai")).toBe(true);
    expect(
      needs(
        "hackathon",
        "Round 1 – Idea Submission (Online | 10–20 January 2027); Round 3 – Grand Finale (Offline | Gurugram)",
      ),
    ).toBe(true);
    expect(needs("internship", "Hybrid: 3 days onsite", "Basel")).toBe(true);
    // Fully joinable online, or an on-site part that isn't a final or later round.
    expect(needs("conference", "Hybrid: offline in Athens and online via Zoom")).toBe(false);
    expect(needs("conference", "Main stage in person and online")).toBe(false);
    expect(needs("meetup", "Roundtable in person and on Zoom")).toBe(false);
    expect(needs("hackathon", "Hybrid hackathon: join online or in person, finals included")).toBe(
      false,
    );
    expect(needs("hackathon", "Grand finale streamed online via YouTube")).toBe(false);
    expect(needs("hackathon", "Round 1 and round 2 can be attended in person or online")).toBe(
      false,
    );
    expect(
      needs("hackathon", "Online idea submission followed by an offline hackathon at PICT, Pune"),
    ).toBe(false);
    expect(
      needs("scholarship", "Hybrid info sessions; final round of applications closes in May"),
    ).toBe(false);
    expect(needs("conference", "Υβριδική εκδήλωση, τελική προθεσμία εγγραφής 1 Δεκεμβρίου")).toBe(
      false,
    );
  });

  it("keeps hybrid events that can be joined fully online as online", () => {
    expect(
      run("hackathon", {
        attendance: hybrid("Join the largest challenge-driven in-person & online hackathon"),
      }),
    ).toBe(true);
    // An office as the venue of a hybrid conference doesn't mean it's a job.
    expect(
      run("conference", {
        attendance: hybrid(
          "This will be a hybrid event hosted in the Coherent Solution Bulgaria Office.",
        ),
      }),
    ).toBe(true);
  });
});
