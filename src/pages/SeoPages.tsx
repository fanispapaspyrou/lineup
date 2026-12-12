import { Link } from "react-router";
import {
  accentLook,
  buttonBase,
  Masthead,
  mastLinkClass,
  pageClass,
  Wordmark,
} from "../components/ui.tsx";
import { SEO_DATE_LABEL, type SeoPageContent } from "../seo/content.ts";
import { ALL_SEO_PAGES } from "../seo/pages.ts";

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
        <Link to="/guides" className={mastLinkClass}>
          Guides
        </Link>
        <Link to="/signup" className={mastLinkClass}>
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
                  <Link to={crumb.href} className="underline hover:text-fg">
                    {crumb.label}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </nav>

        <header className="flex flex-col gap-5">
          <h1 className="type-display text-display-2xl sm:text-display-3xl">{page.heading}</h1>
          <p className="max-w-3xl text-lg leading-relaxed text-dim sm:text-xl">{page.intro}</p>
          <p className="type-data text-sm text-dim">Last updated {SEO_DATE_LABEL}</p>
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
              <p key={paragraph} className="max-w-3xl leading-relaxed text-fg-soft">
                <InlineText text={paragraph} />
              </p>
            ))}
            {section.bullets !== undefined && (
              <ul className="flex max-w-3xl list-disc flex-col gap-2 pl-5 leading-relaxed marker:text-accent">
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
          className="flex flex-col gap-5 rounded-card bg-surface p-6 sm:p-8"
        >
          <h2 id="faq" className="type-display text-display-xl">
            Frequently asked questions
          </h2>
          <div className="flex flex-col gap-6">
            {page.faqs.map((faq) => (
              <section key={faq.question} className="flex flex-col gap-2">
                <h3 className="type-display text-display-md">{faq.question}</h3>
                <p className="max-w-3xl leading-relaxed text-dim">{faq.answer}</p>
              </section>
            ))}
          </div>
        </section>

        <RelatedLinks page={page} />

        <section className="flex flex-col items-start gap-5 rounded-card border border-accent/35 bg-accent/10 p-6 sm:p-8">
          <h2 className="type-display text-display-xl">Get your personal lineup</h2>
          <p className="max-w-2xl leading-relaxed text-fg-soft">
            Set your city, formats, interests and goals once. Lineup scouts every morning and shows
            the opportunities most worth your time, with the reason behind each score.
          </p>
          <Link to="/signup" className={`${buttonBase} ${accentLook} px-8`}>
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
            <Link to="/guides" className="underline hover:text-fg">
              Guides
            </Link>
            <Link to="/tech-opportunities-for-students" className="underline hover:text-fg">
              Students
            </Link>
            <Link to="/privacy" className="underline hover:text-fg">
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
        <Link to="/signup" className={mastLinkClass}>
          Get started
        </Link>
      </Masthead>
      <main className={`${pageClass} flex max-w-5xl flex-col gap-10 pb-20 pt-8 sm:pt-12`}>
        <header className="flex flex-col gap-5">
          <p className="type-data text-sm uppercase tracking-wide text-accent">Lineup guides</p>
          <h1 className="type-display text-display-2xl sm:text-display-3xl">
            Guides to finding tech opportunities worth your time
          </h1>
          <p className="max-w-3xl text-lg leading-relaxed text-dim sm:text-xl">
            Practical guides to hackathons, student opportunities, Athens tech events, fellowships,
            deadlines and the scoring method Lineup uses to rank each opportunity for you.
          </p>
          <p className="type-data text-sm text-dim">Last updated {SEO_DATE_LABEL}</p>
        </header>
        <ul className="grid gap-4 md:grid-cols-2">
          {ALL_SEO_PAGES.map((page) => (
            <li key={page.path}>
              <Link
                to={page.path}
                className="flex h-full flex-col gap-3 rounded-card border border-rule bg-surface p-6 transition-colors duration-150 hover:border-fg/50 hover:bg-surface-2"
              >
                <span className="type-data text-xs uppercase tracking-wide text-accent">
                  {page.kind === "article" ? "Article" : "Guide"}
                </span>
                <span className="type-display text-display-md">{page.heading}</span>
                <span className="text-sm leading-relaxed text-dim">{page.description}</span>
              </Link>
            </li>
          ))}
        </ul>
        <section className="flex flex-col items-start gap-5 rounded-card border border-accent/35 bg-accent/10 p-6 sm:p-8">
          <h2 className="type-display text-display-xl">Turn reading into a personal lineup</h2>
          <p className="max-w-2xl leading-relaxed text-fg-soft">
            The guides explain the strategy. Lineup does the daily scouting, checking and scoring
            for your own city, interests, goals and constraints.
          </p>
          <Link to="/signup" className={`${buttonBase} ${accentLook} px-8`}>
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
            <Link to="/hackathons" className="underline hover:text-fg">
              Hackathons
            </Link>
            <Link to="/privacy" className="underline hover:text-fg">
              Privacy
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
