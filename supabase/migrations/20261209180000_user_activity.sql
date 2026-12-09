-- Active users: one row per user per UTC day with at least one signed-in API request.
-- Service role only (the API records it, npm run stats reads it): RLS on, no policies.
create table public.user_activity (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);

create index user_activity_day_idx on public.user_activity (day);

alter table public.user_activity enable row level security;
