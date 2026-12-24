import { useState, type ReactNode } from "react";
import { FilterIcon } from "./icons.tsx";
import {
  FILTER_TYPES,
  FORMATS,
  TYPE_LABEL,
  VIEWS,
  type FeedFormat,
  type FeedQuery,
} from "../lib/feed-query.ts";

/** A filter is a word you press, not a box: pressed, it turns dark and gets an underline. */
function FilterChip({
  pressed,
  onToggle,
  children,
}: {
  pressed: boolean;
  onToggle: () => void;
  children: ReactNode;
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
        className={`absolute inset-x-1 bottom-2 h-0.5 rounded-pill bg-accent transition-[opacity,scale] duration-200 ease-out ${
          pressed ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"
        }`}
      />
    </button>
  );
}

/** Wrapped inside the phone's filter panel; one line each on wider screens. */
const rowClass =
  "flex flex-wrap gap-x-4 sm:max-lg:flex-nowrap sm:max-lg:overflow-x-auto sm:max-lg:[scrollbar-width:none]";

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
  // Phones keep the refinements behind one button, so cards start on the first screen.
  const [open, setOpen] = useState(false);
  const active =
    Number(query.topOnly) +
    Number(query.closingSoon) +
    Number(query.format !== null) +
    query.types.length;
  const viewIndex = VIEWS.findIndex((view) => view.value === query.view);
  const panel = open ? "" : "max-sm:hidden";
  return (
    <div className="flex flex-col">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between lg:gap-6">
        <div className="flex items-center justify-between gap-2">
          {/* The four views, one of them in front. The thumb slides under the pressed one. */}
          <div
            role="group"
            aria-label="Show"
            className="relative flex rounded-pill bg-fg/6 p-1 max-sm:flex-1 sm:grid sm:shrink-0 sm:grid-cols-4"
          >
            <span
              aria-hidden="true"
              className="absolute inset-y-1 left-1 max-sm:hidden w-[calc((100%-0.5rem)/4)] rounded-pill bg-surface shadow-control ring-1 ring-fg/8 transition-transform duration-250 ease-out"
              style={{ transform: `translateX(${String(viewIndex * 100)}%)` }}
            />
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
                  className={`relative min-h-11 whitespace-nowrap rounded-pill px-1.5 font-semibold transition-colors duration-150 ease-out max-sm:flex-auto max-[23.5rem]:px-1 max-[23.5rem]:text-sm sm:min-h-10 sm:min-w-26 sm:px-4 ${
                    current
                      ? "text-fg max-sm:bg-surface max-sm:shadow-control"
                      : "text-dim hover:text-fg"
                  }`}
                >
                  {view.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            aria-expanded={open}
            aria-label={active > 0 ? `Filters (${String(active)})` : "Filters"}
            onClick={() => {
              setOpen((value) => !value);
            }}
            className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-pill px-3 max-[23.5rem]:px-1.5 font-semibold transition-colors duration-150 sm:hidden ${open || active > 0 ? "bg-ink text-paper" : "text-fg-soft"}`}
          >
            <FilterIcon />
            {active > 0 && <span className="tabular-nums">{active}</span>}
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
