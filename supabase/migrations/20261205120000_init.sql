-- Lineup schema (docs/SPEC.md "Data model"). Times are timestamptz (UTC); events carry their IANA zone.

-- ---------------------------------------------------------------------------------------------
-- Profiles (one per auth user)

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  -- Curated city id (src/shared/cities.ts); null = anywhere.
  city_id text,
  formats text[] not null default '{}'
    check (formats <@ array['local', 'online', 'travel']::text[]),
  interests text[] not null default '{}',
  goals text check (char_length(goals) <= 280),
  social_url text,
  show_going boolean not null default false,
  digest_frequency text not null default 'weekly'
    check (digest_frequency in ('off', 'daily', 'weekly')),
  profile_hash text,
  onboarded_at timestamptz,
  last_digest_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------
-- Events (global: extracted once for everyone)

create table public.events (
  id bigint generated always as identity primary key,
  source text not null,
  source_id text not null,
  canonical_url text not null unique,
  dedupe_hash text unique,
  title text not null,
  organiser text,
  type text not null,
  starts_at timestamptz,
  ends_at timestamptz,
  timezone text not null,
  location_text text not null default '',
  city text,
  country text,
  is_online boolean not null default false,
  scouted_city_id text,
  access_type text check (access_type in ('open', 'application', 'invite')),
  register_url text,
  register_steps text,
  apply_deadline timestamptz,
  results_date timestamptz,
  cost text,
  travel_support text,
  prizes text,
  eligibility text,
  summary text,
  tags text[] not null default '{}',
  unverified_fields text[] not null default '{}',
  listing_text text,
  status text not null default 'pending_extraction'
    check (status in ('pending_extraction', 'ready', 'closed', 'rejected', 'extraction_failed')),
  extract_attempts integer not null default 0,
  origin text not null default 'scout' check (origin in ('scout', 'link')),
  added_by uuid references auth.users (id) on delete set null,
  first_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, source_id)
);

create index events_status_starts_idx on public.events (status, starts_at);
create index events_pending_idx on public.events (updated_at, id) where status = 'pending_extraction';

create table public.extractions (
  url text primary key,
  content_hash text not null,
  model text not null,
  raw_json text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------
-- Per-user state

create table public.user_event_scores (
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id bigint not null references public.events (id) on delete cascade,
  score smallint not null check (score between 0 and 10),
  reason text,
  model text not null check (model in ('haiku', 'heuristic')),
  profile_hash text not null,
  scored_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

create table public.user_event_status (
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id bigint not null references public.events (id) on delete cascade,
  status text not null check (status in ('saved', 'going', 'dismissed')),
  updated_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

create index user_event_status_going_idx on public.user_event_status (event_id) where status = 'going';

create table public.digests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('scheduled', 'manual')),
  event_ids bigint[] not null default '{}',
  resend_id text,
  status text not null check (status in ('sent', 'logged', 'failed')),
  sent_at timestamptz not null default now()
);

create index digests_user_idx on public.digests (user_id, sent_at desc);

-- ---------------------------------------------------------------------------------------------
-- Operations (service role only)

create table public.runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null,
  finished_at timestamptz,
  items_fetched integer,
  items_new integer,
  items_llm integer,
  cost_usd numeric(12, 6),
  errors jsonb not null default '[]'
);

create table public.llm_calls (
  id bigint generated always as identity primary key,
  run_id bigint references public.runs (id) on delete set null,
  user_id uuid references auth.users (id) on delete set null,
  purpose text not null check (purpose in ('extract', 'escalate', 'score')),
  url text not null,
  model text not null,
  outcome text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  at timestamptz not null default now()
);

create index llm_calls_at_idx on public.llm_calls (at);
create index llm_calls_user_at_idx on public.llm_calls (user_id, at) where user_id is not null;

create table public.source_health (
  name text primary key,
  consecutive_failures integer not null default 0,
  failing_since timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);

create table public.settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------
-- Row-level security (SPEC "RLS"). Tables without policies are service-role only.

alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.extractions enable row level security;
alter table public.user_event_scores enable row level security;
alter table public.user_event_status enable row level security;
alter table public.digests enable row level security;
alter table public.runs enable row level security;
alter table public.llm_calls enable row level security;
alter table public.source_health enable row level security;
alter table public.settings enable row level security;

create policy "profiles: read own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "profiles: insert own" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);
create policy "profiles: update own" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "events: read ready" on public.events
  for select to authenticated using (status = 'ready');

create policy "scores: read own" on public.user_event_scores
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "status: read own" on public.user_event_status
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "status: insert own" on public.user_event_status
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "status: update own" on public.user_event_status
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "status: delete own" on public.user_event_status
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "digests: read own" on public.digests
  for select to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------------------------
-- Who's Going: opted-in goers only (display name + social link), signed-in users only.

