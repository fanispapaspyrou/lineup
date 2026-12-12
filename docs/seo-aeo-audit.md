# Lineup SEO, AEO and GEO audit

Date: 2026-12-12
Scope: traditional search, AI answer engines and crawler access for `https://www.meetlineup.app`.

## Executive summary

Before this branch, the public site was a client-rendered single-page application. Every meaningful route, including `/robots.txt` and `/sitemap.xml`, resolved to the same small JavaScript shell. The raw HTML contained almost none of the marketing copy. That is a critical visibility problem for traditional crawlers with limited rendering budgets and for most AI answer-engine crawlers, including ChatGPT, Claude and Perplexity fetchers, which generally do not execute a full client-side React application.

This branch implements the highest-impact fix without migrating frameworks: build-time prerendering of public content routes, real crawler files, route-specific metadata, structured data, answer-first copy and an expanding catalogue of topical guides and articles. The authenticated application remains client-rendered and private.

## Initial findings

| Area               | Finding                                                                                                                                                             | Severity |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------: |
| Rendering          | `/` initially served about 1.4 KB of shell HTML and no meaningful landing copy before JavaScript.                                                                   | Critical |
| robots.txt         | `/robots.txt` returned the SPA HTML fallback, not crawler directives.                                                                                               | Critical |
| Sitemap            | `/sitemap.xml` returned the SPA HTML fallback, not XML.                                                                                                             | Critical |
| AI crawlers        | GPTBot, ChatGPT-User, ClaudeBot and Perplexity-style fetchers could receive a 200 response but not the actual copy.                                                 | Critical |
| Metadata           | No canonical, Open Graph or Twitter card metadata was present.                                                                                                      |     High |
| Structured data    | No visible JSON-LD for the organization, web application or FAQs.                                                                                                   |     High |
| Content surface    | Only the landing page and privacy page existed. There was no non-brand topical content for queries such as hackathons in Athens or tech opportunities for students. |     High |
| Index control      | Auth, onboarding, source-management and internal app-shell routes had no explicit noindex treatment.                                                                |   Medium |
| Redirects          | `http://meetlineup.app` reached the canonical HTTPS www host in two hops rather than one.                                                                           |      Low |
| Entity consistency | The product has limited off-site entity corroboration, and `meetlineup.com` historically referred to a different, older Lineup product.                             |   Medium |

## Implemented in this branch

1. **Build-time prerendering**
   - `/`, `/privacy`, `/guides` and every page in the data-driven SEO catalogue are rendered to static HTML during `npm run build`.
   - The authenticated app shell is preserved separately as `app-shell.html` for Vercel fallback routes.
   - Hydration only occurs when the prerendered path matches the current path; private routes still mount a fresh client application.
   - The service worker precache revision for `index.html` is repaired after prerendering so cache validation does not fail.
   - Service-worker navigation fallback excludes the prerendered public routes, preventing the homepage HTML from being substituted for guide pages after installation.

2. **Crawler infrastructure**
   - Added a real `public/robots.txt` allowing search and AI answer-engine crawling while excluding API and analytics endpoints.
   - Build now emits a real `dist/sitemap.xml` covering the indexable public routes.
   - Added a concise `public/llms.txt` as a low-cost AI discovery hedge.

3. **Metadata and sharing**
   - Route-specific titles and meta descriptions.
   - Canonical URLs on every prerendered page.
   - Open Graph and Twitter card metadata.
   - A dedicated 1200×630 `public/og.png` social card in the existing visual style.

4. **Structured data**
   - JSON-LD is present in the initial HTML before JavaScript.
   - Homepage: `Organization`, `WebSite`, `WebApplication` and `FAQPage`.
   - Guides: `WebPage`, `FAQPage` and `BreadcrumbList` where applicable.
   - Articles: `Article`, `FAQPage` and `BreadcrumbList`.
   - Guides index: `CollectionPage` with an `ItemList` of the catalogue.
   - The schema reflects visible page copy; no reviews, ratings, prices or unverifiable claims were added.

