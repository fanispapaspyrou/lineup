import { useCallback, useRef, useState } from "react";
import { Link } from "react-router";
import { EventCard } from "../components/EventCard.tsx";
import { InstallApp } from "../components/InstallApp.tsx";
import { LandingRoute } from "../components/LandingRoute.tsx";
import { accentLook, buttonBase, ghostLook, pageClass, Wordmark } from "../components/ui.tsx";
import { useSession } from "../lib/session-context.ts";
import { HOME_FAQS } from "../seo/content.ts";
import type { FeedEvent } from "../shared/api.ts";
import { useLandingMotion } from "./landing-motion.ts";

const STEPS = [
  { title: "Tell us what you're after", body: "City, interests and one goal. Thirty seconds." },
  { title: "We scout every morning", body: "Read once for everyone, facts checked on the page." },
  { title: "You get a score", body: "0 to 10 for you, with the reason why." },
];

const CALLOUTS = [
  { title: "Score out of 10", body: "Itemised: topic, payoff, hands-on, getting there." },
  { title: "Why it fits you", body: "One line, written for your profile." },
  { title: "Deadlines up front", body: "Checked on the event page, never guessed." },
  { title: "Who's going", body: "Opt in, and see who else is going." },
];

// Synthetic: the sample ticket on the landing, marked "Sample" beside it.
const SAMPLE_TICKET: FeedEvent = {
  id: -1,
  title: "Autonomous robotics cup",
  type: "competition",
  organiser: null,
  url: "https://example.com",
  registerUrl: null,
  startsAt: "2027-02-20T08:00:00Z",
  endsAt: "2027-02-21T16:00:00Z",
  timezone: "Europe/Athens",
  locationText: "Athens",
  city: "Athens",
  country: "Greece",
  isOnline: false,
  accessType: "application",
  applyDeadline: "2027-01-31T21:59:00Z",
  resultsDate: null,
  cost: null,
  travelSupport: null,
  prizes: null,
  eligibility: null,
  selectivity: null,
  summary: null,
  tags: [],
  unverifiedFields: [],
  tier: "local",
  score: 9,
  reason: "Your goal is to win a robotics competition this year, and it's in Athens.",
  scoreParts: { fit: 3, payoff: 3, handsOn: 2, logistics: 1, eligible: true },
  scoreSource: "llm",
  status: null,
  addedByMe: false,
  goingCount: 4,
};

const noop = () => undefined;

