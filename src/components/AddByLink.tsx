import { useEffect, useId, useRef, useState, type SyntheticEvent } from "react";
import { Link } from "react-router";
import { apiStream } from "../lib/api.ts";
import type { AddLinkLine, AddLinkStage } from "../shared/api.ts";
import { LinkIcon } from "./icons.tsx";
import { buttonBase, inputClass } from "./ui.tsx";

const STAGES: { stage: AddLinkStage; label: string }[] = [
  { stage: "fetching", label: "Fetching" },
  { stage: "reading", label: "Reading" },
  { stage: "scoring", label: "Scoring" },
];

type State =
  | { kind: "idle" }
  | { kind: "working"; stage: AddLinkStage | null }
  | { kind: "error"; message: string; errorCode?: string };

export interface AddByLinkProps {
  /** The event is in Lineup and scored for this user; `already`: it was there before. */
  onAdded: (eventId: number, already: boolean) => void;
  /** Whether the form is showing: opening it moves focus to the field. */
  open: boolean;
}

/** Paste a link → staged progress from the server's stream → the card lands in the feed. */
export function AddByLink({ onAdded, open }: AddByLinkProps) {
  const [url, setUrl] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const inputId = useId();
  const errorId = useId();
  const working = state.kind === "working";
  // The form opens from a button: go straight to pasting.
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (working) return;
    if (url.trim() === "") {
      setState({ kind: "error", message: "Paste the link to an event page first." });
      input.current?.focus();
      return;
    }
    setState({ kind: "working", stage: null });
    let result: Extract<AddLinkLine, { type: "result" }> | null = null;
    try {
      await apiStream("/events/from-url", { url }, (line) => {
        if (line.type === "stage") setState({ kind: "working", stage: line.stage });
        else result = line;
      });
    } catch {
      // Network or server failure before a result: shown below.
    }
    const final = result as Extract<AddLinkLine, { type: "result" }> | null;
    if (final === null) {
      setState({
        kind: "error",
        message: "Couldn't reach Lineup. Check your connection and try again.",
      });
    } else if (final.ok) {
      setUrl("");
      setState({ kind: "idle" });
      onAdded(final.eventId, final.already);
    } else {
      setState({ kind: "error", message: final.message, errorCode: final.error });
    }
  };

  const reached = (stage: AddLinkStage): "done" | "now" | "todo" => {
    if (state.kind !== "working" || state.stage === null) return "todo";
    const at = STAGES.findIndex((entry) => entry.stage === state.stage);
    const index = STAGES.findIndex((entry) => entry.stage === stage);
    return index < at ? "done" : index === at ? "now" : "todo";
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-2"
      aria-busy={working}
      data-testid="add-by-link"
    >
      {/* A plain cue above the field: this is where you add an event Lineup doesn't have yet. */}
      <label htmlFor={inputId} className="type-data text-dim">
        Add your own event<span className="sr-only"> by link</span>
      </label>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <LinkIcon className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-dim" />
          <input
            ref={input}
            id={inputId}
            type="text"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="Paste an event page link"
            value={url}
            onChange={(event) => {
              setUrl(event.target.value);
              if (state.kind === "error") setState({ kind: "idle" });
            }}
            readOnly={working}
            aria-invalid={state.kind === "error"}
            aria-describedby={state.kind === "error" ? errorId : undefined}
            className={`${inputClass} pl-12 ${working ? "text-dim" : ""}`}
          />
        </div>
        <button
          type="submit"
          disabled={working}
          className={`${buttonBase} shrink-0 bg-fg px-5 text-ground hover:bg-fg-soft`}
        >
          {working ? "Adding…" : state.kind === "error" ? "Try again" : "Add"}
        </button>
      </div>
      {working && (
        <ol
          className="flex animate-rise items-center gap-2 text-dim"
          aria-label="Progress"
          role="status"
          aria-live="polite"
        >
          {STAGES.map(({ stage, label }, index) => {
            const step = reached(stage);
            return (
              <li key={stage} className="flex items-center gap-2">
                {index > 0 && <span aria-hidden="true" className="h-px w-4 bg-fg/25" />}
                <span
                  className={`flex items-center gap-1.5 ${step === "now" ? "font-semibold text-fg" : step === "done" ? "text-fg" : ""}`}
                  aria-current={step === "now" ? "step" : undefined}
                >
                  <span
                    aria-hidden="true"
                    className={`size-2.5 transition-colors duration-300 ${step === "now" ? "animate-pulse bg-accent" : step === "done" ? "bg-fg" : "bg-rule"}`}
                  />
                  {label}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {state.kind === "error" && (
        <div id={errorId} role="alert" className="flex flex-col gap-1">
          <p className="text-danger">{state.message}</p>
          {(state.errorCode === "not_tech" || state.errorCode === "not_html") &&
            url.trim() !== "" && (
              <p className="text-dim">
                Trying to follow an announcements or calendar page?{" "}
                <Link
                  to={`/sources?url=${encodeURIComponent(url.trim())}`}
                  className="font-semibold text-fg underline underline-offset-4 hover:text-accent-text"
                >
                  Watch it in Sources →
                </Link>
              </p>
            )}
        </div>
      )}
    </form>
  );
}
