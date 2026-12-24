import { useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { DateTile } from "../components/EventCard.tsx";
import { FaqList } from "../components/FaqList.tsx";
import { BookmarkIcon, CalendarIcon, CheckIcon, GoingIcon } from "../components/icons.tsx";
import { InstallApp } from "../components/InstallApp.tsx";
import { SampleLineup } from "../components/SampleLineup.tsx";
import { ScoreBars } from "../components/ScoreBars.tsx";
import {
  buttonBase,
  ghostLook,
  inkLook,
  Masthead,
  mastLinkClass,
  Wordmark,
} from "../components/ui.tsx";
import { useSession } from "../lib/session-context.ts";
import { HOME_FAQS } from "../seo/content.ts";
import { useLandingMotion } from "./landing-motion.ts";

const SOURCES = ["Devpost", "MLH", "Luma", "CTFtime", "developers.events"];

const QUESTIONS = [
  { points: 3, label: "Topic fit", body: "Is it about something you picked?" },
  { points: 3, label: "Payoff", body: "Is there a prize, money, or people worth meeting?" },
  { points: 2, label: "Hands-on", body: "Do you build something, or only listen?" },
  { points: 2, label: "Getting there", body: "Is it near you, online, or is the trip paid for?" },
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

/** A ruled section: the heading's second half turns italic, then one line of context. */
function Section({
  id,
  title,
  turn,
  body,
  children,
}: {
  id: string;
  title: string;
  turn: string;
  body?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-24 border-t border-rule px-4 py-16 sm:px-8 sm:py-24"
    >
      <div data-reveal className="mx-auto flex max-w-2xl flex-col items-center gap-4 text-center">
        <h2
          id={`${id}-title`}
          className="type-display text-display-xl sm:text-display-2xl lg:text-display-3xl"
        >
          {title} <span className="type-turn">{turn}</span>
        </h2>
        {body !== undefined && <p className="text-lg text-dim">{body}</p>}
      </div>
      <div className="mt-10 sm:mt-14">{children}</div>
    </section>
  );
}

/** One step: a piece of the real interface above, what it does below. */
function StepCard({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <li
      data-reveal
      className="flex flex-col overflow-hidden rounded-card bg-surface shadow-control ring-1 ring-fg/10 md:max-lg:grid md:max-lg:grid-cols-2"
    >
      <div
        data-ui
        className="flex min-h-70 flex-col justify-center border-b border-rule bg-surface-2 p-5 md:max-lg:min-h-0 md:max-lg:border-b-0 md:max-lg:border-r"
      >
        {children}
      </div>
      <div className="flex flex-col gap-1.5 p-5 pb-6 md:max-lg:justify-center md:max-lg:p-8">
        <h3 className="font-sans text-lg font-semibold tracking-tight">{title}</h3>
        <p className="text-dim">{body}</p>
      </div>
    </li>
  );
}

const panel = "rounded-control bg-surface shadow-control ring-1 ring-fg/10";

export function Landing() {
  const session = useSession();
  const signedIn = session.status === "signed-in";
  const page = useRef<HTMLDivElement>(null);
  useLandingMotion(page);

  return (
    <div ref={page} className="min-h-dvh overflow-x-clip">
      <Masthead
        floating
        middle={
          <>
            <a href="#how" className={mastLinkClass}>
              How it works
            </a>
            <a href="#score" className={mastLinkClass}>
              Scoring
            </a>
            <a href="#kinds" className={mastLinkClass}>
              What's covered
            </a>
            <a href="#faq" className={mastLinkClass}>
              Questions
            </a>
          </>
        }
      >
        {!signedIn && (
          <Link reloadDocument to="/signin" className={mastLinkClass}>
            Sign in
          </Link>
        )}
        <Link
          reloadDocument
          to={signedIn ? "/app" : "/signup"}
          className={`${buttonBase} ${inkLook}`}
        >
          {signedIn ? "Open app" : "Get started"}
        </Link>
      </Masthead>

      <main>
        <section className="relative isolate px-3 pb-20 pt-30 text-center sm:px-6 sm:pb-28 sm:pt-34">
          <div aria-hidden="true" className="sunrise">
            <div data-sun className="sunrise-sun" />
          </div>
          <div className="mx-auto flex max-w-4xl flex-col items-center">
            <h1
              data-hero
              className="type-display text-[clamp(2.75rem,1.3rem+6vw,5.5rem)] leading-[1.04]"
            >
              Tech events worth <br className="max-sm:hidden" />
              <span className="marker whitespace-nowrap">your weekend.</span>
            </h1>
            <p data-hero className="mt-5 max-w-[34rem] px-2 text-lg text-fg-soft">
              Lineup scouts hackathons, fellowships and meetups every morning, scores each one 0 to
              10 for you, and tells you why.
            </p>
            <div data-hero className="mt-7 flex flex-wrap justify-center gap-2.5">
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
          <div data-hero-window className="mx-auto mt-12 max-w-5xl sm:mt-14">
            <SampleLineup />
          </div>
        </section>

        <div className="rails">
          <Section
            id="how"
            title="From forty open tabs"
            turn="to one short list."
            body="You tell Lineup your city, your interests and one goal. It takes it from there."
          >
            <ol className="grid gap-4 lg:grid-cols-3">
              <StepCard
                title="It scouts"
                body="Every morning it reads the places tech events get posted, plus any page you add. A date it can't find is marked unverified, never guessed."
              >
                <ul className={`${panel} divide-y divide-rule`}>
                  {SOURCES.slice(0, 4).map((source) => (
                    <li key={source} className="flex items-center justify-between px-4 py-2.5">
                      <span className="font-medium">{source}</span>
                      <CheckIcon className="size-4 text-accent-text" />
                    </li>
                  ))}
                </ul>
              </StepCard>
              <StepCard
                title="It scores"
                body="Each event gets a number from 0 to 10 for you, with the reason in plain words. If you're not eligible, it scores zero."
              >
                <div className={`${panel} flex flex-col gap-3 p-4`}>
                  <p className="flex items-center gap-3">
                    <span className="type-display text-[2.75rem] leading-none text-accent-text">
                      9
                    </span>
                    <span className="font-semibold leading-snug">Autonomous robotics cup</span>
                  </p>
                  <ScoreBars
                    parts={{ fit: 3, payoff: 3, handsOn: 2, logistics: 1, eligible: true }}
                  />
                </div>
              </StepCard>
              <StepCard
                title="You go"
                body="Save it, mark it Going, or put the deadline in your calendar. Your best new matches can also reach you by email."
              >
                <div className={`${panel} flex flex-col gap-4 p-4`}>
                  <p className="flex items-center gap-3">
                    <DateTile month="Oct" day="31" />
                    <span className="flex flex-col">
                      <span className="font-semibold leading-snug">Apply by 31 October</span>
                      <span className="text-dim">Autonomous robotics cup</span>
                    </span>
                  </p>
                  <div aria-hidden="true" className="grid grid-cols-3 gap-2 text-center">
                    {[
                      { label: "Save", icon: <BookmarkIcon /> },
                      { label: "Going", icon: <GoingIcon filled />, on: true },
                      { label: "Calendar", icon: <CalendarIcon /> },
                    ].map((action) => (
                      <span
                        key={action.label}
                        className={`flex flex-col items-center gap-0.5 rounded-control py-2 font-medium ${action.on === true ? "bg-ink text-paper" : "ring-1 ring-inset ring-rule"}`}
                      >
                        {action.icon}
                        {action.label}
                      </span>
                    ))}
                  </div>
                </div>
              </StepCard>
            </ol>
          </Section>

          <Section
            id="score"
            title="Ten points."
            turn="Four questions."
            body="Every score breaks down the same way, so you can disagree with it."
          >
            <dl
              data-reveal
              className="grid gap-px overflow-hidden rounded-card bg-rule ring-1 ring-rule sm:grid-cols-2 lg:grid-cols-4"
            >
              {QUESTIONS.map((question) => (
                <div key={question.label} className="flex flex-col bg-surface p-6 lg:p-7">
                  <dt className="order-2 mt-3 font-semibold">{question.label}</dt>
                  <dd className="order-1 flex items-baseline gap-2">
                    <span className="type-display text-[3.5rem] leading-none">
                      {question.points}
                    </span>
                    <span className="text-dim">points</span>
                  </dd>
                  <dd className="order-3 mt-1 text-dim">{question.body}</dd>
                </div>
              ))}
            </dl>
          </Section>

          <Section id="kinds" title="Hackathons to Erasmus," turn="one ranking.">
            <ul
              data-reveal
              className="grid gap-px overflow-hidden rounded-card bg-rule ring-1 ring-rule sm:grid-cols-2 lg:grid-cols-3"
            >
              {KINDS.map((kind) => (
                <li key={kind.to} className="bg-surface">
                  <Link
                    reloadDocument
                    to={kind.to}
                    className="group flex h-full flex-col gap-1.5 p-6 transition-colors duration-150 hover:bg-surface-2 focus-visible:-outline-offset-2 lg:p-7"
                  >
                    <span className="flex items-baseline justify-between gap-4">
                      <span className="text-lg font-semibold tracking-tight">{kind.name}</span>
                      <span
                        aria-hidden="true"
                        className="text-accent-text transition-transform duration-200 ease-out group-hover:translate-x-1"
                      >
                        →
                      </span>
                    </span>
                    <span className="text-dim">{kind.body}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>

          <Section id="faq" title="Fair questions," turn="straight answers.">
            <div data-reveal className="mx-auto max-w-3xl">
              <FaqList faqs={HOME_FAQS} />
            </div>
          </Section>
        </div>

        <section className="px-3 pb-3 sm:px-6 sm:pb-6">
          <div className="dusk mx-auto flex max-w-[88rem] flex-col items-center gap-6 rounded-[1.75rem] px-5 pb-28 pt-24 text-center sm:pb-40 sm:pt-32">
            <h2
              data-reveal
              className="type-display text-[clamp(2.5rem,1.4rem+4.5vw,4.75rem)] leading-[1.05]"
            >
              Your next weekend, <br className="max-sm:hidden" />
              <span className="italic">already sorted.</span>
            </h2>
            <p data-reveal className="text-lg text-white/85">
              City, interests and one goal. It takes thirty seconds.
            </p>
            <div data-reveal>
              <Link
                reloadDocument
                to={signedIn ? "/app" : "/signup"}
                className={`${buttonBase} min-h-12 bg-paper px-6 text-ink hover:bg-paper/90`}
              >
                {signedIn ? "Go to your lineup" : "Get your lineup"}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="rails border-x-0! px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-10 sm:px-8 sm:pt-14">
        <div className="grid gap-10 sm:grid-cols-[1.4fr_2fr]">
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
        </div>
      </footer>
    </div>
  );
}
