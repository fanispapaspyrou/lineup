import { describe, expect, it } from "vitest";
import { LlmBudget, monthStart } from "./enrich.js";
import {
  cleanTags,
  decideStatus,
  ENUM_SUPPORT,
  evidenceMatchesDate,
  linkIsTrusted,
  numbersSupported,
  yearIsShown,
  parseExtraction,
  parseLocal,
  prizeCash,
  validateExtraction,
  worthEscalating,
  type Extraction,
  checkedSummary,
  MAX_SUMMARY_CHARS,
} from "./extract.js";
import { costUsd, HAIKU, SONNET, worstCaseCostUsd } from "./llm.js";
import { normalizeItem } from "./normalize.js";
import { decodeEntities, listingPage, MAX_PAGE_CHARS, readPage } from "./page.js";
import { NO_DETAILS, type SourceItem, type StoredEvent } from "./types.js";

const now = new Date("2026-12-01T09:00:00Z");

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

  it("drops values whose quote is not on the page, and escalates critical ones", () => {
    const { update, weak } = validateExtraction(
      extraction({
        start: { value: "2026-12-11T10:00", evidence: "Starts 11 December", confidence: "high" },
        cost: { value: "€50", evidence: "Tickets cost €50", confidence: "high" },
      }),
      event,
      page,
    );
    expect(weak).toEqual(["dates"]);
    // Listing dates stay (date-only, UTC for an online Devpost listing) and remain flagged.
    expect(update.startsAt).toBe(event.startsAt);
    expect(update.cost).toBeNull();
    expect(update.unverifiedFields).toEqual(expect.arrayContaining(["dates", "time", "cost"]));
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
    expect(validateExtraction(application, event, page).update.unverifiedFields).toEqual(
      expect.arrayContaining(["deadline", "results date"]),
    );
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

  it("does not verify access from a one-word quote", () => {
    const { update, weak } = validateExtraction(
      extraction({ access: { value: "open", evidence: "join", confidence: "high" } }),
      { ...event, accessType: null },
      page,
    );
    expect(weak).toContain("access");
    expect(update.accessType).toBeNull();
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

describe("worthEscalating", () => {
  it("re-checks weak critical fields only", () => {
    const weakStart = validateExtraction(
      extraction({
        start: { value: "2026-12-10T10:00", evidence: "Starts on the tenth", confidence: "high" },
      }),
      event,
      page,
    );
    expect(weakStart.weak).toEqual(["dates"]);
    expect(worthEscalating(weakStart)).toBe(true);
    expect(worthEscalating(validateExtraction(extraction(), event, page))).toBe(false);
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
    expect(invented.update.unverifiedFields).toContain("summary");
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

  it("reads participation, skill level, selectivity, size and perks only with a quote", () => {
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
    expect(unquoted.update).toMatchObject({ participation: null, expectedSize: null, perks: null });
    expect(unquoted.update.unverifiedFields).toEqual(
      expect.arrayContaining(["participation", "size", "perks"]),
    );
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
          evidence: "Teams build a working prototype in 48 hours; Winners receive interviews with sponsor companies.",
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
    expect(yearIsShown("Runs March 3, 2027", "2027-03-03", "")).toBe(true);
    expect(yearIsShown("Runs March 3", "2027-03-03", "AI Hackathon 2027")).toBe(true);
    expect(yearIsShown("Runs March 3", "2027-03-03", "Prices from €2027 · 12027 seats")).toBe(
      false,
    );
  });

  it("accepts a neighbouring year: December deadlines for January events, dates across new year", () => {
    // MLH-style page: only the event's year is shown, the deadline is the December before.
    expect(
      yearIsShown("Apply by December 7", "2026-12-07", "Hack Canada 2027 · January 8-10"),
    ).toBe(true);
    expect(yearIsShown("Dec 28 – Jan 3", "2027-01-03", "© 2026 Org")).toBe(true);
    expect(yearIsShown("March 3", "2027-03-03", "Last edition: 15.03.2026")).toBe(true);
    expect(yearIsShown("March 3", "2027-03-03", "Academic year 2026/27")).toBe(true);
    expect(yearIsShown("Deadline 20/02/27", "2027-02-20", "")).toBe(true);
    // Two years off is still a stale page.
    expect(yearIsShown("March 3", "2027-03-03", "© 2025 Org")).toBe(false);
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
    expect(invented.update.unverifiedFields).toContain("prizes");
  });
});
