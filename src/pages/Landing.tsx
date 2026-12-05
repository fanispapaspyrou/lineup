import { Link } from "react-router";
import { InstallApp } from "../components/InstallApp.tsx";
import { buttonBase, Wordmark } from "../components/ui.tsx";
import { useSession } from "../lib/session-context.ts";

interface SampleAct {
  score: number;
  title: string;
  where: string;
  why?: string;
}

// Synthetic, labelled as a sample on the page: billed by score like the real feed.
const SAMPLE: SampleAct[] = [
  {
    score: 9,
    title: "48-hour AI build sprint",
    where: "Online, 15–17 Jan",
    why: "AI is your top interest, and it's online, so you can join from Athens.",
  },
  {
    score: 8,
    title: "Autonomous robotics competition",
    where: "Athens, apply by 31 Jan",
    why: "Your goal is to win a robotics competition this year.",
  },
  { score: 6, title: "Agents in production meetup", where: "Athens, 4 Feb" },
  { score: 4, title: "Cloud cost workshop", where: "Online, 11 Feb" },
];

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
    title: "Every event gets a score",
    body: "Your best matches are scored 0 to 10 with one line on why they fit, and sit at the top of your lineup.",
  },
];

const EXTRAS = [
  {
    title: "Nothing guessed",
    body: "If a fact couldn't be checked on the event page, the card says so.",
  },
  {
    title: "Add any event by link",
    body: "Paste a page you found yourself. It's read, scored and added in seconds.",
  },
  {
    title: "See who's going",
    body: "Opt in, and signed-in members see your name and link on events you're going to. Off by default.",
  },
  {
    title: "Your 8+ matches by email",
    body: "A daily or weekly digest of the events worth your time. Or none at all.",
  },
];

// The bill prints top to bottom; the gaps shrink so the tail never drags.
const BILL_DELAYS = [150, 260, 340, 400];

function SampleBill() {
  return (
    <figure className="flex flex-col gap-1 rounded-card bg-ink p-5 text-paper shadow-toast sm:p-7">
      <figcaption className="flex items-baseline justify-between gap-4 pb-3 text-muted-on-ink">
        <span className="font-semibold text-paper">Alex's lineup</span>
        <span>Sample</span>
      </figcaption>
      <ol className="flex flex-col">
        {SAMPLE.map((act, index) => {
          const headliner = act.score >= 8;
          return (
            <li
              key={act.title}
              className="flex animate-bill gap-4 border-t border-paper/20 py-4 first:border-paper"
              style={{ animationDelay: `${String(BILL_DELAYS[index] ?? 0)}ms` }}
            >
              <span
                className={`w-12 shrink-0 font-bill leading-numeral tabular-nums sm:w-16 ${
                  headliner
                    ? "text-bill-2xl text-accent sm:text-bill-3xl"
                    : "text-bill-lg text-paper"
                }`}
              >
                {act.score}
              </span>
              <span className="flex min-w-0 flex-col gap-1">
                <span
                  className={`font-bill ${headliner ? "text-bill-lg sm:text-bill-xl" : "text-bill-md"}`}
                >
                  {act.title}
                </span>
                <span className="text-muted-on-ink">{act.where}</span>
                {act.why !== undefined && <span className="pt-1 text-paper">{act.why}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

export function Landing() {
  const session = useSession();
  const signedIn = session.status === "signed-in";
  const primary = signedIn
    ? { to: "/app", label: "Open your lineup" }
    : { to: "/signup", label: "Get started" };

  return (
    <div className="min-h-dvh">
      <main>
        <section className="bg-accent text-ink">
          <div className="mx-auto flex w-full max-w-6xl flex-col px-4 pb-14 pt-[env(safe-area-inset-top)] sm:px-6 lg:pb-24">
            <header className="flex min-h-16 items-center justify-between gap-4">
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

            <div className="grid items-center gap-12 pt-10 lg:grid-cols-2 lg:gap-16 lg:pt-16">
              <div className="flex flex-col items-start gap-7">
                <h1 className="font-bill text-bill-3xl sm:text-bill-4xl">
                  Never miss the events that matter.
                </h1>
                <p className="max-w-md text-lg sm:text-xl">
                  Hackathons, conferences, meetups and competitions, scouted every morning and
                  scored 0 to 10 for you, with the reason why.
                </p>
                <div className="flex flex-wrap items-center gap-3">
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
              <SampleBill />
            </div>
          </div>
        </section>

        <div className="mx-auto flex w-full max-w-6xl flex-col gap-20 px-4 py-20 sm:px-6 lg:gap-28 lg:py-28">
          <section aria-labelledby="how" className="flex flex-col gap-8">
            <h2 id="how" className="font-bill text-bill-2xl sm:text-bill-3xl">
              How it works
            </h2>
            <ol className="grid gap-8 lg:grid-cols-3 lg:gap-10">
              {STEPS.map((step, index) => (
                <li key={step.title} className="flex gap-4 border-t-2 border-ink pt-5">
                  <span className="w-6 shrink-0 font-bill text-bill-lg leading-numeral text-ink">
                    {index + 1}
                  </span>
                  <span className="flex flex-col gap-2">
                    <span className="font-bill text-bill-md">{step.title}</span>
                    <span className="text-muted">{step.body}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="extras" className="grid gap-8 lg:grid-cols-[1fr_2fr] lg:gap-16">
            <h2 id="extras" className="font-bill text-bill-2xl sm:text-bill-3xl">
              Also on the bill
            </h2>
            <dl className="grid gap-x-10 sm:grid-cols-2">
              {EXTRAS.map((extra) => (
                <div key={extra.title} className="flex flex-col gap-1.5 border-t border-ink py-5">
                  <dt className="font-bill text-bill-md">{extra.title}</dt>
                  <dd className="text-muted">{extra.body}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        <section className="bg-ink text-paper">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-7 px-4 py-16 sm:px-6 lg:flex-row lg:items-end lg:justify-between lg:py-20">
            <h2 className="max-w-2xl font-bill text-bill-2xl sm:text-bill-3xl">
              Your lineup is ready in thirty seconds.
            </h2>
            <Link
              to={signedIn ? "/app" : "/signup"}
              className={`${buttonBase} shrink-0 bg-accent px-8 text-ink hover:bg-accent/90`}
            >
              {signedIn ? "Go to your lineup" : "Create your lineup"}
            </Link>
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
