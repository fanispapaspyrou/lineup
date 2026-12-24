import { useState, type ReactNode } from "react";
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
 * it (ink, or the family's colour for a type).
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
        className={`absolute inset-x-1 bottom-1.5 h-1 transition-[opacity,scale] duration-200 ease-out ${
          pressed ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"
        }`}
        style={{ background: bar }}
      />
    </button>
  );
}

/** Wrapped inside the phone's filter panel; one line each on wider screens. */
const rowClass =
  "flex flex-wrap gap-x-5 sm:flex-nowrap sm:overflow-x-auto sm:[scrollbar-width:none]";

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
  // Phones keep the refinements behind one button, so tickets start on the first screen.
  const [open, setOpen] = useState(false);
  const active =
    Number(query.topOnly) +
    Number(query.closingSoon) +
    Number(query.format !== null) +
    query.types.length;
  const panel = open ? "" : "max-sm:hidden";
  return (
    <div className="flex flex-col">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between lg:gap-6">
        <div className="flex items-center justify-between gap-3">
          {/* The four views as tabs: which pile of tickets you're looking at. */}
          <div role="group" aria-label="Show" className="flex shrink-0 gap-4 sm:gap-6">
            {VIEWS.map((view) => {
              const current = query.view === view.value;
              return (
                <button
                  key={view.value}
                  type="button"
                  aria-pressed={current}
                  onClick={() => {
                    onChange({ ...query, view: view.value });
                  }}
                  className={`relative min-h-11 font-semibold sm:text-lg transition-colors duration-150 ease-out ${
                    current ? "text-fg" : "text-dim hover:text-fg"
                  }`}
                >
                  {view.label}
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 bottom-1 h-1 bg-fg transition-[opacity,scale] duration-200 ease-out ${
                      current ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"
                    }`}
                  />
                </button>
              );
            })}
          </div>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => {
              setOpen((value) => !value);
            }}
            className={`min-h-11 shrink-0 px-3 font-semibold transition-colors duration-150 sm:hidden ${open || active > 0 ? "bg-fg text-ground" : "bg-surface-2"}`}
          >
            {active > 0 ? `Filters (${String(active)})` : "Filters"}
          </button>
        </div>

        <div role="group" aria-label="Filters" className={`${rowClass} ${panel} lg:justify-end`}>
          <FilterChip
            pressed={query.topOnly}
            onToggle={() => {
              onChange({ ...query, topOnly: !query.topOnly });
            }}
          >
            8+ only
          </FilterChip>
          <FilterChip
            pressed={query.closingSoon}
            onToggle={() => {
              onChange({ ...query, closingSoon: !query.closingSoon });
            }}
          >
            Closing soon
          </FilterChip>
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
        <div role="group" aria-label="Types" className={`${rowClass} ${panel}`}>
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
