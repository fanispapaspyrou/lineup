import { describe, expect, it } from "vitest";
import { paramsFromQuery, queryFromParams } from "./feed-query.ts";

describe("feed query", () => {
  it("keeps several types in one param and reads them back", () => {
    const query = queryFromParams(new URLSearchParams("type=hackathon,fellowship"));
    expect(query.types).toEqual(["hackathon", "fellowship"]);
    expect(paramsFromQuery(query).get("type")).toBe("hackathon,fellowship");
  });

  it("still reads an old single-type link, and drops junk and repeats", () => {
    expect(queryFromParams(new URLSearchParams("type=meetup")).types).toEqual(["meetup"]);
    expect(queryFromParams(new URLSearchParams("type=meetup,Bad!,meetup,,workshop")).types).toEqual(
      ["meetup", "workshop"],
    );
    expect(paramsFromQuery(queryFromParams(new URLSearchParams())).has("type")).toBe(false);
  });
});
