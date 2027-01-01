import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { FaqList } from "../components/FaqList.tsx";
import { ArrowIcon, CalendarIcon } from "../components/icons.tsx";
import { InstallApp } from "../components/InstallApp.tsx";
import { SampleLineup, SampleRow } from "../components/SampleLineup.tsx";
import { ScoreBars } from "../components/ScoreBars.tsx";
import { ScoreMark } from "../components/ScoreMark.tsx";
import { SiftField, SiftToggle, type SiftHandle } from "../components/SiftField.tsx";
import {
  buttonBase,
  ghostLook,
  Masthead,
  mastLinkClass,
  pageClass,
  paperLook,
  Wordmark,
} from "../components/ui.tsx";
import { sampleLineup } from "../lib/sample-lineup.ts";
import { useSession } from "../lib/session-context.ts";
import { HOME_FAQS } from "../seo/content.ts";
import { useLandingMotion } from "./landing-motion.ts";

/** The hero's five sample events, scored for someone into robotics and AI. */
const SAMPLES = sampleLineup(["Robotics", "AI"]);

/** The days of October 2027 (it starts on a Friday) that hold a sample event or its deadline. */
const MARKED: ReadonlySet<number> = new Set([6, 10, 15, 21, 31]);
/** The deadline of the best match. */
const BEST_DAY = 31;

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
  {
    to: "/fellowships",
    name: "Fellowships",
    body: "Funded programmes, matched to your stage.",
  },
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
  {
    title: "Legal",
    links: [
      { to: "/privacy", label: "Privacy" },
      { to: "/privacy#contact", label: "Contact" },
    ],
  },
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
      <div className="flex flex-1 flex-col justify-end">{children}</div>
    </li>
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
          const look =
            day === BEST_DAY
              ? "bg-accent font-bold text-ink"
              : MARKED.has(day)
                ? "bg-ink font-bold text-paper"
                : "text-dim";
          return (
            <li
              key={day}
              className={`flex h-10 items-center justify-center rounded-[10px] tabular-nums ${day === 1 ? "col-start-5" : ""} ${look}`}
            >
              {day}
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
  const field = useRef<SiftHandle>(null);
  useLandingMotion(page);
  const [best, second] = SAMPLES;

  // The browser's own bars take the hero's colour while the landing is open.
  useLayoutEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const before = meta?.getAttribute("content") ?? null;
    if (meta === null || before === null) return;
    meta.setAttribute("content", "#0b0b0e");
    return () => {
      meta.setAttribute("content", before);
    };
  }, []);

  return (
    <div ref={page} className="min-h-dvh overflow-x-clip">
      <main>
        <div data-field className="on-ink relative isolate overflow-hidden">
          <div className="absolute inset-0 -z-10">
            <SiftField ref={field} />
          </div>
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
              className={`${buttonBase} ${paperLook} ml-1 whitespace-nowrap max-[22rem]:px-3.5`}
            >
              {signedIn ? "Open app" : "Get started"}
            </Link>
          </Masthead>
          <div
            data-ground
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[60%] max-lg:hidden"
          />
          <section
            className={`${pageClass} grid gap-x-14 pb-14 pt-9 sm:pt-14 lg:grid-cols-[1.32fr_1fr] lg:items-center lg:pb-16 lg:pt-8 xl:pt-14`}
          >
            <div className="flex flex-col items-start">
              <h1
                data-hero
                data-quiet
                className="type-display text-[clamp(1.75rem,9.1vw,4rem)] leading-[1.04] lg:text-[clamp(3rem,4.9vw,3.75rem)]"
              >
                The tech events <br />
                worth showing up for.
              </h1>
              <p
                data-hero
                data-quiet
                className="mt-5 max-w-[33rem] text-balance text-lg text-fg-soft sm:text-xl"
              >
                Lineup scouts hackathons, fellowships and meetups every morning, scores each one 0
                to 10 for you, and tells you why.
              </p>
              <div data-hero className="mt-8 flex flex-wrap gap-2.5">
                <Link
                  reloadDocument
                  to={signedIn ? "/app" : "/signup"}
                  className={`${buttonBase} ${paperLook} min-h-12 px-6`}
                >
                  {signedIn ? "Open your lineup" : "Create your lineup"}
                </Link>
                <InstallApp className={`${buttonBase} ${ghostLook} min-h-12 px-6`} />
              </div>
              {/* On a phone the plane lies between the promise and the lineup. */}
              <div data-ground aria-hidden="true" className="-mb-8 h-40 w-full lg:hidden" />
            </div>
            <div data-hero>
              <SampleLineup field={field} />
            </div>
          </section>
          <SiftToggle />
        </div>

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
                <div className={`${panel} flex flex-1 flex-col justify-between gap-6 p-4 sm:p-6`}>
                  <div className="flex gap-x-5 gap-y-4 max-sm:flex-col sm:items-start">
                    <ScoreMark event={best} size="lg" />
                    <div className="pt-1">
                      <p className="text-lg font-semibold tracking-tight">{best.title}</p>
                      <p className="text-dim">{best.reason}</p>
                    </div>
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
                {second !== undefined && <SampleRow event={second} />}
              </div>
            </Tile>
            <Tile
              title="The best ones, by email"
              body="Daily, weekly or never: what scored 8 or more, and saved deadlines about to close."
            >
              <div className={`${panel} flex flex-col gap-4 p-4`}>
                <p className="font-semibold">2 opportunities that fit you</p>
                {SAMPLES.slice(0, 2).map((event) => (
                  <SampleRow key={event.id} event={event} />
                ))}
              </div>
            </Tile>
          </ul>
        </section>

        <section id="kinds" aria-labelledby="kinds-title" className={`${pageClass} ${sectionGap}`}>
          <h2 id="kinds-title" data-reveal className={sectionTitle}>
            From a one‑night hackathon to a funded year
          </h2>
          <ul className="mt-10 grid gap-x-12 border-t border-rule sm:mt-14 md:grid-cols-2 lg:gap-x-20">
            {KINDS.map((kind) => (
              <li key={kind.to} data-reveal className="border-b border-rule">
                <Link
                  reloadDocument
                  to={kind.to}
                  className="group flex items-center justify-between gap-6 rounded-control py-6 sm:py-8"
                >
                  <span className="min-w-0">
                    <span className="type-display block text-display-lg sm:text-display-xl">
                      {kind.name}
                    </span>
                    <span className="mt-1 block text-lg text-dim">{kind.body}</span>
                  </span>
                  <ArrowIcon className="size-7 shrink-0 text-dim transition-[color,translate] duration-200 ease-out group-hover:text-fg motion-safe:group-hover:translate-x-1.5" />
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
          <div
            data-field
            className="on-ink relative isolate mx-auto flex max-w-[84rem] flex-col items-center overflow-hidden rounded-[2rem] px-4 pb-72 pt-20 text-center sm:pt-28"
          >
            <div className="absolute inset-0 -z-10">
              <SiftField every={5200} />
            </div>
            <div data-quiet>
              <h2 id="start-title" data-reveal className={sectionTitle}>
                Your next weekend, already sorted
              </h2>
              <p data-reveal className="mt-4 text-lg text-fg-soft">
                City, interests and one goal. It takes thirty seconds.
              </p>
              <div data-reveal className="mt-8">
                <Link
                  reloadDocument
                  to={signedIn ? "/app" : "/signup"}
                  className={`${buttonBase} ${paperLook} min-h-12 px-6`}
                >
                  {signedIn ? "Go to your lineup" : "Get your lineup"}
                </Link>
              </div>
            </div>
            <SiftToggle />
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
