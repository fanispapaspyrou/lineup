import type { ReactNode } from "react";
import {
  FILTER_TYPES,
  FORMATS,
  TYPE_LABEL,
  VIEWS,
  type FeedFormat,
  type FeedQuery,
} from "../lib/feed-query.ts";

function FilterChip({
  pressed,
  onToggle,
  children,
  hot = false,
  quiet = false,
}: {
  pressed: boolean;
  onToggle: () => void;
  children: ReactNode;
  hot?: boolean;
  /** Type chips: a lighter, smaller second tier under the quick filters. */
  quiet?: boolean;
}) {
  const on = hot ? "border-accent bg-accent text-ink" : "border-ink bg-ink text-paper";
  const off = quiet
    ? "border-transparent bg-ink/5 text-ink hover:bg-ink/10"
    : "border-ink/20 bg-card text-ink hover:border-ink";
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onToggle}
      className={`min-h-10 shrink-0 whitespace-nowrap rounded-pill border px-3.5 transition-[background-color,border-color,color,scale] duration-150 ease-out active:scale-97 ${
        pressed ? on : off
      }`}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 self-center bg-ink/20" />;
}

/** Phones scroll each row sideways; wider screens wrap. */
const rowClass =
  "-mx-4 flex gap-2 overflow-x-auto px-4 [mask-image:linear-gradient(to_right,black_88%,transparent)] [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:[mask-image:none]";

export function FeedFilters({
  query,
  onChange,
  enabledFormats,
  enabledTypes,
}: {
  query: FeedQuery;
  onChange: (next: FeedQuery) => void;
  /** Formats turned on in the user's profile; disabled formats are hidden unless active in the URL. */
  enabledFormats?: readonly FeedFormat[];
  /** Opportunity types turned on in the user's profile; disabled types stay hidden unless active in the URL. */
  enabledTypes?: readonly string[];
}) {
  const visibleFormats =
    enabledFormats === undefined
      ? FORMATS
      : FORMATS.filter(
          (format) => enabledFormats.includes(format.value) || query.format === format.value,
        );
  const visibleTypes =
    enabledTypes === undefined
      ? FILTER_TYPES
      : FILTER_TYPES.filter((type) => enabledTypes.includes(type) || query.type === type);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
        {/* The four views as a segmented control: which pile of tickets you're looking at. */}
        <div
          role="group"
          aria-label="Show"
          className="grid shrink-0 grid-cols-4 gap-1 rounded-control bg-ink/5 p-1 lg:w-96"
        >
          {VIEWS.map((view) => {
            const active = query.view === view.value;
            return (
              <button
                key={view.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onChange({ ...query, view: view.value });
                }}
                className={`min-h-10 rounded-control px-2 font-semibold transition-[background-color,color,box-shadow] duration-150 ease-out ${
                  active ? "bg-card text-ink shadow-control" : "text-muted hover:text-ink"
                }`}
              >
                {view.label}
              </button>
            );
          })}
        </div>

        <div role="group" aria-label="Filters" className={`${rowClass} lg:justify-end`}>
          <FilterChip
            hot
            pressed={query.topOnly}
            onToggle={() => {
              onChange({ ...query, topOnly: !query.topOnly });
            }}
          >
            8+ only
          </FilterChip>
          <FilterChip
            hot
            pressed={query.closingSoon}
            onToggle={() => {
              onChange({ ...query, closingSoon: !query.closingSoon });
            }}
          >
            Closing soon
          </FilterChip>
          {visibleFormats.length > 0 && <Divider />}
          {visibleFormats.map((format) => (
            <FilterChip
              key={format.value}
              pressed={query.format === format.value}
              onToggle={() => {
                onChange({ ...query, format: query.format === format.value ? null : format.value });
              }}
            >
              {format.label}
            </FilterChip>
          ))}
        </div>
      </div>

      {visibleTypes.length > 0 && (
        <div role="group" aria-label="Types" className={rowClass}>
          {visibleTypes.map((type) => (
            <FilterChip
              key={type}
              quiet
              pressed={query.type === type}
              onToggle={() => {
                onChange({ ...query, type: query.type === type ? null : type });
              }}
            >
              {TYPE_LABEL[type] ?? type}
            </FilterChip>
          ))}
        </div>
      )}
    </div>
  );
}
