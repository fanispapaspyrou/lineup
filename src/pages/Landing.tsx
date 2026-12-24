import { useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { CoverDeck } from "../components/CoverDeck.tsx";
import { EventCover, ScoreBadge } from "../components/EventCover.tsx";
import { FaqList } from "../components/FaqList.tsx";
import { CalendarIcon } from "../components/icons.tsx";
import { InstallApp } from "../components/InstallApp.tsx";
import { SampleLineup } from "../components/SampleLineup.tsx";
import { ScoreBars } from "../components/ScoreBars.tsx";
import {
  buttonBase,
  ghostLook,
  inkLook,
  Masthead,
  mastLinkClass,
  pageClass,
  Wordmark,
} from "../components/ui.tsx";
import { sampleLineup } from "../lib/sample-lineup.ts";
import { useSession } from "../lib/session-context.ts";
import { HOME_FAQS } from "../seo/content.ts";
import { useLandingMotion } from "./landing-motion.ts";

/** The same five sample events the hero deals, scored for someone into robotics and AI. */
const SAMPLES = sampleLineup(["Robotics", "AI"]);

/** The days of October 2027 (it starts on a Friday) that hold a sample event or its deadline. */
const MARKED: Readonly<Record<number, { type: string; id: number }>> = {
  6: { type: "conference", id: -4 },
  10: { type: "fellowship", id: -6 },
  15: { type: "hackathon", id: -7 },
  21: { type: "meetup", id: -5 },
  31: { type: "competition", id: -1 },
};

const KINDS = [
  {
    to: "/hackathons",
    name: "Hackathons",
    body: "In Greece and beyond, from one night to a week.",
    cover: { type: "hackathon", id: 33 },
  },
  {
    to: "/online-hackathons",
    name: "Online builds",
    body: "Join from home, if the prize is worth it.",
    cover: { type: "conference", id: 34 },
  },
  {
    to: "/tech-competitions",
    name: "Competitions",
    body: "Robotics, security, data and algorithms.",
    cover: { type: "competition", id: 218 },
  },
  {
    to: "/fellowships",
    name: "Fellowships",
    body: "Funded programmes, matched to your stage.",
    cover: { type: "fellowship", id: 36 },
  },
  {
    to: "/internships-for-students",
    name: "Internships",
    body: "Student roles you can still apply to.",
    cover: { type: "internship", id: 37 },
  },
  {
    to: "/erasmus-and-exchanges",
    name: "Erasmus+",
    body: "Exchanges and projects with travel covered.",
    cover: { type: "erasmus", id: 226 },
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

const sectionTitle =
  "type-display mx-auto max-w-[20ch] text-center text-display-xl sm:text-display-2xl lg:text-display-3xl";
const sectionGap = "pt-24 sm:pt-32 lg:pt-36";
/** A piece of the app laid on a tile. */
const panel = "rounded-control bg-surface shadow-tile";

/** What it does in a sentence, over a piece of the interface that does it. */
function Tile({
  title,
  body,
  wide = false,
  children,
}: {
  title: string;
  body: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <li
      data-reveal
      className={`flex flex-col gap-7 overflow-hidden rounded-[1.75rem] bg-surface-2 p-6 sm:p-8 ${wide ? "lg:col-span-3" : "lg:col-span-2"}`}
    >
      <div className="flex flex-col gap-1.5">
        <h3 className="text-xl font-semibold tracking-tight sm:text-display-md">{title}</h3>
        <p className="text-lg text-dim text-pretty">{body}</p>
      </div>
      <div className="mt-auto">{children}</div>
    </li>
  );
}

function SampleRow({ index }: { index: number }) {
  const event = SAMPLES[index];
  if (event === undefined) return null;
  return (
    <div className="flex items-center gap-3">
      <span className="size-12 shrink-0 overflow-hidden rounded-[10px]">
        <EventCover type={event.type} id={event.id} />
      </span>
      <span className="min-w-0 flex-1 font-semibold leading-snug tracking-tight">
        {event.title}
      </span>
      <span className="text-xl font-bold tabular-nums">{event.score}</span>
    </div>
  );
}

function SampleMonth() {
  return (
    <div className={`${panel} p-4 sm:p-5`}>
      <p className="font-semibold">
        October <span className="font-normal text-dim">2027</span>
      </p>
      <ol aria-hidden="true" className="mt-3 grid grid-cols-7 gap-1 sm:gap-1.5">
        {Array.from({ length: 31 }, (_, index) => {
          const day = index + 1;
          const mark = MARKED[day];
          return (
            <li
              key={day}
              className={`relative flex aspect-square items-center justify-center overflow-hidden rounded-[10px] tabular-nums ${day === 1 ? "col-start-5" : ""} ${mark === undefined ? "text-dim" : "font-bold text-ink"}`}
            >
              {mark !== undefined && (
                <span className="absolute inset-0">
                  <EventCover type={mark.type} id={mark.id} />
                </span>
              )}
              <span
                className={
                  mark === undefined ? "" : "relative rounded-md bg-paper px-1.5 leading-6"
                }
              >
                {day}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-rule pt-4">
        <p className="min-w-0">
          <span className="block font-semibold tracking-tight">Autonomous robotics cup</span>
          <span className="text-dim">Apply by 31 Oct</span>
        </p>
        <CalendarIcon className="size-6 shrink-0" />
      </div>
    </div>
  );
}

export function Landing() {
  const session = useSession();
  const signedIn = session.status === "signed-in";
  const page = useRef<HTMLDivElement>(null);
  useLandingMotion(page);
  const best = SAMPLES[0];

  return (
    <div ref={page} className="min-h-dvh overflow-x-clip">
      <Masthead>
        <a href="#how" className={`${mastLinkClass} max-md:hidden`}>
          How it works
        </a>
        <a href="#kinds" className={`${mastLinkClass} max-md:hidden`}>
          What's covered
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
          className={`${buttonBase} ${inkLook} ml-1 whitespace-nowrap max-[22rem]:px-3.5`}
        >
          {signedIn ? "Open app" : "Get started"}
        </Link>
      </Masthead>

      <main>
        <section className="pt-7 text-center sm:pt-8">
          <div className={`${pageClass} relative z-10 flex flex-col items-center`}>
            <h1
              data-hero
              className="type-display text-[clamp(2.375rem,1.3rem+4.3vw,4.25rem)] leading-[1.04]"
            >
              The tech events <br />
              worth showing up for.
            </h1>
            <p data-hero className="mt-4 max-w-[36rem] text-lg text-dim text-pretty">
              Lineup scouts hackathons, fellowships and meetups every morning, scores each one 0 to
              10 for you, and tells you why.
            </p>
            <div data-hero className="mt-5 flex flex-wrap justify-center gap-2.5">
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
          <div data-hero-deck className="mt-9 sm:mt-10">
            <SampleLineup />
          </div>
        </section>

        <section id="how" aria-labelledby="how-title" className={`${pageClass} ${sectionGap}`}>
          <h2 id="how-title" data-reveal className={sectionTitle}>
            Forty open tabs become one short list
          </h2>
          <ul className="mt-10 grid gap-4 sm:mt-14 lg:grid-cols-6 lg:gap-5">
            <Tile
              wide
              title="A score you can argue with"
              body="Four questions, ten points, and the reason in plain words."
            >
              {best !== undefined && best.scoreParts !== null && (
                <div className={`${panel} flex flex-col gap-5 p-4 sm:p-5`}>
                  <div className="relative aspect-[5/2] overflow-hidden rounded-[10px]">
                    <EventCover type={best.type} id={best.id} />
                    <span className="absolute left-3 top-3">
                      <ScoreBadge event={best} />
                    </span>
                  </div>
                  <div>
                    <p className="text-lg font-semibold tracking-tight">{best.title}</p>
                    <p className="text-dim">{best.reason}</p>
                  </div>
                  <ScoreBars parts={best.scoreParts} />
                </div>
              )}
            </Tile>
            <Tile
              wide
              title="Dates that don't slip past"
              body="Deadlines go to your calendar in one tap. A date Lineup can't find is marked, never guessed."
            >
              <SampleMonth />
            </Tile>
            <Tile
              title="Scouted every morning"
              body="The places tech events get posted, read before you wake up."
            >
              <ul className={`${panel} divide-y divide-rule px-4`}>
                {["Devpost", "MLH", "Luma", "CTFtime"].map((source) => (
                  <li key={source} className="py-2.5 font-semibold">
                    {source}
                  </li>
                ))}
              </ul>
            </Tile>
            <Tile
              title="Found one yourself?"
              body="Paste the link. Lineup reads the page and scores it with the rest."
            >
              <div className={`${panel} flex flex-col gap-4 p-4`}>
                <p className="truncate rounded-[10px] bg-surface-2 px-3.5 py-3 text-dim">
                  yourevent.com/apply
                </p>
                <SampleRow index={1} />
              </div>
            </Tile>
            <Tile
              title="The best ones, by email"
              body="Daily, weekly or never: what scored 8 or more, and saved deadlines about to close."
            >
              <div className={`${panel} flex flex-col gap-4 p-4`}>
                <p className="font-semibold">2 opportunities that fit you</p>
                <SampleRow index={0} />
                <SampleRow index={1} />
              </div>
            </Tile>
          </ul>
        </section>

        <section id="kinds" aria-labelledby="kinds-title" className={`${pageClass} ${sectionGap}`}>
          <h2 id="kinds-title" data-reveal className={sectionTitle}>
            From a one‑night hackathon to a funded year
          </h2>
          <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-8 sm:mt-14 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-3">
            {KINDS.map((kind) => (
              <li key={kind.to} data-reveal>
                <Link reloadDocument to={kind.to} className="group flex flex-col rounded-card">
                  <span className="aspect-[4/3] overflow-hidden rounded-card">
                    <span className="block size-full transition-transform duration-500 ease-out motion-safe:group-hover:scale-105">
                      <EventCover type={kind.cover.type} id={kind.cover.id} />
                    </span>
                  </span>
                  <span className="mt-3.5 text-lg font-semibold tracking-tight sm:text-xl">
                    {kind.name}
                  </span>
                  <span className="text-dim">{kind.body}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section id="faq" aria-labelledby="faq-title" className={`${pageClass} ${sectionGap}`}>
          <h2 id="faq-title" data-reveal className={sectionTitle}>
            Fair questions
          </h2>
          <div data-reveal className="mx-auto mt-8 max-w-3xl sm:mt-12">
            <FaqList faqs={HOME_FAQS} />
          </div>
        </section>

        <section aria-labelledby="start-title" className={`px-3 sm:px-6 ${sectionGap}`}>
          <div className="on-ink mx-auto flex h-[36rem] max-w-[84rem] flex-col items-center overflow-hidden rounded-[2rem] px-4 pt-16 text-center sm:h-[40rem] sm:pt-24">
            <h2 id="start-title" data-reveal className={sectionTitle}>
              Your next weekend, already sorted
            </h2>
            <p data-reveal className="mt-4 text-lg text-dim">
              City, interests and one goal. It takes thirty seconds.
            </p>
            <div data-reveal className="mt-7">
              <Link
                reloadDocument
                to={signedIn ? "/app" : "/signup"}
                className={`${buttonBase} min-h-12 bg-paper px-6 text-ink hover:bg-paper/85`}
              >
                {signedIn ? "Go to your lineup" : "Get your lineup"}
              </Link>
            </div>
            <div aria-hidden="true" className="mt-12 w-full sm:mt-16">
              <CoverDeck
                items={SAMPLES.map(({ id, type, title }) => ({ id, type, title }))}
                front={-7}
              />
            </div>
          </div>
        </section>
      </main>

      <footer
        className={`${pageClass} grid gap-10 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-14 sm:grid-cols-[1.4fr_2fr] sm:pt-20`}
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
  );
}
