import type { ReactNode } from "react";
import { AnalyticsSettings } from "../components/Analytics.tsx";
import { Masthead } from "../components/ui.tsx";

// Linked from the Google OAuth consent screen and the landing footer. Keep it true to docs/SPEC.md:
// when a feature changes what data Lineup collects or who processes it, update this page too.

const CONTACT_EMAIL = "fpapaspyrou2008@gmail.com";
const UPDATED = "30 December 2026";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-fg pt-6">
      <h2 className="type-display text-display-md">{title}</h2>
      {children}
    </section>
  );
}

export function Privacy() {
  const contact = (
    <a
      className="font-medium underline decoration-fg/35 decoration-2"
      href={`mailto:${CONTACT_EMAIL}`}
    >
      {CONTACT_EMAIL}
    </a>
  );
  return (
    <div className="min-h-dvh">
      <Masthead />
      <main className="mx-auto flex max-w-2xl flex-col gap-10 px-4 pb-20 pt-12 text-lg leading-relaxed sm:px-6">
        <header className="flex flex-col gap-4">
          <h1 className="type-display text-display-2xl sm:text-display-3xl">Privacy policy</h1>
          <p className="text-dim">Last updated {UPDATED}</p>
          <p id="contact">
            Lineup finds tech events and scores them for you. This page explains what we collect,
            why, and who helps us run the service. Questions or requests: {contact}.
          </p>
        </header>

        <Section title="Optional analytics">
          <p>
            If you allow analytics, PostHog receives page paths (including the first public page you
            visit in this tab after opting in), sign-up requests, Google sign-in redirects,
            successful sign-ins, profile saves and event status changes. We include the feed view,
            score and action, without event titles, email addresses, form contents or private links.
            We use a random ID for this tab until sign-in and your account ID while signed in. We
            never record your screen.
          </p>
          <p>
            Your choice is saved in this browser. You can turn analytics off here at any time. This
            stops future PostHog events. Lineup still measures recommendation views and active days
            as described below.
          </p>
          <AnalyticsSettings />
        </Section>

        <Section title="What we collect">
          <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-fg">
            <li>
              Your account: email address, and your name and profile picture if you sign in with
              Google.
            </li>
            <li>
              Your profile: display name, optional age, optional education/career stage, city,
              chosen opportunity types, preferred formats, interests, goals, an optional social
              link, your digest frequency and whether you appear in "Who's Going".
            </li>
            <li>What you do with events: saved, going and dismissed, and links you add.</li>
            <li>Which days you used Lineup while signed in.</li>
            <li>
              When a public recommendation first appears in view on your For you feed and whether
              you open its details. We store this against your account and the event.
            </li>
            <li>
              What Lineup works out for you: each event's score and "why it fits" reason, and which
              events were sent to you in digests and when.
            </li>
            <li>
              Service logs: a record of the AI requests made for your account (including the links
              you added), and the request logs, such as IP addresses, that our hosting providers
              keep.
            </li>
          </ul>
        </Section>

        <Section title="How we use it">
          <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-fg">
            <li>To score events for you and explain why each one fits.</li>
            <li>To email you digests of strong matches, if you leave digests on.</li>
            <li>
              To measure how many people use Lineup and how often people open, save or plan to
              attend events they see. We report only totals.
            </li>
            <li>
              "Who's Going" is off unless you turn it on. When it is on, other signed-in Lineup
              users see your name and social link on events you marked as going. People who leave it
              off are not shown or counted.
            </li>
            <li>
              Events you add by link are visible to people who add the same link. If our scout finds
              the event independently, it can also appear in other feeds. We keep who added it
              private.
            </li>
          </ul>
          <p>
            We don't sell your data, show ads, or use tracking cookies. Your sign-in session is kept
            in your browser's storage.
          </p>
        </Section>

        <Section title="Who processes it">
          <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-fg">
            <li>Supabase: sign-in and database.</li>
            <li>Vercel: hosting.</li>
            <li>
              Anthropic (Claude): your optional age and education/career stage, city, formats,
              interests and goals are sent with event summaries to check eligibility and score
              events for you. So are the title, type and tags of up to 12 events you saved, marked
              as going, dismissed or removed, so scores follow your taste. Claude also reads the
              pages behind the links and sources you add. Your name and email are not sent.
              Anthropic does not train its models on this API data by default.
            </li>
            <li>Resend: sending digest emails.</li>
            <li>
              Google: the sign-in and sign-up pages load Google's sign-in button from Google, so
              Google sees that you opened them. Google only shares your name and email with us if
              you choose "Continue with Google".
            </li>
            <li>
              GitHub Actions: runs the daily job that finds new events, scores them for every user
              and sends digests, so it handles profiles and email addresses while it runs.
            </li>
            <li>
              Firecrawl: fetching event pages, including links you add. It receives the link only,
              no personal data.
            </li>
          </ul>
        </Section>

        <Section title="Your choices">
          <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-fg">
            <li>Edit your profile, digests and "Who's Going" at any time in Settings.</li>
            <li>Every digest email has a one-click unsubscribe link.</li>
            <li>
              To get a copy of your data or delete your account and everything linked to it, email{" "}
              {contact}. We act on requests within 30 days.
            </li>
          </ul>
        </Section>
      </main>
    </div>
  );
}
