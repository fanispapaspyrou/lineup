import { useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { InstallApp } from "../components/InstallApp.tsx";
import { SampleLineup, TicketHand } from "../components/SampleLineup.tsx";
import { buttonBase, ghostLook, inkLook, Wordmark } from "../components/ui.tsx";
import { useSession } from "../lib/session-context.ts";
import { HOME_FAQS } from "../seo/content.ts";
import { useLandingMotion } from "./landing-motion.ts";

/** The poster runs edge to edge: one pair of margins, no centred column. */
const bleed = "mx-auto w-full max-w-[112rem] px-4 sm:px-6 lg:px-8";
const verb = "type-display text-[25vw] leading-[0.8] md:text-[12.5vw] lg:text-[15vw]";

const PARTS = [
  { label: "Topic fit", got: 3, max: 3, why: "It's one of the interests you picked." },
  { label: "Payoff", got: 3, max: 3, why: "A real prize, money, or people worth meeting." },
  { label: "Hands-on", got: 2, max: 2, why: "You build something, not only listen." },
  { label: "Getting there", got: 1, max: 2, why: "Near you, online, or with the trip paid for." },
];

const KINDS = [
  {
    to: "/hackathons",
    name: "Hackathons",
    body: "In Greece and beyond, from one night to a week.",
  },
  {
    to: "/online-hackathons",
    name: "Online builds",
    body: "Join from home, if the prize is worth it.",
  },
  {
    to: "/tech-competitions",
    name: "Competitions",
    body: "Robotics, security, data and algorithms.",
  },
  { to: "/fellowships", name: "Fellowships", body: "Funded programmes, matched to your stage." },
  {
    to: "/internships-for-students",
    name: "Internships",
    body: "Student roles you can still apply to.",
  },
  {
    to: "/erasmus-and-exchanges",
    name: "Erasmus+",
    body: "Exchanges and projects with travel covered.",
  },
];

const CALENDAR = [
  { day: "10", month: "Oct", what: "Apply by", title: "Founder fellowship, autumn cohort" },
  { day: "15", month: "Oct", what: "Starts", title: "48-hour AI build sprint" },
  { day: "31", month: "Oct", what: "Apply by", title: "Autonomous robotics cup" },
];

/** A full-bleed panel that opens with one giant verb. */
function VerbPanel({
  title,
  body,
  className,
  children,
}: {
  title: string;
  body: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <section className={className}>
      <div className={`${bleed} grid gap-8 py-16 md:grid-cols-2 md:gap-12 lg:py-28`}>
        <div className="flex flex-col gap-6 md:justify-between">
          <h2 data-section-title className={verb}>
            {title}
          </h2>
          <p data-reveal className="max-w-[34ch] text-xl sm:text-2xl">
            {body}
          </p>
        </div>
        <div className="flex min-w-0 flex-col justify-end">{children}</div>
      </div>
    </section>
  );
}

export function Landing() {
  const session = useSession();
  const signedIn = session.status === "signed-in";
  const page = useRef<HTMLDivElement>(null);
  useLandingMotion(page);

  return (
    <div ref={page} className="min-h-dvh overflow-x-clip">
      <main>
        <section className="on-amber pt-[env(safe-area-inset-top)]">
          <div className={`${bleed} pb-10 lg:pb-14`}>
            <header className="relative z-10 flex min-h-14 items-center justify-between gap-4">
              <Wordmark />
              {!signedIn && (
                <Link
                  reloadDocument
                  to="/signin"
                  className="inline-flex min-h-11 items-center font-semibold decoration-2 underline-offset-4 hover:underline"
                >
                  Sign in
                </Link>
              )}
            </header>
            <h1
              data-hero-title
              className="type-display -ml-[0.03em] pb-[0.06em] pt-3 text-[26vw] leading-[0.8] md:text-[14vw] min-[112rem]:text-[15.6rem]"
            >
              Worth your weekend?
            </h1>
            <div className="grid gap-9 pt-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-12 lg:pt-7">
              <div className="flex flex-col items-start gap-6">
                <p data-hero-rise className="max-w-[34ch] text-xl leading-snug lg:text-2xl">
                  Lineup scouts hackathons, fellowships and tech events every morning, then scores
                  each one 0 to 10 for you, with the reason why.
                </p>
                <div data-hero-rise className="flex w-full flex-wrap gap-3">
                  <Link
                    reloadDocument
                    to={signedIn ? "/app" : "/signup"}
                    className={`${buttonBase} ${inkLook} min-h-14 px-8 text-lg max-sm:w-full`}
                  >
                    {signedIn ? "Open your lineup" : "Get started"}
                  </Link>
                  <InstallApp className={`${buttonBase} ${ghostLook} min-h-14 max-sm:w-full`} />
                </div>
              </div>
              <SampleLineup />
            </div>
          </div>
        </section>

        <VerbPanel
          className="on-ink"
          title="We scout."
          body="Every morning, across the places tech events get posted. Each event page is read once for everyone, and a date we can't find on it is marked unverified, never guessed."
        >
          <ul className="type-display text-[13vw] leading-[0.86] md:text-[6.4vw]">
            {["Devpost", "MLH", "Luma", "CTFtime", "developers.events", "+ pages you add"].map(
              (source, index) => (
                <li key={source} data-slide className={index === 5 ? "text-accent" : ""}>
                  {source}
                </li>
              ),
            )}
          </ul>
        </VerbPanel>

        <VerbPanel
          className="bg-paper"
          title="We score."
          body="Ten points across four questions, asked with your interests, goal and city in mind. If you're not eligible, it scores zero."
        >
          <dl data-ui className="flex flex-col gap-6">
            {PARTS.map((part) => (
              <div key={part.label} data-reveal className="flex flex-col gap-2">
                <div className="flex items-end justify-between gap-4">
                  <dt className="type-display text-display-lg">{part.label}</dt>
                  <dd className="type-display text-display-lg tabular-nums">
                    {part.got}/{part.max}
                  </dd>
                </div>
                <div aria-hidden="true" className="flex gap-1.5">
                  {Array.from({ length: part.max }, (_, index) => (
                    <span
                      key={index}
                      data-punch
                      className={`h-7 flex-1 origin-left ${index < part.got ? "bg-accent" : "bg-surface-2"}`}
                    />
                  ))}
                </div>
                <dd>{part.why}</dd>
              </div>
            ))}
          </dl>
        </VerbPanel>

        <VerbPanel
          className="on-amber"
          title="You go."
          body="Save it, mark it Going, or put the deadline in your calendar. Your best new matches can also reach you by email."
        >
          <ul data-ui className="flex flex-col gap-3">
            {CALENDAR.map((entry) => (
              <li key={entry.title} data-reveal className="flex bg-paper text-ink">
                <span className="flex w-24 shrink-0 flex-col bg-ink text-center text-paper sm:w-32">
                  <span className="pt-2 font-bold text-accent">{entry.month}</span>
                  <span className="type-display pb-3 pt-1 text-[4rem] leading-[0.8] tabular-nums sm:text-[5rem]">
                    {entry.day}
                  </span>
                </span>
                <span className="flex min-w-0 flex-col justify-center gap-1 px-4 sm:px-6">
                  <span className="font-bold">{entry.what}</span>
                  <span className="type-display text-display-md lg:text-display-lg">
                    {entry.title}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </VerbPanel>

        <section aria-labelledby="kinds" className="py-16 lg:py-28">
          <h2
            id="kinds"
            data-section-title
            className={`${bleed} type-display pb-8 text-display-xl lg:pb-12 lg:text-display-2xl`}
          >
            What gets scored
          </h2>
          <ul>
            {KINDS.map((kind) => (
              <li key={kind.to} data-slide>
                <Link
                  reloadDocument
                  to={kind.to}
                  className="kind-row block focus-visible:-outline-offset-4"
                >
                  <span
                    className={`${bleed} grid items-center gap-x-12 gap-y-1 py-2 md:grid-cols-2 lg:py-3`}
                  >
                    <span className="type-display text-[17vw] leading-[0.86] md:text-[9vw] lg:text-[8vw]">
                      {kind.name}
                    </span>
                    <span className="text-lg lg:text-2xl">{kind.body}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="faq" className="bg-paper">
          <h2
            id="faq"
            data-section-title
            className={`${bleed} type-display pb-8 pt-16 text-display-xl lg:pt-28 lg:text-display-2xl`}
          >
            Fair questions
          </h2>
          {HOME_FAQS.map((faq, index) => (
            <div key={faq.question} className={index % 2 === 0 ? "bg-surface-2" : "bg-paper"}>
              <div
                data-reveal
                className={`${bleed} grid gap-3 py-8 md:grid-cols-2 md:gap-12 lg:py-12`}
              >
                <h3 className="type-display text-display-lg lg:text-display-xl">{faq.question}</h3>
                <p className="max-w-[62ch] text-lg">{faq.answer}</p>
              </div>
            </div>
          ))}
        </section>

        <section className="on-ink">
          <div
            className={`${bleed} grid items-center gap-x-12 gap-y-10 py-20 lg:grid-cols-[1.35fr_1fr] lg:py-32`}
          >
            <div className="flex flex-col items-start gap-8">
              <h2 data-section-title className={`${verb} text-accent`}>
                Find your nine.
              </h2>
              <div data-reveal className="flex flex-wrap items-center gap-x-8 gap-y-4">
                <Link
                  reloadDocument
                  to={signedIn ? "/app" : "/signup"}
                  className={`${buttonBase} min-h-14 bg-accent px-8 text-lg text-ink hover:bg-paper`}
                >
                  {signedIn ? "Go to your lineup" : "Create your lineup"}
                </Link>
                <p className="text-lg">City, interests and one goal. It takes thirty seconds.</p>
              </div>
            </div>
            <TicketHand />
          </div>
        </section>
      </main>
      <footer className="on-amber overflow-hidden">
        <div
          className={`${bleed} flex flex-col gap-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8`}
        >
          <nav aria-label="Footer" className="flex flex-wrap gap-x-8 font-semibold">
            {[
              { to: "/guides", label: "Guides" },
              { to: "/how-scoring-works", label: "How scoring works" },
              { to: "/tech-opportunities-for-students", label: "Students" },
              { to: "/privacy", label: "Privacy" },
            ].map((link) => (
              <Link
                key={link.to}
                reloadDocument
                to={link.to}
                className="inline-flex min-h-11 items-center decoration-2 underline-offset-4 hover:underline"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <p
            aria-hidden="true"
            data-footer-mark
            className="type-display -mb-[0.02em] -ml-[0.03em] whitespace-nowrap text-[38vw] leading-[0.74]"
          >
            Lineup.
          </p>
        </div>
      </footer>
    </div>
  );
}
