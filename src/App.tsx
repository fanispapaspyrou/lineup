import { Link, Route, Routes } from "react-router";
import { Privacy } from "./pages/Privacy.tsx";

// Placeholder screens for project setup. The real landing, auth and feed are built in M2/M3
// with the frontend-workflow skill (see AGENTS.md).

function Landing() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 px-6">
      <h1 className="text-4xl font-semibold tracking-tight">Never miss the events that matter.</h1>
      <p className="text-lg text-neutral-600">
        Hackathons, conferences, meetups and competitions, scored for you.
      </p>
      <Link
        to="/signup"
        className="self-start rounded-full bg-neutral-900 px-6 py-3 font-medium text-white"
      >
        Get started
      </Link>
      <footer className="mt-12 text-sm text-neutral-500">
        <Link to="/privacy" className="underline underline-offset-2">
          Privacy
        </Link>
      </footer>
    </main>
  );
}

function SignUp() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Create your account</h1>
    </main>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/signup" element={<SignUp />} />
      <Route path="/privacy" element={<Privacy />} />
    </Routes>
  );
}
