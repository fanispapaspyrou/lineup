import { useRef, type CSSProperties } from "react";
import { Link } from "react-router";
import { FaqList } from "../components/FaqList.tsx";
import { InstallApp } from "../components/InstallApp.tsx";
import { ManyLines } from "../components/ManyLines.tsx";
import { SampleLineup } from "../components/SampleLineup.tsx";
import {
  buttonBase,
  ghostLook,
  inkLook,
  Masthead,
  mastLinkClass,
  pageClass,
  Wordmark,
} from "../components/ui.tsx";
import { PART_COLOR, SCORE_PARTS } from "../lib/score-parts.ts";
import { useSession } from "../lib/session-context.ts";
import { HOME_FAQS } from "../seo/content.ts";
import { useLandingMotion } from "./landing-motion.ts";

const QUESTION: Record<(typeof SCORE_PARTS)[number]["key"], string> = {
  fit: "Is it about something you picked?",
  payoff: "Is there a prize, money, or people worth meeting?",
  handsOn: "Do you build something, or only listen?",
  logistics: "Is it near you, online, or is the trip paid for?",
};

const STEPS = [
  {
    title: "It scouts",
    body: "Every morning it reads Devpost, MLH, Luma, CTFtime and more, plus any page you add. A date it can't find is marked unverified, never guessed.",
  },
  {
    title: "It scores",
    body: "Each event gets 0 to 10 for you, with the reason in plain words. If you're not eligible, it scores zero.",
  },
  {
    title: "You go",
    body: "Save it, mark it Going, or put the deadline in your calendar. Your best new matches can also reach you by email.",
  },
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

const FOOTER = [
  {
    title: "Lineup",
    links: [
      { to: "/signup", label: "Sign up" },
      { to: "/signin", label: "Sign in" },
      { to: "/how-scoring-works", label: "How scoring works" },
    ],
  },
  {
    title: "Read",
    links: [
      { to: "/guides", label: "Guides" },
      { to: "/tech-opportunities-for-students", label: "For students" },
      { to: "/hackathons", label: "Hackathons" },
    ],
  },
  { title: "Legal", links: [{ to: "/privacy", label: "Privacy" }] },
];

const sectionTitle = "type-display text-display-xl sm:text-display-2xl lg:text-display-3xl";
const sectionGap = "pt-24 sm:pt-32 lg:pt-40";

/** One full score line, taken apart: each question in its colour, as long as what it can earn. */
function LineKey() {
  const starts = SCORE_PARTS.map((_, index) =>
    SCORE_PARTS.slice(0, index).reduce((sum, part) => sum + part.max, 0),
  );
  return (
    <dl className="grid gap-x-0.5 gap-y-7 md:grid-cols-[3fr_3fr_2fr_2fr]">
      {SCORE_PARTS.map((part, index) => (
        <div key={part.key} className="flex flex-col">
          <dt className="order-2 mt-4 text-lg font-semibold tracking-tight">{part.label}</dt>
          <dd
            aria-hidden="true"
            data-part
            className={`part-step order-1 h-4 origin-left md:h-6 ${PART_COLOR[part.key]}`}
            style={{ "--at": starts[index] ?? 0, "--share": part.max } as CSSProperties}
          />
          <dd className="order-3 pr-6 text-dim">{QUESTION[part.key]}</dd>
          <dd className="order-4 mt-1 font-semibold">Up to {part.max} points</dd>
        </div>
      ))}
    </dl>
  );
}

export function Landing() {
  const session = useSession();
  const signedIn = session.status === "signed-in";
  const page = useRef<HTMLDivElement>(null);
  useLandingMotion(page);

  return (
    <div ref={page} className="min-h-dvh overflow-x-clip">
      <Masthead>
        <a href="#score" className={`${mastLinkClass} max-md:hidden`}>
          Scoring
        </a>
        <a href="#how" className={`${mastLinkClass} max-md:hidden`}>
          How it works
        </a>
        <a href="#faq" className={`${mastLinkClass} max-md:hidden`}>
          Questions
        </a>
        {!signedIn && (
          <Link reloadDocument to="/signin" className={mastLinkClass}>
            Sign in
          </Link>
        )}
        <Link
          reloadDocument
          to={signedIn ? "/app" : "/signup"}
          className={`${buttonBase} ${inkLook} ml-1 whitespace-nowrap max-sm:mr-2 max-[22rem]:px-3.5`}
        >
          {signedIn ? "Open app" : "Get started"}
        </Link>
      </Masthead>

      <main>
        <section className={`${pageClass} pt-6 sm:pt-9`}>
          <div className="grid items-end gap-x-14 gap-y-5 lg:grid-cols-[1.35fr_1fr]">
            <h1
              data-hero
              className="type-display text-[clamp(2.375rem,1.2rem+4.6vw,4.25rem)] leading-[1.04]"
            >
              Tech events, <br />
              lined up for you.
            </h1>
            <div data-hero className="flex flex-col items-start gap-5 lg:pb-1.5">
              <p className="max-w-[34rem] text-lg text-fg-soft">
                Lineup scouts hackathons, fellowships and meetups every morning. The better one fits
                you, the further its line runs.
              </p>
              <div className="flex flex-wrap gap-2.5">
                <Link
                  reloadDocument
                  to={signedIn ? "/app" : "/signup"}
                  className={`${buttonBase} ${inkLook} min-h-12 px-6`}
                >
                  {signedIn ? "Open your lineup" : "Create your lineup"}
                </Link>
                <InstallApp className={`${buttonBase} ${ghostLook} min-h-12 px-6`} />
              </div>
            </div>
          </div>
          <div data-hero className="mt-7 sm:mt-9">
            <SampleLineup />
          </div>
        </section>

        <section
          id="score"
          aria-labelledby="score-title"
          className={`${pageClass} ${sectionGap} scroll-mt-0`}
        >
          <div data-reveal className="mb-10 flex max-w-2xl flex-col gap-4 sm:mb-14">
            <h2 id="score-title" className={sectionTitle}>
              How to read a line
            </h2>
            <p className="text-lg text-dim">
              Four questions, ten points. Every score comes apart the same way, so you can disagree
              with it.
            </p>
          </div>
          <LineKey />
        </section>

        <section
          id="how"
          aria-labelledby="how-title"
          className={`${pageClass} ${sectionGap} grid gap-x-20 gap-y-12 lg:grid-cols-2`}
        >
          <div className="flex flex-col gap-9">
            <h2 id="how-title" data-reveal className={sectionTitle}>
              Forty tabs in, one short list out
            </h2>
            <ol className="flex flex-col gap-7">
              {STEPS.map((step) => (
                <li key={step.title} data-reveal className="max-w-[34rem]">
                  <h3 className="text-xl font-semibold tracking-tight">{step.title}</h3>
                  <p className="mt-1 text-lg text-dim">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
          <figure className="flex flex-col justify-end gap-5">
            <ManyLines />
            <figcaption className="text-dim">
              A morning, sorted: forty sample events, five worth opening.
            </figcaption>
          </figure>
        </section>

        <section id="kinds" aria-labelledby="kinds-title" className={`${pageClass} ${sectionGap}`}>
          <h2 id="kinds-title" data-reveal className={sectionTitle}>
            Hackathons to Erasmus, one ranking
          </h2>
          <ul data-reveal className="mt-8 grid gap-x-14 sm:mt-12 md:grid-cols-2">
            {KINDS.map((kind) => (
              <li key={kind.to}>
                <Link
                  reloadDocument
                  to={kind.to}
                  className="group relative flex h-full flex-col gap-0.5 border-b border-rule py-5"
                >
                  <span className="text-xl font-semibold tracking-tight">{kind.name}</span>
                  <span className="text-dim">{kind.body}</span>
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-1 left-0 h-[7px] w-full origin-left scale-x-0 bg-part-payoff transition-transform duration-400 ease-out group-hover:scale-x-90 group-focus-visible:scale-x-90"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section
          id="faq"
          aria-labelledby="faq-title"
          className={`${pageClass} ${sectionGap} grid gap-x-14 gap-y-8 lg:grid-cols-[1fr_1.6fr]`}
        >
          <h2 id="faq-title" data-reveal className={sectionTitle}>
            Fair questions
          </h2>
          <div data-reveal>
            <FaqList faqs={HOME_FAQS} />
          </div>
        </section>
      </main>

      <div className="on-ink mt-24 sm:mt-32 lg:mt-40">
        <section
          aria-labelledby="start-title"
          className={`${pageClass} grid items-end gap-x-20 gap-y-12 pt-16 sm:pt-24 lg:grid-cols-2`}
        >
          <div className="flex flex-col items-start gap-6">
            <h2 id="start-title" data-reveal className={sectionTitle}>
              Your next weekend, already sorted
            </h2>
            <p data-reveal className="text-lg text-fg-soft">
              City, interests and one goal. It takes thirty seconds.
            </p>
            <div data-reveal>
              <Link
                reloadDocument
                to={signedIn ? "/app" : "/signup"}
                className={`${buttonBase} min-h-12 bg-paper px-6 text-ink hover:bg-paper/85`}
              >
                {signedIn ? "Go to your lineup" : "Get your lineup"}
              </Link>
            </div>
          </div>
          <ManyLines count={24} />
        </section>

        <footer
          className={`${pageClass} grid gap-10 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-20 sm:grid-cols-2 sm:gap-20 sm:pt-28`}
        >
          <div className="flex flex-col items-start gap-2">
            <Wordmark />
            <p className="max-w-[30ch] text-dim">
              Tech events, scouted every morning and scored for you.
            </p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {FOOTER.map((column) => (
              <div key={column.title}>
                <p className="font-semibold">{column.title}</p>
                <ul className="mt-1">
                  {column.links.map((link) => (
                    <li key={link.to}>
                      <Link
                        reloadDocument
                        to={link.to}
                        className="inline-flex min-h-10 items-center text-dim transition-colors duration-150 hover:text-fg"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </footer>
      </div>
    </div>
  );
}
