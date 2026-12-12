import type { z } from "zod";
import { useEffect, useId, useState, type SyntheticEvent, type KeyboardEvent } from "react";
import { Navigate, useNavigate } from "react-router";
import { SendDigestNow } from "../components/SendDigestNow.tsx";
import {
  Button,
  Chip,
  ErrorText,
  FieldLabel,
  inputClass,
  Loading,
  Masthead,
} from "../components/ui.tsx";
import { trackOnSuccess } from "../lib/analytics.ts";
import { api, ApiFailure } from "../lib/api.ts";
import { useSession } from "../lib/session-context.ts";
import type { MeResponse } from "../shared/api.ts";
import { HOME_PLACES, homeById, isBetaHome } from "../shared/cities.ts";
import {
  INTEREST_SUGGESTIONS,
  OPPORTUNITY_TYPES,
  type profileInputSchema,
  MAX_AGE,
  MAX_GOALS_CHARS,
  MAX_INTEREST_CHARS,
  MAX_INTERESTS,
  MIN_AGE,
  type DigestFrequency,
  type Format,
  type OpportunityType,
  type Stage,
} from "../shared/profile.ts";

const FORMAT_OPTIONS: { value: Format; label: string }[] = [
  { value: "local", label: "In person nearby" },
  { value: "online", label: "Online" },
  { value: "travel", label: "Willing to travel" },
];

const STAGE_OPTIONS: { value: Stage; label: string }[] = [
  { value: "high_school", label: "High school" },
  { value: "undergrad", label: "University student" },
  { value: "grad", label: "Master's / PhD" },
  { value: "early_career", label: "Graduate / Founder" },
];

const OPPORTUNITY_GROUPS: { label: string; types: readonly OpportunityType[] }[] = [
  { label: "Hackathons & competitions", types: ["hackathon", "competition"] },
  { label: "Fellowships & summer schools", types: ["fellowship", "summer_school"] },
  { label: "Scholarships & grants", types: ["scholarship"] },
  { label: "Internships", types: ["internship"] },
  { label: "Erasmus & exchanges", types: ["erasmus"] },
  { label: "Conferences, meetups & workshops", types: ["conference", "meetup", "workshop"] },
];

const DIGEST_OPTIONS: { value: DigestFrequency; label: string }[] = [
  { value: "weekly", label: "Weekly" },
  { value: "daily", label: "Daily" },
  { value: "off", label: "Off" },
];

const FIELD_ORDER = [
  "displayName",
  "age",
  "cityId",
  "stage",
  "opportunityTypes",
  "formats",
  "interests",
  "goals",
  "socialUrl",
];

function nameFromEmail(email: string | null): string {
  const local = email?.split("@")[0]?.split(/[._+-]/)[0] ?? "";
  return local === "" ? "" : local.charAt(0).toUpperCase() + local.slice(1);
}

type ProfileInputBody = z.input<typeof profileInputSchema>;

interface Form {
  displayName: string;
  age: string;
  cityId: string;
  stage: Stage | null;
  opportunityTypes: OpportunityType[];
  formats: Format[];
  interests: string[];
  goals: string;
  socialUrl: string;
  showGoing: boolean;
  digestFrequency: DigestFrequency;
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-3" aria-labelledby={id}>
      <legend id={id} className="contents">
        <span className="font-semibold">{title}</span>
      </legend>
      {hint !== undefined && <p className="-mt-2 text-dim">{hint}</p>}
      {children}
    </fieldset>
  );
}