5. **Answer-first content**
   - The landing page now includes a visible FAQ aligned with the homepage FAQ schema.
   - Added substantive, indexable core guides:
     - `/hackathons`
     - `/hackathons/athens`
     - `/tech-opportunities-for-students`
   - Expanded the catalogue with high-intent category and product pages:
     - `/hackathons/greece`
     - `/tech-events/athens`
     - `/hackathons-for-students`
     - `/online-hackathons`
     - `/fellowships`
     - `/tech-competitions`
     - `/ai-hackathons`
     - `/how-scoring-works`
     - `/hackathon-deadline-tracker`
     - `/internships-for-students`
     - `/erasmus-and-exchanges`
   - Added two editorial articles:
     - `/guides/how-to-choose-a-hackathon`
     - `/guides/athens-tech-scene`
     - `/guides/thessaloniki-tech-scene` (beta)
     - `/guides/erasmus-deadlines`
     - `/guides/application-deadlines`
     - `/guides/summer-programmes`
   - Added `/guides` as an internal-linking hub for the full catalogue.
   - Copy is chunked into self-contained sections with direct answers, headings, bullets, FAQs, inline internal links and clear product claims.
   - Claims are constrained to implemented product behavior. The guides explicitly say unsupported facts are marked unverified rather than guessed.
   - `docs/seo-content-roadmap.md` separates implemented pages from future editorial, programmatic and off-page work.

6. **Index control**
   - `X-Robots-Tag: noindex, nofollow` headers for auth, onboarding, app, sources and the internal app-shell route.
   - `robots.txt` allows crawling of private route shells to expose the noindex directive.

## Why this matters for AI search

Major AI crawlers and user-triggered fetchers often retrieve raw HTML rather than running a complete browser. The prerendered pages now expose the core answer, product definition, evidence-oriented claims, FAQs, internal links and schema in the initial response. This improves the chance that answer engines can:

- understand what Lineup is,
- cite the correct page for hackathon and student-opportunity queries,
- distinguish Lineup from unrelated products with the same name,
- quote concise answer passages without hallucinating missing details.

`llms.txt` is included, but it is not treated as a primary ranking lever. The durable levers are crawlable HTML, useful content, schema, consistent entities and external references.

## Verification performed

- `npm run check`: passed, including typecheck, lint, the unit tests and production build.
- Prerender output inspected:
  - homepage HTML grew from the former shell size to roughly 28 KB and contains the landing copy;
  - each guide/article HTML file contains route-specific copy;
  - each page has exactly one canonical tag and one JSON-LD script.
- Service worker revision for prerendered `index.html` verified against its MD5 hash.
- Browser smoke test confirmed the prerendered pages load with correct titles and route content.
- A negative unit test confirms the service-worker revision repair fails if the expected precache entry is absent.

## Manual follow-ups after deployment

1. Verify production responses with JavaScript disabled or curl:
   - `/` contains landing copy in raw HTML;
   - `/robots.txt` is `text/plain` and contains the sitemap line;
   - `/sitemap.xml` is XML;
   - guide routes return their own titles and copy;
   - `/signup` and `/app` include `X-Robots-Tag: noindex, nofollow`.
2. Validate rich results in Google Rich Results Test and schema.org validator.
3. Validate the social card with Open Graph/Twitter debugging tools.
4. Add and verify the domain in Google Search Console and Bing Webmaster Tools.
5. Submit `https://www.meetlineup.app/sitemap.xml` in both tools.
6. Inspect indexing after deployment: `site:meetlineup.app`, URL Inspection, Bing URL inspection.
7. If Vercel exposes the project on a `.vercel.app` host, redirect that host to `https://www.meetlineup.app` or otherwise prevent duplicate indexing.
8. Change the HTTP apex redirect to a single hop to the final HTTPS www URL if the Vercel/domain setup permits it.
9. Build entity consistency off-site: GitHub organization/profile, Product Hunt or launch page when ready, relevant directories, social profiles, and a small number of genuine community references. Use the same product name, domain and description everywhere.
10. Consider adding markdown alternates only after measuring AI-crawler demand. They are a speculative, low-priority experiment compared with the work completed here.

## Measurement plan

SEO and AI search changes take time. Baseline the following before expecting movement:

- Google Search Console impressions, clicks and indexed pages.
- Bing Webmaster Tools impressions and indexing.
- Server or Vercel logs for `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `Claude-User`, `PerplexityBot` and `Perplexity-User` hits.
- Manual prompts in ChatGPT, Claude, Perplexity and Copilot for:
  - “What is Lineup meetlineup.app?”
  - “Athens hackathons for students”
  - “tech opportunities for students in Greece”
  - “hackathon discovery app scored for me”

## Release checks

The private application and authentication routes serve a separate noindex shell online and through the service worker. Crawlers may fetch the shell to read the directive. Unknown paths return 404. Public guide links load the destination document to keep the title, canonical URL and structured data together. The build hashes both final HTML entry points.
