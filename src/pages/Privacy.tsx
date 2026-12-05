import type { ReactNode } from "react";
import { Link } from "react-router";

// Linked from the Google OAuth consent screen and the landing footer. Keep it true to docs/SPEC.md:
// when a feature changes what data Lineup collects or who processes it, update this page too.

const CONTACT_EMAIL = "fpapaspyrou2008@gmail.com";
const UPDATED = "5 December 2026";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

export function Privacy() {
  const contact = (
    <a className="underline underline-offset-2" href={`mailto:${CONTACT_EMAIL}`}>
      {CONTACT_EMAIL}
    </a>
  );
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-8 px-6 py-12 leading-relaxed text-neutral-800">
      <Link to="/" className="self-start text-sm text-neutral-500 underline underline-offset-2">
        ← Lineup
      </Link>
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Privacy policy</h1>
        <p className="text-sm text-neutral-500">Last updated {UPDATED}</p>
        <p>
          Lineup finds tech events and scores them for you. This page explains what we collect, why,
          and who helps us run the service. Questions or requests: {contact}.
        </p>
      </header>

      <Section title="What we collect">
        <ul className="list-disc pl-5">
          <li>
            Your account: email address, and your name and profile picture if you sign in with
            Google.
          </li>
          <li>
            Your profile: display name, city, preferred formats, interests, goals, an optional
            social link, your digest frequency and whether you appear in "Who's Going".
          </li>
          <li>What you do with events: saved, going and dismissed, and links you add.</li>
          <li>
            What Lineup works out for you: each event's score and "why it fits" reason, and which
            events were sent to you in digests and when.
          </li>
          <li>
            Service logs: a record of the AI requests made for your account (including the links you
            added), and the request logs, such as IP addresses, that our hosting providers keep.
          </li>
        </ul>
      </Section>

      <Section title="How we use it">
        <ul className="list-disc pl-5">
          <li>To score events for you and explain why each one fits.</li>
          <li>To email you digests of strong matches, if you leave digests on.</li>
          <li>
            "Who's Going" is off unless you turn it on. When it is on, other signed-in Lineup users
            see your name and social link on events you marked as going. People who leave it off are
            not shown or counted.
          </li>
          <li>
            Events you add by link are shared: once Lineup has read the page, the event (its title,
            dates, place and summary) can appear in other users' feeds. Who added it is never shown.
            Don't add links to private events.
          </li>
        </ul>
        <p>
          We don't sell your data, show ads, or use tracking cookies. Your sign-in session is kept
          in your browser's storage.
        </p>
      </Section>

      <Section title="Who processes it">
        <ul className="list-disc pl-5">
          <li>Supabase: sign-in and database.</li>
          <li>Vercel: hosting.</li>
          <li>
            Anthropic (Claude): your city, formats, interests and goals are sent with event
            summaries to score events for you. Anthropic does not train its models on this API data
            by default.
          </li>
          <li>Resend: sending digest emails.</li>
          <li>Google: sign-in, only if you choose "Continue with Google".</li>
          <li>
            GitHub Actions: runs the daily job that finds new events, scores them for every user and
            sends digests, so it handles profiles and email addresses while it runs.
          </li>
          <li>
            Firecrawl: fetching event pages, including links you add. It receives the link only, no
            personal data.
          </li>
        </ul>
      </Section>

      <Section title="Your choices">
        <ul className="list-disc pl-5">
          <li>Edit your profile, digests and "Who's Going" at any time in Settings.</li>
          <li>Every digest email has a one-click unsubscribe link.</li>
          <li>
            To get a copy of your data or delete your account and everything linked to it, email{" "}
            {contact}. We act on requests within 30 days.
          </li>
        </ul>
      </Section>
    </main>
  );
}
