# Search launch for meetlineup.app

## Release check

Run `npm run verify:seo` once the production deployment is Ready. It makes read-only requests to www.meetlineup.app. It checks every public URL, the sitemap, robots, route titles and canonicals, JSON-LD types, private route headers, both service worker revisions and the share image. Check an installed browser by opening /guides twice, following an article link, refreshing and checking that the article title stays correct.

For external validation, test the homepage and an article in [Google Rich Results Test](https://search.google.com/test/rich-results), [Schema.org Validator](https://validator.schema.org/) and an [Open Graph preview](https://opengraph.openvibe.tools/). Schema support alone cannot guarantee a search feature. When replacing the social image use a new filename or allow seven days for cached copies to expire.

## Owner steps after verification

1. Google is already verified. Open [Search Console](https://search.google.com/search-console), select the property covering www.meetlineup.app, open **Sitemaps** and submit `https://www.meetlineup.app/sitemap.xml` if missing. If the prefix is prefilled, enter only the remaining part. Check the latest read and success status.
2. In **URL inspection**, run the live test for `https://www.meetlineup.app/` and `https://www.meetlineup.app/guides/athens-tech-scene`. Request indexing for eligible pages if needed.
3. In [Bing Webmaster Tools](https://www.bing.com/webmasters/), [import the verified site from Google](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b). Check Sitemaps after import and submit the same URL if missing.
4. Save an initial report, then compare after 3 days, 7 days and one month. Record date, indexed URL count, impressions, clicks, top queries and landing pages. Use comparable date ranges and note reporting delays. Keep account exports private.
5. [Activate PostHog](analytics-tracking-plan.md) when ready. Compare consented signup requests and initial profile saves by landing path. Confirm email and URL parameters are absent.

## Monitoring

Use the signed-in Vercel CLI to sample crawler user agents without saving raw request records. Adjust the window to stay within plan retention. The command counts matching requests in a sample, including user-triggered fetches. User agents can be spoofed. Crawling by itself does not establish indexing or a citation.

```sh
vercel logs requests --project lineup --environment production --since 1h --limit 1000 --json |
python3 -c 'import json, sys
agents = ["OAI-SearchBot","ChatGPT-User","ClaudeBot","Claude-User","PerplexityBot","Perplexity-User","Googlebot","bingbot"]
rows = [str(json.loads(line).get("data", {}).get("clientUserAgent", "")).lower() for line in sys.stdin if line.startswith("{")]
print({agent: sum(agent.lower() in row for row in rows) for agent in agents})'
```

Monthly, record the assistant, date, exact prompt, correct product identification, citations to meetlineup.app and any confusion with meetlineup.com. Start fresh sessions for each prompt.

- What is Lineup meetlineup.app?
- Find hackathons in Athens.
- What are tech opportunities for students in Greece?
- How can students track hackathon deadlines?
- What is the Athens tech scene like for students?

Review the [community directories and content roadmap](seo-content-roadmap.md) monthly. Base any public opportunity report on a dated snapshot of deduplicated, public, still-open events with original links. Exclude private watchlists, user submissions and profile data. Verify deadlines and coverage before publication.

## Launch copy for owner review

**Name** — Lineup · meetlineup.app

**Tagline** — Find tech events worth your time in Athens

**Short description** — Lineup is an installable web app that scouts tech opportunities every morning and scores each one 0 to 10 for the individual, with a short reason explaining the score.

**Launch post**

Found a hackathon just after registration closed? Choose your city, interests and goals, and each morning Lineup checks public calendars, university announcements and community pages. You can see why an opportunity fits, save it and put the deadline on your calendar.

Athens has the most local coverage today. Other supported Greek cities are in beta. Try [Lineup](https://www.meetlineup.app/) and tell me which community calendar I should check next.

Use the same URL and description on owner-approved profiles. Share only with relevant communities that welcome submissions. Ask existing organizer contacts to check their directory entries before suggesting a link. Never imply a partnership without permission.