export function Landing() {
  const session = useSession();
  const signedIn = session.status === "signed-in";
  const primary = signedIn
    ? { to: "/app", label: "Open your lineup" }
    : { to: "/signup", label: "Get started" };
  const page = useRef<HTMLDivElement>(null);
  // The diagram starts scoring once the hero entrance hands over to it.
  const [routeReady, setRouteReady] = useState(false);
  const onRouteReady = useCallback(() => {
    setRouteReady(true);
  }, []);
  useLandingMotion(page, onRouteReady);

  return (
    <div ref={page} className="min-h-dvh overflow-x-clip">
      <main>
        <section className="pt-[env(safe-area-inset-top)]">
          <div className={pageClass}>
            <header data-hero-chrome className="flex min-h-16 items-center justify-between gap-4">
              <Wordmark />
              {!signedIn && (
                <Link
                  reloadDocument
                  to="/signin"
                  className="-mr-3 inline-flex min-h-11 items-center rounded-control px-3 font-semibold text-dim transition-colors duration-150 hover:bg-surface hover:text-fg"
                >
                  Sign in
                </Link>
              )}
            </header>

            <div className="grid grid-cols-1 gap-12 pb-16 pt-8 sm:pt-12 lg:grid-cols-12 lg:items-start lg:gap-8 lg:pb-20 lg:pt-12">
              {/* Pinned to the top, not centred: the route grows when its first reason lands, and a
                centred headline would jump with it. */}
              <div className="flex flex-col items-start gap-6 lg:col-span-5 lg:pr-6 lg:pt-14">
                <h1 data-hero-title className="type-display text-display-2xl lg:text-display-3xl">
                  Never miss the tech opportunities that matter.
                </h1>
                <p data-hero-rise className="max-w-md text-lg text-dim sm:text-xl">
                  Scouted every morning. Scored 0 to 10 for you, with the reason why.
                </p>
                <div data-hero-rise className="flex flex-wrap items-center gap-3 pt-2">
                  <Link
                    reloadDocument
                    to={primary.to}
                    className={`${buttonBase} ${accentLook} px-8`}
                  >
                    {primary.label}
                  </Link>
                  <InstallApp className={`${buttonBase} ${ghostLook}`} />
                </div>
              </div>
              <div data-hero-route className="lg:col-span-7 lg:pl-8">
                <LandingRoute canStart={routeReady} />
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="how" className="bg-surface">
          <div className={`${pageClass} flex flex-col gap-10 py-16 md:gap-14 lg:py-20`}>
            <h2
              id="how"
              data-section-title
              className="type-display text-display-xl lg:text-display-2xl"
            >
              How it works
            </h2>
            {/* Three stations on one line; the line draws as you scroll (landing-motion). */}
            <ol data-rail className="relative grid gap-10 md:grid-cols-3 md:gap-8">
              <span
                aria-hidden
                className="absolute bottom-0 left-[13px] top-0 w-1 bg-rule md:bottom-auto md:left-0 md:right-0 md:top-[13px] md:h-1 md:w-auto"
              >
                <span
                  data-rail-fill
                  className="absolute inset-0 origin-top bg-accent md:origin-left"
                />
              </span>
              {STEPS.map((step) => (
                <li key={step.title} data-reveal-item className="relative flex gap-5 md:flex-col">
                  <span
                    data-step-num
                    aria-hidden="true"
                    className="relative size-[30px] shrink-0 rounded-pill border-4 border-fg bg-accent transition-colors duration-300"
                  />
                  <span className="flex flex-col gap-1.5">
                    <span data-reveal-body className="type-display text-display-md">
                      {step.title}
                    </span>
                    <span data-reveal-body className="text-dim">
                      {step.body}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-labelledby="ticket">
          <div
            className={`${pageClass} grid grid-cols-1 gap-12 py-16 lg:grid-cols-12 lg:items-center lg:gap-8 lg:py-20`}
          >
            <div className="flex flex-col gap-8 lg:col-span-5">
              <h2
                id="ticket"
                data-section-title
                className="type-display text-display-xl lg:text-display-2xl"
              >
                Every ticket, at a glance
              </h2>
              <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
                {CALLOUTS.map((callout) => (
                  <div key={callout.title} data-reveal-item className="flex flex-col gap-1">
                    <dt data-reveal-body className="flex items-center gap-2.5 font-bold">
                      <span
                        aria-hidden="true"
                        className="size-3.5 shrink-0 rounded-pill border-[3px] border-fg"
                      />
                      {callout.title}
                    </dt>
                    <dd data-reveal-body className="pl-6 text-dim">
                      {callout.body}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
            <figure className="flex min-w-0 flex-col gap-3 lg:col-span-7 lg:pl-8">
              <div inert className="w-full max-w-lg lg:ml-auto">
                {/* The printer: a slot the sample ticket feeds out of when it scrolls in. */}
                <div
                  aria-hidden="true"
                  className="relative z-10 -mx-3 flex h-5 items-center gap-3 rounded-control bg-surface-2 px-3"
                >
                  {/* The slot glows warm while the paper feeds, then the glow fades out. */}
                  <span className="relative h-1 flex-1 rounded-pill bg-ground">
                    <span
                      data-printer-glow
                      className="absolute inset-0 rounded-pill bg-accent opacity-0 shadow-[0_0_10px_2px_var(--color-accent-soft)]"
                    />
                  </span>
                </div>
                {/* The slot clips the paper's top edge while it feeds; the paper itself moves. */}
                <div data-print className="-mt-2.5">
                  <div data-print-paper>
                    <ul>
                      <EventCard sample event={SAMPLE_TICKET} onStatus={noop} onOpen={noop} />
                    </ul>
                  </div>
                </div>
              </div>
              <figcaption className="type-data w-full max-w-lg text-right text-dim lg:ml-auto">
                Sample
              </figcaption>
            </figure>
          </div>
        </section>

        <section aria-labelledby="faq">
          <div className={`${pageClass} flex flex-col gap-8 py-16 lg:py-20`}>
            <h2
              id="faq"
              data-section-title
              className="type-display text-display-xl lg:text-display-2xl"
            >
              Frequently asked questions
            </h2>
            <div className="grid gap-6 md:grid-cols-2">
              {HOME_FAQS.map((faq) => (
                <section key={faq.question} data-reveal-item className="flex flex-col gap-2">
                  <h3 data-reveal-body className="type-display text-display-md">
                    {faq.question}
                  </h3>
                  <p data-reveal-body className="leading-relaxed text-dim">
                    {faq.answer}
                  </p>
                </section>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-surface">
          <div
            className={`${pageClass} flex flex-col items-center gap-8 py-16 text-center lg:py-24`}
          >
            <h2
              data-section-title
              className="type-display max-w-3xl text-display-xl lg:text-display-3xl"
            >
              Your lineup is ready in thirty seconds.
            </h2>
            <div data-reveal-item>
              <div data-reveal-body>
                <Link
                  reloadDocument
                  to={signedIn ? "/app" : "/signup"}
                  className={`${buttonBase} ${accentLook} px-8`}
                >
                  {signedIn ? "Go to your lineup" : "Create your lineup"}
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <footer>
        <div
          className={`${pageClass} flex items-center justify-between gap-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-dim`}
        >
          <Wordmark />
          <nav className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link
              reloadDocument
              to="/guides"
              className="inline-flex min-h-11 items-center underline hover:text-fg"
            >
              Guides
            </Link>
            <Link
              reloadDocument
              to="/hackathons"
              className="inline-flex min-h-11 items-center underline hover:text-fg"
            >
              Hackathons
            </Link>
            <Link
              reloadDocument
              to="/tech-opportunities-for-students"
              className="inline-flex min-h-11 items-center underline hover:text-fg"
            >
              Students
            </Link>
            <Link
              reloadDocument
              to="/privacy"
              className="inline-flex min-h-11 items-center underline hover:text-fg"
            >
              Privacy
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
