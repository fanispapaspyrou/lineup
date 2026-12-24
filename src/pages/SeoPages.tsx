import { Link } from "react-router";
import {
  inkLook,
  buttonBase,
  Masthead,
  mastLinkClass,
  pageClass,
  Wordmark,
} from "../components/ui.tsx";
import { EventCover } from "../components/EventCover.tsx";
import { SEO_DATE_LABEL, type SeoPageContent } from "../seo/content.ts";
import { ALL_SEO_PAGES } from "../seo/pages.ts";

/** The kind of event a guide is about, by a word in its address: it picks the guide's cover. */
const GUIDE_TYPES: readonly (readonly [string, string])[] = [
  ["erasmus", "erasmus"],
  ["deadline", "summer_school"],
  ["summer", "summer_school"],
  ["fellowship", "fellowship"],
  ["internship", "internship"],
  ["competition", "competition"],
  ["scoring", "competition"],
  ["scene", "conference"],
  ["hackathon", "hackathon"],
  ["tech-events", "meetup"],
  ["students", "scholarship"],
];

function GuideCover({ path }: { path: string }) {
  const type = GUIDE_TYPES.find(([word]) => path.includes(word))?.[1] ?? "conference";
  return <EventCover type={type} id={ALL_SEO_PAGES.findIndex((page) => page.path === path) + 1} />;
}

function InlineText({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\]\(\/[^)]+\))/g);
  return parts.map((part, index) => {
    const match = /^\[([^\]]+)\]\((\/[^)]+)\)$/.exec(part);
    if (match === null) return part;
    const label = match[1];
    const href = match[2];
    if (label === undefined || href === undefined) return part;
    return (
      <Link
        reloadDocument
        key={`${href}-${String(index)}`}
        to={href}
        className="font-semibold text-fg underline decoration-accent/60 underline-offset-2 hover:decoration-accent"
      >
        {match[1]}
      </Link>
    );
  });
}

