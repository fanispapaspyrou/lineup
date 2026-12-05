import type { ReactNode } from "react";
import { FILTER_TYPES, FORMATS, TYPE_LABEL, VIEWS, type FeedQuery } from "../lib/feed-query.ts";

function FilterChip({
  pressed,
  onToggle,
  children,
  hot = false,
}: {
  pressed: boolean;
  onToggle: () => void;
  children: ReactNode;
  hot?: boolean;
}) {
  const on = hot ? "border-accent bg-accent text-card" : "border-ink bg-ink text-paper";
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onToggle}
      className={`min-h-10 shrink-0 whitespace-nowrap rounded-pill border px-4 transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] ${
        pressed ? on : "border-line bg-card text-ink hover:border-ink/40"
      }`}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 self-center bg-line" />;
}

export function FeedFilters({
  query,
  onChange,
}: {
  query: FeedQuery;
  onChange: (next: FeedQuery) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div
        role="group"
        aria-label="Show"
        className="grid grid-cols-4 rounded-pill border border-line bg-card p-1"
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
              className={`min-h-10 rounded-pill px-2 transition-[background-color,color,transform] duration-150 active:scale-[0.97] ${
                active ? "bg-ink font-medium text-paper" : "text-muted hover:text-ink"
              }`}
            >
              {view.label}
            </button>
          );
        })}
      </div>

      {/* One scrollable row on phones, wrapping on wider screens. */}
      <div
        role="group"
        aria-label="Filters"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [mask-image:linear-gradient(to_right,black_88%,transparent)] [scrollbar-width:none] sm:mx-0 sm:[mask-image:none] sm:flex-wrap sm:overflow-visible sm:px-0"
      >
        <FilterChip
          hot
          pressed={query.topOnly}
          onToggle={() => {
            onChange({ ...query, topOnly: !query.topOnly });
          }}
        >
          8+ only
        </FilterChip>
        <Divider />
        {FORMATS.map((format) => (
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
        <Divider />
        {FILTER_TYPES.map((type) => (
          <FilterChip
            key={type}
            pressed={query.type === type}
            onToggle={() => {
              onChange({ ...query, type: query.type === type ? null : type });
            }}
          >
            {TYPE_LABEL[type] ?? type}
          </FilterChip>
        ))}
      </div>
    </div>
  );
}
