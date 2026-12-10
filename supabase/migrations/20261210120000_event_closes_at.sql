-- When an undated event closes: set from page dates whose year the page never shows (they can't be
-- displayed, but they say when the event is over). The scout closes ready events past it. Pipeline
-- only: not granted to users.
alter table public.events
  add column closes_at timestamptz;

create index events_ready_closes_at_idx on public.events (closes_at)
  where status = 'ready' and closes_at is not null;
