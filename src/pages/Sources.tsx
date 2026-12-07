import { useEffect, useId, useRef, useState, type SyntheticEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { ChevronIcon, LinkIcon } from "../components/icons.tsx";
import { buttonBase, FieldLabel, inputClass, Masthead, mastLinkClass } from "../components/ui.tsx";
import { api, ApiFailure } from "../lib/api.ts";
import { auth } from "../lib/auth.ts";
import { safeHttpUrl } from "../lib/format.ts";
import { useSession } from "../lib/session-context.ts";
import type {
  AddSourceResponse,
  CustomSourceKind,
  GlobalSourceSummary,
  RemoveSourceResponse,
  SourcesResponse,
  WatchedSource,
} from "../shared/api.ts";

const KIND_LABELS: Record<CustomSourceKind, string> = {
  page: "Announcements page",
  rss: "RSS feed",
  ics: "Calendar (.ics)",
  luma: "Luma calendar",
};

function displayUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    const path = parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/$/, "");
    return `${parsed.hostname.replace(/^www\./, "")}${path}`;
  } catch {
    return raw;
  }
}

function formatChecked(iso: string | null): string {
  if (iso === null) return "Checked daily";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "Checked daily";
  return `Last checked ${new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(parsed))}`;
}

interface Toast {
  id: number;
  message: string;
  undoUrl?: string;
}

