import { cityById, DEFAULT_CITY_ID, type City } from "../../../src/shared/cities.js";
import type { ScoutConfig, SourceConfig } from "../config.js";
import type { Renderer } from "../firecrawl.js";
import type { Http } from "../http.js";
import { AwesomeMlssSource } from "./awesome-mlss.js";
import { CtftimeSource } from "./ctftime.js";
import { DevelopersEventsSource } from "./developers-events.js";
import { DevpostSource } from "./devpost.js";
import { GithubListSource } from "./github-list.js";
import { HackTrackSource } from "./hacktrack.js";
import { IcsSource } from "./ics.js";
import { LumaNearbySource } from "./luma-nearby.js";
import { LumaSource } from "./luma.js";
import { MlhSource } from "./mlh.js";
import { PageSource } from "./page.js";
import { RssSource } from "./rss.js";
import type { Source, SourceResult } from "./types.js";

/** Marks every item of a city-bound source with that city, whose zone then reads its dates. */
class CityScopedSource implements Source {
  readonly name: string;
  private readonly inner: Source;
  private readonly cityId: string;

  constructor(inner: Source, cityId: string) {
    this.inner = inner;
    this.cityId = cityId;
    this.name = inner.name;
  }
  async fetch(): Promise<SourceResult> {
    const result = await this.inner.fetch();
    return {
      ...result,
      items: result.items.map((item) => ({ ...item, scoutedCityId: this.cityId })),
    };
  }
}

function defaultCity(): City {
  const city = cityById(DEFAULT_CITY_ID);
  if (city === undefined) throw new Error(`default city ${DEFAULT_CITY_ID} missing`);
  return city;
}

/** Attaches a configured cadence ("daily" | "weekly") and topic filter to a source adapter. */
function withCadence(inner: Source, cadence: "daily" | "weekly", topicFilter = false): Source {
  if (cadence === "daily" && !topicFilter) return inner;
  return {
    name: inner.name,
    ...(cadence === "daily" ? {} : { cadence }),
    ...(topicFilter ? { topicFilter } : {}),
    fetch: () => inner.fetch(),
  };
}

/**
 * Builds the adapters for one run. `luma-nearby` becomes one adapter per active city (cities with
 * ≥ 1 onboarded user, plus Athens always); feeds with a `city` are tied to it.
 */
export function buildSources(
  config: ScoutConfig,
  http: Http,
  now: () => Date,
  activeCities: readonly City[],
  /** Firecrawl, when configured: `page` sources with `render: true` need it. */
  renderer: Renderer | null = null,
): Source[] {
  const home = defaultCity();
  const cities = activeCities.some((city) => city.id === home.id)
    ? activeCities
    : [home, ...activeCities];
  const activeCityIds = new Set(cities.map((city) => city.id));
  return config.sources.flatMap((source: SourceConfig): Source[] => {
    const zone = "city" in source && source.city !== undefined ? cityById(source.city) : undefined;
    // Only scout city-scoped sources for active cities (cities with ≥ 1 user, plus Athens always).
    if (zone !== undefined && !activeCityIds.has(zone.id)) return [];
    const topicFilter = "topicFilter" in source && source.topicFilter === true;
    const scoped = (inner: Source): Source =>
      withCadence(
        zone === undefined ? inner : new CityScopedSource(inner, zone.id),
        source.cadence,
        topicFilter,
      );
    switch (source.kind) {
      case "devpost":
        return [withCadence(new DevpostSource(http), source.cadence)];
      case "mlh":
        return [withCadence(new MlhSource(http, now), source.cadence)];
      case "luma":
        return [scoped(new LumaSource(http, source, zone?.timezone ?? "UTC"))];
      case "rss":
        return [scoped(new RssSource(http, source))];
      case "ics":
        return [scoped(new IcsSource(http, source, zone?.timezone ?? "UTC"))];
      case "luma-nearby":
        return cities.map((city) =>
          withCadence(
            new CityScopedSource(
              new LumaNearbySource(
                http,
                { name: city.name, latitude: city.latitude, longitude: city.longitude },
                city.timezone,
              ),
              city.id,
            ),
            source.cadence,
          ),
        );
      case "hacktrack":
        return [withCadence(new HackTrackSource(http, home), source.cadence)];
      case "ctftime":
        return [withCadence(new CtftimeSource(http, now), source.cadence)];
      case "page":
        return [scoped(new PageSource(http, source, renderer))];
      case "github-list":
        return [scoped(new GithubListSource(http, source))];
      case "developers-events":
        return [scoped(new DevelopersEventsSource(http, source, now))];
      case "awesome-mlss":
        return [scoped(new AwesomeMlssSource(http, source, now))];
    }
  });
}
