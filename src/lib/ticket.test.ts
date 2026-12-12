import { describe, expect, it } from "vitest";
import type { FeedEvent } from "../shared/api.ts";
import { shortDates } from "./ticket.ts";

const at = (startsAt: string | null, endsAt: string | null, timezone = "Europe/Athens") =>
  ({ startsAt, endsAt, timezone }) as Pick<FeedEvent, "startsAt" | "endsAt" | "timezone">;

describe("shortDates", () => {
  it("shortens a day, a range within a month and a range across months", () => {
    expect(shortDates(at("2027-01-15T08:00:00Z", null) as FeedEvent)).toBe("15 Jan");
    expect(shortDates(at("2027-02-20T08:00:00Z", "2027-02-21T16:00:00Z") as FeedEvent)).toBe(
      "20–21 Feb",
    );
    expect(shortDates(at("2027-01-30T08:00:00Z", "2027-02-02T16:00:00Z") as FeedEvent)).toBe(
      "30 Jan – 2 Feb",
    );
  });

  it("names both years when a range crosses one", () => {
    expect(shortDates(at("2027-01-15T08:00:00Z", "2028-01-15T08:00:00Z") as FeedEvent)).toBe(
      "15 Jan 2027 – 15 Jan 2028",
    );
    expect(shortDates(at("2027-01-05T08:00:00Z", "2028-01-03T08:00:00Z") as FeedEvent)).toBe(
      "5 Jan 2027 – 3 Jan 2028",
    );
  });

  it("reads the day in the event's zone, and has nothing to say without a start", () => {
    // 23:30 UTC on 14 Jan is already 15 Jan in Athens.
    expect(shortDates(at("2027-01-14T23:30:00Z", null) as FeedEvent)).toBe("15 Jan");
    expect(shortDates(at(null, null) as FeedEvent)).toBeNull();
  });
});