function RelatedLinks({ page }: { page: SeoPageContent }) {
  return (
    <nav aria-labelledby="related" className="flex flex-col gap-4">
      <h2 id="related" className="type-display text-display-lg">
        Keep exploring
      </h2>
      <ul className="grid gap-3 md:grid-cols-3">
        {page.related.map((link) => (
          <li key={link.href}>
            <Link
              reloadDocument
              to={link.href}
              className="flex h-full flex-col gap-2 rounded-card border border-rule bg-surface p-5 transition-colors duration-150 hover:border-fg/50 hover:bg-surface-2"
            >
              <span className="font-bold text-fg">{link.label}</span>
              <span className="text-sm text-dim">{link.description}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SeoPage({ page }: { page: SeoPageContent }) {
  return (
    <div className="min-h-dvh">
      <Masthead>
        <Link reloadDocument to="/guides" className={mastLinkClass}>
          Guides
        </Link>
        <Link reloadDocument to="/signup" className={`${buttonBase} ${inkLook}`}>
          Get started
        </Link>
      </Masthead>
      <main className={`${pageClass} flex max-w-4xl flex-col gap-12 pb-20 pt-8 sm:pt-12`}>
        <nav aria-label="Breadcrumb" className="text-sm text-dim">
          <ol className="flex flex-wrap items-center gap-2">
            {page.breadcrumbs.map((crumb, index) => (
              <li key={crumb.label} className="flex items-center gap-2">
                {index > 0 && <span aria-hidden="true">/</span>}
                {crumb.href === undefined ? (
                  <span aria-current="page" className="text-fg">
                    {crumb.label}
                  </span>
                ) : (
                  <Link reloadDocument to={crumb.href} className="underline hover:text-fg">
                    {crumb.label}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </nav>

        <header className="flex flex-col gap-5">
          <h1 className="type-display text-display-2xl sm:text-display-3xl">{page.heading}</h1>
          <p className="max-w-[65ch] text-lg leading-relaxed text-dim sm:text-xl">
            <InlineText text={page.intro} />
          </p>
          <p className="text-dim">Last updated {SEO_DATE_LABEL}</p>
          <div className="mt-3 aspect-[2/1] overflow-hidden rounded-card sm:aspect-[3/1]">
            <GuideCover path={page.path} />
          </div>
        </header>

        {page.sections.map((section) => (
          <section
            key={section.heading}
            aria-labelledby={section.heading.replaceAll(" ", "-").toLowerCase()}
            className="flex flex-col gap-4"
          >
            <h2
              id={section.heading.replaceAll(" ", "-").toLowerCase()}
              className="type-display text-display-xl"
            >
              {section.heading}
            </h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph} className="max-w-[65ch] leading-relaxed text-fg-soft">
                <InlineText text={paragraph} />
              </p>
            ))}
            {section.sources !== undefined && (
              <ul className="flex max-w-[65ch] flex-col gap-3">
                {section.sources.map(({ label, href, description }) => (
                  <li key={href}>
                    <a
                      href={href}
                      referrerPolicy="no-referrer"
                      className="font-semibold underline decoration-accent underline-offset-2"
                    >
                      {label}
                    </a>
                    {" — "}
                    {description}
                  </li>
                ))}
              </ul>
            )}
            {section.bullets !== undefined && (
              <ul className="flex max-w-[65ch] list-disc flex-col gap-2 pl-5 leading-relaxed marker:text-fg">
                {section.bullets.map((bullet) => (
                  <li key={bullet}>
                    <InlineText text={bullet} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}

        <section
          aria-labelledby="faq"
          className="flex flex-col gap-5 rounded-card bg-surface-2 p-5 sm:p-8"
        >
          <h2 id="faq" className="type-display text-display-xl">
            Frequently asked questions
          </h2>
          <div className="flex flex-col gap-6">
            {page.faqs.map((faq) => (
              <section key={faq.question} className="flex flex-col gap-2">
                <h3 className="type-display text-display-md">{faq.question}</h3>
                <p className="max-w-[65ch] leading-relaxed text-dim">{faq.answer}</p>
              </section>
            ))}
          </div>
        </section>

        <RelatedLinks page={page} />

        <section className="on-ink flex flex-col items-start gap-5 rounded-card px-6 py-10 sm:px-10 sm:py-14">
          <h2 className="type-display text-display-xl">Get your personal lineup</h2>
          <p className="max-w-xl leading-relaxed text-fg-soft">
            Set your city, formats, interests and goals once. Lineup scouts every morning and shows
            the opportunities most worth your time, with the reason behind each score.
          </p>
          <Link
            reloadDocument
            to="/signup"
            className={`${buttonBase} bg-paper text-ink hover:bg-paper/90`}
          >
            Get started
          </Link>
        </section>
      </main>
      <footer>
        <div
          className={`${pageClass} flex flex-wrap items-center justify-between gap-4 py-4 text-dim`}
        >
          <Wordmark />
          <nav className="flex flex-wrap items-center gap-4">
            <Link reloadDocument to="/guides" className="underline hover:text-fg">
              Guides
            </Link>
            <Link
              reloadDocument
              to="/tech-opportunities-for-students"
              className="underline hover:text-fg"
            >
              Students
            </Link>
            <Link reloadDocument to="/privacy" className="underline hover:text-fg">
              Privacy
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

export function SeoIndexPage() {
  return (
    <div className="min-h-dvh">
      <Masthead>
        <Link reloadDocument to="/signup" className={`${buttonBase} ${inkLook}`}>
          Get started
        </Link>
      </Masthead>
      <main className={`${pageClass} flex flex-col gap-12 pb-20 pt-8 sm:pt-12`}>
        <header className="flex flex-col gap-5">
          <h1 className="type-display text-display-2xl sm:text-display-3xl">
            Tech opportunity guides
          </h1>
          <p className="max-w-[65ch] text-lg leading-relaxed text-dim sm:text-xl">
            Practical guides to hackathons, student opportunities, Athens tech events, fellowships,
            deadlines and the scoring method Lineup uses to rank each opportunity for you.
          </p>
          <p className="text-dim">Last updated {SEO_DATE_LABEL}</p>
        </header>
        <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {ALL_SEO_PAGES.map((page) => (
            <li key={page.path}>
              <Link
                reloadDocument
                to={page.path}
                className="group flex h-full flex-col gap-2 rounded-card"
              >
                <span className="mb-1.5 aspect-[2/1] overflow-hidden rounded-card">
                  <span className="block size-full transition-transform duration-500 ease-out motion-safe:group-hover:scale-105">
                    <GuideCover path={page.path} />
                  </span>
                </span>
                <span className="text-xl font-semibold leading-snug tracking-tight">
                  {page.heading}
                </span>
                <span className="leading-relaxed text-dim">{page.description}</span>
              </Link>
            </li>
          ))}
        </ul>
        <section className="on-ink flex flex-col items-start gap-5 rounded-card px-6 py-10 sm:px-10 sm:py-14">
          <h2 className="type-display text-display-xl">Find your next opportunity</h2>
          <p className="max-w-xl leading-relaxed text-fg-soft">
            The guides explain the strategy. Lineup does the daily scouting, checking and scoring
            for your own city, interests, goals and constraints.
          </p>
          <Link
            reloadDocument
            to="/signup"
            className={`${buttonBase} bg-paper text-ink hover:bg-paper/90`}
          >
            Get started
          </Link>
        </section>
      </main>
      <footer>
        <div
          className={`${pageClass} flex flex-wrap items-center justify-between gap-4 py-4 text-dim`}
        >
          <Wordmark />
          <nav className="flex flex-wrap items-center gap-4">
            <Link reloadDocument to="/hackathons" className="underline hover:text-fg">
              Hackathons
            </Link>
            <Link reloadDocument to="/privacy" className="underline hover:text-fg">
              Privacy
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