export function Sources() {
  const session = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialUrl = searchParams.get("url") ?? "";
  const [url, setUrl] = useState(initialUrl);
  const [watched, setWatched] = useState<WatchedSource[]>([]);
  const [limit, setLimit] = useState(3);
  const [globalSources, setGlobalSources] = useState<GlobalSourceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<{ code: string; message: string } | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [showGlobal, setShowGlobal] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const nextToastId = useRef(0);

  const inputId = useId();
  const errorId = useId();

  const showToast = (message: string, undoUrl?: string) => {
    nextToastId.current += 1;
    setToast({
      id: nextToastId.current,
      message,
      ...(undoUrl === undefined ? {} : { undoUrl }),
    });
  };

  useEffect(() => {
    if (session.status !== "signed-in") return;
    let cancelled = false;
    api<SourcesResponse>("/sources")
      .then((data) => {
        if (cancelled) return;
        setWatched((prev) => {
          const seen = new Set(data.watched.map((item) => item.id));
          const extra = prev.filter((item) => !seen.has(item.id));
          return [...extra, ...data.watched];
        });
        setLimit(data.limit);
        setGlobalSources(data.globalSources);
        setLoadError(null);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError("Couldn't load your sources. Try refreshing.");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [session.status, reloadNonce]);

  useEffect(() => {
    if (toast === null) return;
    const timer = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, 6_000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [toast]);

  if (session.status === "loading") {
    return (
      <div className="min-h-dvh">
        <Masthead to="/app" />
        <main className="mx-auto w-full max-w-2xl px-4 pt-12 sm:px-6">
          <p className="text-muted" role="status">
            Loading…
          </p>
        </main>
      </div>
    );
  }

  if (session.status === "signed-out") return <Navigate to="/signin" replace />;

  const atLimit = watched.length >= limit;

  const handleAdd = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (loading || submitting || atLimit) return;
    const trimmed = url.trim();
    if (trimmed === "") {
      setFormError({
        code: "bad_url",
        message: "Paste an announcements page, RSS feed, or calendar link first.",
      });
      document.getElementById(inputId)?.focus();
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const result = await api<AddSourceResponse>("/sources", {
        method: "POST",
        body: JSON.stringify({ url: trimmed }),
      });
      if (result.ok) {
        setUrl("");
        if (searchParams.has("url")) setSearchParams({}, { replace: true });
        setWatched((prev) =>
          prev.some((item) => item.id === result.source.id) ? prev : [result.source, ...prev],
        );
        showToast(
          result.already
            ? `Already watching ${result.source.title}`
            : `Watching ${result.source.title}`,
        );
      } else {
        setFormError({ code: result.error, message: result.message });
      }
    } catch (error) {
      if (error instanceof ApiFailure) {
        const message =
          typeof error.body.message === "string"
            ? error.body.message
            : "Couldn't add that source. Check the link and try again.";
        setFormError({ code: error.body.error, message });
      } else {
        setFormError({
          code: "network",
          message: "Couldn't reach Lineup. Check your connection and try again.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (source: WatchedSource) => {
    if (removingId !== null) return;
    setRemovingId(source.id);
    setFormError(null);
    try {
      await api<RemoveSourceResponse>(`/sources/${String(source.id)}`, { method: "DELETE" });
      setWatched((prev) => prev.filter((item) => item.id !== source.id));
      showToast(`Removed ${source.title}`, source.url);
    } catch {
      showToast("Couldn't remove that source. Try again.");
    } finally {
      setRemovingId(null);
    }
  };

  const handleUndo = async (undoUrl: string) => {
    setToast(null);
    try {
      const result = await api<AddSourceResponse>("/sources", {
        method: "POST",
        body: JSON.stringify({ url: undoUrl }),
      });
      if (result.ok) {
        setWatched((prev) =>
          prev.some((item) => item.id === result.source.id) ? prev : [result.source, ...prev],
        );
      }
    } catch {
      showToast("Couldn't restore that source. Paste it again above.");
    }
  };

  return (
    <div className="min-h-dvh">
      <Masthead to="/app">
        <Link to="/app" className={mastLinkClass}>
          Feed
        </Link>
        <Link to="/onboarding" className={mastLinkClass}>
          Profile
        </Link>
        <button
          type="button"
          onClick={() => void auth.signOut()}
          className={`${mastLinkClass} text-muted-on-ink hover:text-paper`}
        >
          Sign out
        </button>
      </Masthead>

      <main className="mx-auto flex w-full max-w-2xl flex-col gap-9 px-4 pb-28 pt-8 sm:px-6 sm:pt-12">
        <header className="flex flex-col gap-2">
          <h1 className="font-bill text-bill-2xl sm:text-bill-3xl">Your sources</h1>
          <p className="text-lg text-muted">
            Watch up to {String(limit)} department announcements pages, RSS feeds, or calendars.
            Lineup checks them daily and surfaces only matching events and opportunities.
          </p>
        </header>

        <form
          onSubmit={(event) => void handleAdd(event)}
          className="flex flex-col gap-3"
          aria-busy={submitting}
          data-testid="add-source-form"
        >
          <FieldLabel
            htmlFor={inputId}
            hint={`${String(watched.length)} of ${String(limit)} watched`}
          >
            Watch a source
          </FieldLabel>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <LinkIcon className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" />
              <input
                id={inputId}
                type="text"
                inputMode="url"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="Paste a page, RSS, or calendar link"
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value);
                  if (formError !== null) setFormError(null);
                }}
                disabled={loading || atLimit}
                readOnly={submitting}
                aria-invalid={formError !== null}
                aria-describedby={formError !== null ? errorId : undefined}
                className={`${inputClass} pl-12 ${submitting ? "text-muted" : ""}`}
              />
            </div>
            <button
              type="submit"
              disabled={loading || submitting || atLimit}
              className={`${buttonBase} shrink-0 bg-ink px-5 text-paper hover:bg-ink-soft`}
            >
              {submitting ? "Checking…" : "Watch"}
            </button>
          </div>
          {atLimit && (
            <p className="text-muted">
              You&apos;re watching {String(limit)} of {String(limit)} sources. Remove one below to
              watch another.
            </p>
          )}
          {formError !== null && (
            <div id={errorId} role="alert" className="flex flex-col gap-1">
              <p className="text-danger">{formError.message}</p>
              {formError.code === "single_event" && (
                <p className="text-muted">
                  <Link
                    to="/app"
                    className="font-semibold text-ink underline underline-offset-4 hover:text-accent"
                  >
                    Go to your lineup feed to paste this event →
                  </Link>
                </p>
              )}
            </div>
          )}
        </form>

        <section className="flex flex-col gap-3" aria-labelledby="watched-heading">
          <h2 id="watched-heading" className="font-semibold text-ink">
            Watching
          </h2>
          {loading ? (
            <p className="text-muted" role="status">
              Loading your sources…
            </p>
          ) : loadError !== null ? (
            <div className="flex items-center justify-between gap-4 rounded-card border border-ink/20 bg-card p-4">
              <p className="text-danger">{loadError}</p>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setLoadError(null);
                  setReloadNonce((n) => n + 1);
                }}
                className="min-h-11 shrink-0 rounded-control border border-ink/25 px-4 font-semibold text-ink hover:border-ink"
              >
                Retry
              </button>
            </div>
          ) : watched.length === 0 ? (
            <div className="rounded-card border border-dashed border-ink/20 px-5 py-6 text-muted">
              No personal sources yet. Paste a university announcements page (like AUEB), Luma
              calendar, or RSS feed above and Lineup will monitor it for you.
            </div>
          ) : (
            <ul className="flex flex-col gap-3" data-testid="watched-sources-list">
              {watched.map((source) => (
                <li
                  key={source.id}
                  data-testid="watched-source"
                  className="flex flex-col gap-3 rounded-card border border-ink/15 bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-ink">{source.title}</p>
                      <span className="rounded-pill border border-ink/15 bg-paper px-2.5 py-0.5 text-sm text-muted">
                        {KIND_LABELS[source.kind]}
                      </span>
                    </div>
                    {safeHttpUrl(source.url) !== null ? (
                      <a
                        href={safeHttpUrl(source.url) ?? undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 block truncate text-muted underline-offset-4 hover:text-ink hover:underline"
                      >
                        {displayUrl(source.url)}
                      </a>
                    ) : (
                      <span className="mt-1 block truncate text-muted">
                        {displayUrl(source.url)}
                      </span>
                    )}
                    <p
                      className={`mt-1 ${source.pausedAt !== null ? "font-medium text-danger" : "text-muted"}`}
                    >
                      {source.pausedAt !== null
                        ? "Paused · couldn't reach this page 3 times in a row"
                        : formatChecked(source.lastCheckedAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={removingId === source.id}
                    onClick={() => void handleRemove(source)}
                    aria-label={`Remove ${source.title}`}
                    className="min-h-11 shrink-0 self-start rounded-control border border-ink/20 bg-paper px-4 font-medium text-ink transition-colors duration-150 hover:border-danger hover:text-danger disabled:opacity-50 sm:self-center"
                  >
                    {removingId === source.id ? "Removing…" : "Remove"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {globalSources.length > 0 && (
          <section className="flex flex-col gap-3" aria-label="Tracked globally by Lineup">
            <button
              type="button"
              aria-expanded={showGlobal}
              onClick={() => {
                setShowGlobal((open) => !open);
              }}
              className="flex min-h-12 w-full items-center justify-between border-y border-ink/15 py-3 text-left font-semibold text-ink transition-colors hover:text-accent"
            >
              <span>Tracked globally by Lineup ({String(globalSources.length)} sources)</span>
              <ChevronIcon
                className={`size-5 shrink-0 text-muted transition-transform duration-150 ${showGlobal ? "rotate-180" : ""}`}
              />
            </button>
            {showGlobal && (
              <ul
                className="divide-y divide-ink/10 rounded-card border border-ink/15 bg-card"
                data-testid="global-sources-list"
              >
                {globalSources.map((source) => (
                  <li
                    key={`${source.kind}:${source.name}`}
                    className="flex items-center justify-between gap-4 px-4 py-3"
                  >
                    <span className="font-medium text-ink">{source.name}</span>
                    <span className="shrink-0 text-sm capitalize text-muted">{source.cadence}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </main>

      {toast !== null && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center justify-between gap-4 rounded-control bg-ink px-4 py-3 text-paper shadow-lg"
        >
          <span>{toast.message}</span>
          {toast.undoUrl !== undefined && (
            <button
              type="button"
              onClick={() => {
                const target = toast.undoUrl;
                if (target !== undefined) void handleUndo(target);
              }}
              className="min-h-9 shrink-0 rounded-control px-3 font-semibold text-accent hover:bg-ink-soft"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
