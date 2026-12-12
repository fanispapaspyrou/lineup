import type { ReactNode } from "react";
import { lineOf } from "../lib/lines.ts";
import {
  FILTER_TYPES,
  FORMATS,
  TYPE_LABEL,
  VIEWS,
  type FeedFormat,
  type FeedQuery,
} from "../lib/feed-query.ts";

/**
 * A filter is a word you press, not a box: pressed, it turns bright and a short stroke underlines
 * it (amber for the "your line" filters, the family's line colour for a type).
 */
function FilterChip({
  pressed,
  onToggle,
  children,
  bar = "var(--color-fg)",
}: {
  pressed: boolean;
  onToggle: () => void;
  children: ReactNode;
  /** The underline's colour when pressed. */
  bar?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onToggle}
      className={`relative inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-1 transition-colors duration-150 ease-out ${
        pressed ? "font-semibold text-fg" : "text-dim hover:text-fg"
      }`}
    >
      {children}
      <span
        aria-hidden="true"
        className={`absolute inset-x-1 bottom-1.5 h-[3px] rounded-pill transition-[opacity,scale] duration-200 ease-out ${
          pressed ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"
        }`}
        style={{ background: bar }}
      />
    </button>
  );
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 self-center bg-rule" />;
}

/** Every row is one line that scrolls sideways, so the filters never stack into a wall. */
const rowClass =
  "-mx-4 flex gap-5 overflow-x-auto px-4 [mask-image:linear-gradient(to_right,black_88%,transparent)] [scrollbar-width:none] sm:mx-0 sm:px-0";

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
      : FILTER_TYPES.filter((type) => enabledTypes.includes(type) || query.types.includes(type));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
        {/* The four views as tabs: which pile of tickets you're looking at. */}
        <div role="group" aria-label="Show" className="flex shrink-0 gap-6">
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
                className={`relative min-h-11 text-lg font-semibold transition-colors duration-150 ease-out ${
                  active ? "text-fg" : "text-dim hover:text-fg"
                }`}
              >
                {view.label}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 bottom-1 h-[3px] rounded-pill bg-fg transition-[opacity,scale] duration-200 ease-out ${
                    active ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"
                  }`}
                />
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Filters"
          className={`${rowClass} lg:justify-end lg:overflow-visible lg:[mask-image:none]`}
        >
          <FilterChip
            bar="var(--color-accent)"
            pressed={query.topOnly}
            onToggle={() => {
              onChange({ ...query, topOnly: !query.topOnly });
            }}
          >
            8+ only
          </FilterChip>
          <FilterChip
            bar="var(--color-accent)"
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
              bar={lineOf(type).color}
              pressed={query.types.includes(type)}
              onToggle={() => {
                // Types add up: press several to see hackathons and fellowships together.
                onChange({
                  ...query,
                  types: query.types.includes(type)
                    ? query.types.filter((other) => other !== type)
                    : [...query.types, type],
                });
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
