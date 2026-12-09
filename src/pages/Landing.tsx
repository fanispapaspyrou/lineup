import { useCallback, useRef, useState } from "react";
import { Link } from "react-router";
import { InstallApp } from "../components/InstallApp.tsx";
import { LandingBill } from "../components/LandingBill.tsx";
import { buttonBase, Wordmark } from "../components/ui.tsx";
import { useSession } from "../lib/session-context.ts";
import { useLandingMotion } from "./landing-motion.ts";

const STEPS = [
  {
    title: "Tell us what you're after",
    body: "Your city, how you'll go, a few interests and one goal. Thirty seconds.",
  },
  {
    title: "We scout every morning",
    body: "Curated sources are read once for everyone. Dates, deadlines and prizes come with evidence from the page.",
  },
  {
    title: "Everything gets a score",
    body: "Your best matches are scored 0 to 10 with one line on why they fit, and sit at the top of your lineup.",
  },
];

const EXTRAS = [
  {
    title: "Nothing guessed",
    body: "If a fact couldn't be checked on the event page, the card says so.",
  },
  {
    title: "Add anything by link",
    body: "Paste a page you found yourself. It's read, scored and added in seconds.",
  },
  {
    title: "See who's going",
    body: "Opt in, and signed-in members see your name and link on what you're going to. Off by default.",
  },
  {
    title: "Your 8+ matches by email",
    body: "A daily or weekly digest of what is worth your time. Or none at all.",
  },
];

export function Landing() {
  const session = useSession();
  const signedIn = session.status === "signed-in";
  const primary = signedIn
    ? { to: "/app", label: "Open your lineup" }
    : { to: "/signup", label: "Get started" };
  const page = useRef<HTMLDivElement>(null);
  // The bill starts scoring once the hero entrance hands over to it.
  const [billReady, setBillReady] = useState(false);
  const onBillReady = useCallback(() => {
    setBillReady(true);
  }, []);
  useLandingMotion(page, onBillReady);

  return (
    <div ref={page} className="min-h-dvh">
      <main>
        <section className="bg-accent text-ink">
          <div className="mx-auto flex w-full max-w-6xl flex-col px-4 pb-12 pt-[env(safe-area-inset-top)] sm:px-6 lg:pb-20">
            <header data-hero-chrome className="flex min-h-16 items-center justify-between gap-4">
              <Wordmark onAccent />
              {!signedIn && (
                <Link
                  to="/signin"
                  className="inline-flex min-h-11 items-center rounded-control px-3 font-semibold transition-colors duration-150 hover:bg-ink/10"
                >
                  Sign in
                </Link>
              )}
            </header>

            <div className="grid gap-10 pt-4 sm:pt-8 lg:grid-cols-[1fr_minmax(0,34rem)] lg:items-start lg:gap-16 lg:pt-10">
              <div className="flex flex-col items-start gap-5 sm:gap-7 lg:pt-4">
                <h1 data-hero-title className="font-bill text-bill-2xl sm:text-bill-4xl">
                  Never miss the tech opportunities that matter.
                </h1>
                <p data-hero-rise className="max-w-md text-lg sm:text-xl">
                  Hackathons, fellowships, conferences and meetups in tech, scouted every morning
                  and scored 0 to 10 for you, with the reason why.
                </p>
                <div data-hero-rise className="flex flex-wrap items-center gap-3">
                  <Link
                    to={primary.to}
                    className={`${buttonBase} bg-ink px-8 text-paper hover:bg-ink-soft`}
                  >
                    {primary.label}
                  </Link>
                  <InstallApp
                    className={`${buttonBase} border-2 border-ink text-ink hover:bg-ink/10`}
                  />
                </div>
              </div>
              <div data-hero-bill>
                <LandingBill canStart={billReady} />
              </div>
            </div>
          </div>
        </section>

        <div className="mx-auto flex w-full max-w-6xl flex-col gap-20 px-4 py-20 sm:px-6 lg:gap-28 lg:py-28">
          <section aria-labelledby="how" className="grid gap-8 lg:grid-cols-[1fr_2fr] lg:gap-16">
            <h2 id="how" data-section-title className="font-bill text-bill-2xl sm:text-bill-3xl">
              How it works
            </h2>
            <ol data-rail className="relative flex flex-col">
              {/* The rail runs behind the numerals; the fill is drawn by scroll (landing-motion). */}
              <span
                aria-hidden
                className="absolute inset-y-0 left-5 w-0.5 -translate-x-1/2 bg-line sm:left-7"
              >
                <span data-rail-fill className="absolute inset-0 origin-top bg-accent" />
              </span>
              {STEPS.map((step, index) => (
                <li key={step.title} data-reveal-item className="flex gap-5 sm:gap-8">
                  <span className="relative w-10 shrink-0 pt-6 text-center sm:w-14">
                    <span
                      data-step-num
                      className="inline-block bg-paper py-2 font-bill text-bill-2xl leading-numeral text-accent-ink transition-colors duration-300 sm:text-bill-3xl"
                    >
                      {index + 1}
                    </span>
                  </span>
                  <span className="relative flex flex-1 flex-col gap-2 pt-6 pb-8">
                    <span
                      data-rule
                      aria-hidden
                      className="absolute inset-x-0 top-0 h-0.5 origin-left bg-ink"
                    />
                    <span data-reveal-body className="font-bill text-bill-md sm:text-bill-lg">
                      {step.title}
                    </span>
                    <span data-reveal-body className="max-w-xl text-muted">
                      {step.body}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="extras" className="grid gap-8 lg:grid-cols-[1fr_2fr] lg:gap-16">
            <h2 id="extras" data-section-title className="font-bill text-bill-2xl sm:text-bill-3xl">
              Also on the bill
            </h2>
            <dl className="grid gap-x-10 sm:grid-cols-2">
              {EXTRAS.map((extra) => (
                <div
                  key={extra.title}
                  data-reveal-item
                  className="relative flex flex-col gap-1.5 py-5"
                >
                  <span
                    data-rule
                    aria-hidden
                    className="absolute inset-x-0 top-0 h-px origin-left bg-ink"
                  />
                  <dt data-reveal-body className="font-bill text-bill-md">
                    {extra.title}
                  </dt>
                  <dd data-reveal-body className="text-muted">
                    {extra.body}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        <section className="bg-ink text-paper">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-7 px-4 py-16 sm:px-6 lg:flex-row lg:items-end lg:justify-between lg:py-20">
            <h2 data-section-title className="max-w-2xl font-bill text-bill-2xl sm:text-bill-3xl">
              Your lineup is ready in thirty seconds.
            </h2>
            <div data-reveal-item className="shrink-0">
              <div data-reveal-body>
                <Link
                  to={signedIn ? "/app" : "/signup"}
                  className={`${buttonBase} shrink-0 bg-accent px-8 text-ink hover:bg-accent/90`}
                >
                  {signedIn ? "Go to your lineup" : "Create your lineup"}
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <footer className="bg-ink">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 border-t border-paper/20 px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-muted-on-ink sm:px-6">
          <Wordmark onInk />
          <Link to="/privacy" className="underline hover:text-paper">
            Privacy
          </Link>
        </div>
      </footer>
    </div>
  );
}