create function public.event_goers(p_event_id bigint)
returns table (display_name text, social_url text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.display_name, p.social_url
  from public.user_event_status s
  join public.profiles p on p.id = s.user_id
  where s.event_id = p_event_id and s.status = 'going' and p.show_going
  order by s.updated_at;
$$;

revoke execute on function public.event_goers(bigint) from public, anon;
grant execute on function public.event_goers(bigint) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Pipeline helpers (service role only): atomic writes supabase-js can't express.

-- Inserts unless the URL, dedupe hash or (source, source_id) is known; returns the new id or null.
create function public.insert_event_if_new(p_event jsonb)
returns bigint
language sql
volatile
set search_path = ''
as $$
  insert into public.events (
    source, source_id, canonical_url, dedupe_hash, title, organiser, type, starts_at, ends_at,
    timezone, location_text, is_online, scouted_city_id, access_type, register_url, prizes, tags,
    unverified_fields, listing_text, status, origin, added_by, first_seen_at, updated_at
  )
  select
    p_event ->> 'source', p_event ->> 'source_id', p_event ->> 'canonical_url',
    p_event ->> 'dedupe_hash', p_event ->> 'title', p_event ->> 'organiser', p_event ->> 'type',
    (p_event ->> 'starts_at')::timestamptz, (p_event ->> 'ends_at')::timestamptz,
    p_event ->> 'timezone', coalesce(p_event ->> 'location_text', ''),
    coalesce((p_event ->> 'is_online')::boolean, false), p_event ->> 'scouted_city_id',
    p_event ->> 'access_type', p_event ->> 'register_url', p_event ->> 'prizes',
    coalesce(array(select jsonb_array_elements_text(p_event -> 'tags')), '{}'),
    coalesce(array(select jsonb_array_elements_text(p_event -> 'unverified_fields')), '{}'),
    p_event ->> 'listing_text', 'pending_extraction', coalesce(p_event ->> 'origin', 'scout'),
    (p_event ->> 'added_by')::uuid, (p_event ->> 'now')::timestamptz, (p_event ->> 'now')::timestamptz
  on conflict do nothing
  returning id;
$$;

-- Counts an unusable answer; after p_max_attempts the event becomes extraction_failed.
create function public.fail_extraction(p_event_id bigint, p_max_attempts integer, p_now timestamptz)
returns void
language sql
volatile
set search_path = ''
as $$
  update public.events
  set extract_attempts = extract_attempts + 1,
      status = case when extract_attempts + 1 >= p_max_attempts then 'extraction_failed' else status end,
      updated_at = p_now
  where id = p_event_id and status = 'pending_extraction';
$$;

-- Records one fetch of a source and returns its failure streak.
create function public.record_source_run(p_name text, p_error text, p_now timestamptz)
returns table (consecutive_failures integer, failing_since timestamptz)
language sql
volatile
set search_path = ''
as $$
  insert into public.source_health as h (name, consecutive_failures, failing_since, last_error, updated_at)
  values (
    p_name,
    case when p_error is null then 0 else 1 end,
    case when p_error is null then null else p_now end,
    p_error,
    p_now
  )
  on conflict (name) do update set
    consecutive_failures = case when p_error is null then 0 else h.consecutive_failures + 1 end,
    failing_since = case when p_error is null then null else coalesce(h.failing_since, p_now) end,
    last_error = p_error,
    updated_at = p_now
  returning h.consecutive_failures, h.failing_since;
$$;

-- LLM spend since a moment: the larger of the per-call log and the per-run totals.
create function public.llm_spend_since(p_since timestamptz)
returns numeric
language sql
stable
set search_path = ''
as $$
  select greatest(
    (select coalesce(sum(cost_usd), 0) from public.llm_calls where at >= p_since),
    (select coalesce(sum(cost_usd), 0) from public.runs where started_at >= p_since)
  );
$$;

-- Curated city ids with at least one onboarded user.
create function public.active_city_ids()
returns setof text
language sql
stable
set search_path = ''
as $$
  select distinct city_id from public.profiles where city_id is not null and onboarded_at is not null;
$$;

revoke execute on function public.insert_event_if_new(jsonb) from public, anon, authenticated;
revoke execute on function public.fail_extraction(bigint, integer, timestamptz) from public, anon, authenticated;
revoke execute on function public.record_source_run(text, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.llm_spend_since(timestamptz) from public, anon, authenticated;
revoke execute on function public.active_city_ids() from public, anon, authenticated;
grant execute on function public.insert_event_if_new(jsonb) to service_role;
grant execute on function public.fail_extraction(bigint, integer, timestamptz) to service_role;
grant execute on function public.record_source_run(text, text, timestamptz) to service_role;
grant execute on function public.llm_spend_since(timestamptz) to service_role;
grant execute on function public.active_city_ids() to service_role;