/** One-screen onboarding (SPEC "Auth + onboarding"); the same form edits the profile later. */
export function Onboarding() {
  const session = useSession();
  const navigate = useNavigate();
  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState(false);
  const [scoringCapped, setScoringCapped] = useState(false);
  const [interestDraft, setInterestDraft] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    if (session.status !== "signed-in") return;
    let active = true;
    api<MeResponse>("/me")
      .then((me) => {
        if (!active) return;
        const profile = me.profile;
        setEmail(me.user.email);
        setEditing(profile !== null);
        setScoringCapped(me.scoringCapped === true);
        setForm(
          profile === null
            ? {
                displayName: me.user.name ?? nameFromEmail(me.user.email),
                age: "",
                cityId: "athens",
                stage: null,
                opportunityTypes: [...OPPORTUNITY_TYPES],
                formats: ["local", "online"],
                interests: [],
                goals: "",
                socialUrl: "",
                showGoing: false,
                digestFrequency: "weekly",
              }
            : {
                // Only the editable fields: the server rejects anything else (profileHash, ...).
                displayName: profile.displayName,
                age: profile.age === null ? "" : String(profile.age),
                cityId:
                  profile.cityId !== null && homeById(profile.cityId) !== undefined
                    ? profile.cityId
                    : "",
                stage: profile.stage,
                opportunityTypes: profile.opportunityTypes,
                formats: profile.formats,
                interests: profile.interests,
                goals: profile.goals,
                socialUrl: profile.socialUrl ?? "",
                showGoing: profile.showGoing,
                digestFrequency: profile.digestFrequency,
              },
        );
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [session.status]);

  if (session.status === "signed-out") return <Navigate to="/signin" replace />;

  const update = (patch: Partial<Form>) => {
    setForm((current) => (current === null ? current : { ...current, ...patch }));
  };

  const toggle = <T,>(list: T[], value: T): T[] =>
    list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

  const scoringLocked = editing && scoringCapped;

  const toggleGroup = (types: readonly OpportunityType[]) => {
    if (form === null || scoringLocked) return;
    const allOn = types.every((type) => form.opportunityTypes.includes(type));
    const next = allOn
      ? form.opportunityTypes.filter((type) => !types.includes(type))
      : [...new Set([...form.opportunityTypes, ...types])];
    update({ opportunityTypes: next });
  };

  const addInterest = () => {
    const value = interestDraft.trim().toLowerCase().slice(0, MAX_INTEREST_CHARS);
    if (scoringLocked || form === null || value === "") return;
    if (!form.interests.includes(value) && form.interests.length < MAX_INTERESTS)
      update({ interests: [...form.interests, value] });
    setInterestDraft("");
  };

  const onInterestKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addInterest();
    }
  };

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (form === null) return;
    const local: Record<string, string> = {};
    if (form.displayName.trim() === "") local.displayName = "Add the name others will see";
    if (form.age.trim() !== "") {
      const parsedAge = Number(form.age.trim());
      if (!/^\d+$/.test(form.age.trim()) || parsedAge < MIN_AGE || parsedAge > MAX_AGE)
        local.age = `Enter an age between ${String(MIN_AGE)} and ${String(MAX_AGE)}`;
    }
    if (form.opportunityTypes.length === 0) local.opportunityTypes = "Pick at least one";
    if (form.formats.length === 0) local.formats = "Pick at least one";
    if (form.interests.length === 0) local.interests = "Add at least one interest";
    setErrors(local);
    if (Object.keys(local).length > 0) {
      focusFirstError(local);
      return;
    }
    const saved = trackOnSuccess("profile_saved", { editing });
    setSaving(true);
    try {
      await api("/me", {
        method: "PUT",
        body: JSON.stringify(toPayload(form)),
      });
      saved();
      void navigate("/app", { replace: true });
    } catch (caught) {
      const fields = caught instanceof ApiFailure ? caught.body.fields : undefined;
      setErrors(fields ?? { form: "Couldn't save. Check your connection and try again." });
      if (fields !== undefined) focusFirstError(fields);
      setSaving(false);
    }
  };

  if (loadError)
    return (
      <Shell>
        <ErrorText>Couldn't load your profile. Refresh to try again.</ErrorText>
      </Shell>
    );
  if (form === null)
    return (
      <Shell>
        <Loading label="Loading your profile…" />
      </Shell>
    );

  const suggestions = [...new Set([...INTEREST_SUGGESTIONS, ...form.interests])];
  const chosenHome = homeById(form.cityId);
  const betaHome = chosenHome !== undefined && isBetaHome(chosenHome) ? chosenHome : undefined;

  return (
    <Shell>
      <header className="flex flex-col gap-2">
        <h1 className="type-display text-display-2xl sm:text-display-3xl">
          {editing ? "Your profile" : "Tune your lineup"}
        </h1>
        <p className="text-lg text-dim">
          {editing
            ? "Changes to age, city, stage, opportunity types, formats, interests, or goals re-score your feed."
            : "Tell us what you're after. Every opportunity gets scored for you, with a reason."}
        </p>
      </header>

      {scoringLocked && (
        <div
          role="status"
          data-testid="scoring-locked-banner"
          className="flex flex-col gap-1 rounded-control border border-fg/25 bg-surface px-4 py-3"
        >
          <p className="font-semibold text-fg">Daily AI re-scoring limit reached</p>
          <p className="text-dim">
            Matching preferences are locked until midnight UTC. You can still update your name,
            link, Who's Going, and email digest below.
          </p>
        </div>
      )}

      <form className="flex flex-col gap-9" onSubmit={(event) => void submit(event)} noValidate>
        <div className="flex flex-col gap-2">
          <FieldLabel htmlFor="displayName" hint="Shown in Who's Going">
            Your name
          </FieldLabel>
          <input
            id="displayName"
            autoComplete="name"
            maxLength={80}
            value={form.displayName}
            onChange={(event) => {
              update({ displayName: event.target.value });
            }}
            className={inputClass}
            aria-invalid={errors.displayName !== undefined}
          />
          {errors.displayName !== undefined && <ErrorText>{errors.displayName}</ErrorText>}
        </div>

        <div className="flex flex-col gap-2">
          <FieldLabel htmlFor="age" hint="Optional · filters by age">
            Your age
          </FieldLabel>
          <input
            id="age"
            type="text"
            inputMode="numeric"
            maxLength={3}
            placeholder="e.g. 20"
            disabled={scoringLocked}
            value={form.age}
            onChange={(event) => {
              update({ age: event.target.value.replace(/[^\d]/g, "") });
            }}
            className={inputClass}
            aria-invalid={errors.age !== undefined}
          />
          {errors.age !== undefined && <ErrorText>{errors.age}</ErrorText>}
        </div>

        <div className="flex flex-col gap-2">
          <FieldLabel htmlFor="cityId">Your city</FieldLabel>
          <div className="relative">
            <select
              id="cityId"
              disabled={scoringLocked}
              value={form.cityId}
              onChange={(event) => {
                update({ cityId: event.target.value });
              }}
              className={`${inputClass} appearance-none pr-12`}
            >
              {HOME_PLACES.map((city) => (
                <option key={city.id} value={city.id}>
                  {isBetaHome(city) ? `${city.name} (beta)` : city.name}
                </option>
              ))}
              <option value="">Other / anywhere</option>
            </select>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className="pointer-events-none absolute right-4 top-1/2 size-5 -translate-y-1/2 text-fg"
            >
              <path d="M5 8l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </div>
          {errors.cityId !== undefined && <ErrorText>{errors.cityId}</ErrorText>}
          {betaHome !== undefined && (
            <p className="text-dim">
              {betaHome.countrywide === true ? "Outside Athens" : betaHome.name} is in beta: we're
              still adding local sources, so expect few nearby events for now. Online and travel
              picks aren't affected.
            </p>
          )}
        </div>

        <Section title="Your stage" hint="Optional · filters student-only programmes">
          <div id="stage" tabIndex={-1} className="flex flex-wrap gap-2">
            {STAGE_OPTIONS.map((option) => (
              <Chip
                key={option.value}
                disabled={scoringLocked}
                pressed={form.stage === option.value}
                onToggle={() => {
                  update({ stage: form.stage === option.value ? null : option.value });
                }}
              >
                {option.label}
              </Chip>
            ))}
          </div>
          {errors.stage !== undefined && <ErrorText>{errors.stage}</ErrorText>}
        </Section>

        <Section title="What you're looking for" hint="Uncheck anything you don't want scored.">
          <div id="opportunityTypes" tabIndex={-1} className="flex flex-wrap gap-2">
            {OPPORTUNITY_GROUPS.map((group) => (
              <Chip
                key={group.label}
                disabled={scoringLocked}
                pressed={group.types.some((type) => form.opportunityTypes.includes(type))}
                onToggle={() => {
                  toggleGroup(group.types);
                }}
              >
                {group.label}
              </Chip>
            ))}
          </div>
          {errors.opportunityTypes !== undefined && (
            <ErrorText>{errors.opportunityTypes}</ErrorText>
          )}
        </Section>

        <Section title="How you'll go">
          <div id="formats" tabIndex={-1} className="flex flex-wrap gap-2">
            {FORMAT_OPTIONS.map((option) => (
              <Chip
                key={option.value}
                disabled={scoringLocked}
                pressed={form.formats.includes(option.value)}
                onToggle={() => {
                  update({ formats: toggle(form.formats, option.value) });
                }}
              >
                {option.label}
              </Chip>
            ))}
          </div>
          {errors.formats !== undefined && <ErrorText>{errors.formats}</ErrorText>}
        </Section>

        <Section title="Interests" hint="Tap a few, or add your own.">
          <div id="interests" tabIndex={-1} className="flex flex-wrap gap-2">
            {suggestions.map((interest) => (
              <Chip
                key={interest}
                disabled={scoringLocked}
                pressed={form.interests.includes(interest)}
                onToggle={() => {
                  update({ interests: toggle(form.interests, interest) });
                }}
              >
                {interest}
              </Chip>
            ))}
          </div>
          <div className="flex gap-2">
            <label htmlFor="interest-draft" className="sr-only">
              Add an interest
            </label>
            <input
              id="interest-draft"
              placeholder="e.g. climate tech"
              maxLength={MAX_INTEREST_CHARS}
              disabled={scoringLocked}
              value={interestDraft}
              onChange={(event) => {
                setInterestDraft(event.target.value);
              }}
              onKeyDown={onInterestKey}
              className={inputClass}
            />
            <Button
              type="button"
              variant="ghost"
              onClick={addInterest}
              disabled={scoringLocked || interestDraft.trim() === ""}
            >
              Add
            </Button>
          </div>
          {errors.interests !== undefined && <ErrorText>{errors.interests}</ErrorText>}
        </Section>

        <div className="flex flex-col gap-2">
          <FieldLabel
            htmlFor="goals"
            hint={`${String(form.goals.length)}/${String(MAX_GOALS_CHARS)}`}
          >
            Your goal
          </FieldLabel>
          <textarea
            id="goals"
            rows={3}
            maxLength={MAX_GOALS_CHARS}
            disabled={scoringLocked}
            placeholder="Win a robotics competition this year"
            value={form.goals}
            onChange={(event) => {
              update({ goals: event.target.value });
            }}
            className={`${inputClass} py-3`}
          />
          {errors.goals !== undefined && <ErrorText>{errors.goals}</ErrorText>}
        </div>

        <div className="flex flex-col gap-2">
          <FieldLabel htmlFor="socialUrl" hint="Optional">
            A link to you
          </FieldLabel>
          <input
            id="socialUrl"
            type="url"
            inputMode="url"
            placeholder="https://github.com/you"
            value={form.socialUrl}
            onChange={(event) => {
              update({ socialUrl: event.target.value });
            }}
            className={inputClass}
            aria-invalid={errors.socialUrl !== undefined}
          />
          {errors.socialUrl !== undefined && <ErrorText>{errors.socialUrl}</ErrorText>}
        </div>

        <label className="flex cursor-pointer items-start justify-between gap-4 rounded-card border border-fg/25 bg-surface p-4 transition-colors duration-150 hover:border-fg">
          <span className="flex flex-col gap-1">
            <span className="font-semibold">Show me in Who's Going</span>
            <span className="text-dim">
              Other members see your name and link on events you mark Going. Off means you're
              neither shown nor counted.
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={form.showGoing}
            onChange={(event) => {
              update({ showGoing: event.target.checked });
            }}
            className="mt-1 size-6 shrink-0 accent-accent"
          />
        </label>

        <Section title="Email digest of your 8+ matches">
          <div className="flex flex-wrap gap-2">
            {DIGEST_OPTIONS.map((option) => (
              <Chip
                key={option.value}
                pressed={form.digestFrequency === option.value}
                onToggle={() => {
                  update({ digestFrequency: option.value });
                }}
              >
                {option.label}
              </Chip>
            ))}
          </div>
          {editing && <SendDigestNow email={email} />}
        </Section>

        {errors.form !== undefined && <ErrorText>{errors.form}</ErrorText>}
        {/* A paper band under the sticky button, so the form scrolls beneath solid ground. */}
        <div className="sticky bottom-0 -mx-4 border-t border-fg/15 bg-ground px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:-mx-6 sm:px-6">
          <Button type="submit" disabled={saving} className="w-full">
            {saving ? "Saving…" : editing ? "Save changes" : "Continue"}
          </Button>
        </div>
      </form>
    </Shell>
  );
}

/** The PUT /me body, field by field, so nothing else in the form state can leak into it. */
function toPayload(form: Form): ProfileInputBody {
  const trimmedAge = form.age.trim();
  return {
    displayName: form.displayName,
    age: trimmedAge === "" ? null : Number(trimmedAge),
    cityId: form.cityId === "" ? null : form.cityId,
    stage: form.stage,
    opportunityTypes: form.opportunityTypes,
    formats: form.formats,
    interests: form.interests,
    goals: form.goals,
    socialUrl: form.socialUrl,
    showGoing: form.showGoing,
    digestFrequency: form.digestFrequency,
  };
}

function focusFirstError(errors: Record<string, string>) {
  const first = FIELD_ORDER.find((key) => errors[key] !== undefined);
  if (first !== undefined) document.getElementById(first)?.focus();
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <Masthead to="/app">
        <a href="/privacy" className="inline-flex min-h-11 items-center underline">
          Privacy
        </a>
      </Masthead>
      <main className="mx-auto flex w-full max-w-xl flex-col gap-8 px-4 pt-10 sm:px-6">
        {children}
      </main>
    </div>
  );
}
