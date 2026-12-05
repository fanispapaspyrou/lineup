import { Link, Route, Routes } from "react-router";
import { Wordmark } from "./components/ui.tsx";
import { useSession } from "./lib/session-context.ts";
import { AppHome } from "./pages/AppHome.tsx";
import { AuthPage } from "./pages/AuthPage.tsx";
import { Onboarding } from "./pages/Onboarding.tsx";
import { Privacy } from "./pages/Privacy.tsx";

// The full landing page is M5; this one carries the headline and the way in.
const SAMPLE = [
  { score: 9, title: "48-hour AI build sprint", note: "Online · $25k in prizes" },
  {
    score: 8,
    title: "Autonomous robotics competition",
    note: "Athens · application closes 31 Jan",
  },
  { score: 6, title: "Agents in production meetup", note: "Athens · talks and networking" },
];

function Landing() {
  const session = useSession();
  const signedIn = session.status === "signed-in";
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-4 pb-8 pt-6 sm:px-6">
      <header className="flex items-center justify-between">
        <Wordmark />
        {!signedIn && (
          <Link to="/signin" className="font-medium underline-offset-4 hover:underline">
            Sign in
          </Link>
        )}
      </header>
      <div className="grid flex-1 items-center gap-12 py-12 lg:grid-cols-[1.2fr_1fr]">
        <section className="flex flex-col gap-6">
          <h1 className="text-5xl font-extrabold leading-[0.95] tracking-tight sm:text-7xl">
            Never miss the events that matter.
          </h1>
          <p className="max-w-md text-lg text-muted sm:text-xl">
            Hackathons, conferences, meetups and competitions, scouted daily and scored 0–10 for
            you, with the reason why.
          </p>
          <Link
            to={signedIn ? "/app" : "/signup"}
            className="inline-flex min-h-12 items-center self-start rounded-pill bg-ink px-7 font-medium text-paper transition-transform duration-150 active:scale-[0.98]"
          >
            {signedIn ? "Open your lineup" : "Get started"}
          </Link>
        </section>
        <ol aria-label="Example lineup" className="flex flex-col gap-3">
          {SAMPLE.map((item) => (
            <li
              key={item.title}
              className="flex items-center gap-4 rounded-card border border-line bg-card p-4"
            >
              <span
                className={`flex size-12 shrink-0 items-center justify-center rounded-2xl font-display text-xl font-extrabold ${
                  item.score >= 8 ? "bg-accent text-card" : "bg-ink text-paper"
                }`}
              >
                {item.score}
              </span>
              <span className="flex flex-col">
                <span className="font-display font-bold">{item.title}</span>
                <span className="text-muted">{item.note}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <footer className="text-sm text-muted">
        <Link to="/privacy" className="underline underline-offset-2">
          Privacy
        </Link>
      </footer>
    </main>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/signup" element={<AuthPage mode="signup" />} />
      <Route path="/signin" element={<AuthPage mode="signin" />} />
      <Route path="/onboarding" element={<Onboarding />} />
      <Route path="/app" element={<AppHome />} />
      <Route path="/privacy" element={<Privacy />} />
    </Routes>
  );
}
