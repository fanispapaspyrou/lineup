-- Personal watched sources ("Add a source" on /sources):
-- Globally deduplicated in custom_sources so 20 users watching the same university announcements
-- page trigger only one fetch and diff; user_sources tracks who is watching which source under RLS.

alter table public.llm_calls
  drop constraint llm_calls_purpose_check,
  add constraint llm_calls_purpose_check
    check (purpose in ('extract', 'escalate', 'score', 'source_check'));

create table public.custom_sources (
  id bigint generated always as identity primary key,
  canonical_url text not null unique,
  fetch_url text not null,
  kind text not null check (kind in ('rss', 'ics', 'luma', 'page')),
  title text not null check (char_length(title) between 1 and 200),
  content_hash text,
  seen_urls text[] not null default '{}',
  last_checked_at timestamptz,
  consecutive_failures integer not null default 0,
  paused_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Distinguish explicitly pasted links (via_source = false) from events discovered via watched sources
-- (via_source = true): both get private RLS visibility, but only pasted links bypass feed filters
-- and show "Added by you".
alter table public.user_links
  add column via_source boolean not null default false;

create table public.user_sources (
  user_id uuid not null references auth.users (id) on delete cascade,
  source_id bigint not null references public.custom_sources (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (user_id, source_id)
);

create index user_sources_source_idx on public.user_sources (source_id);

-- Enforce the 3-watched-sources-per-user cap atomically at the DB level across concurrent requests.
create or replace function public.enforce_max_user_sources()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  other_count integer;
begin
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));
  select count(*) into other_count
  from public.user_sources
  where user_id = new.user_id
    and source_id <> new.source_id;
  if other_count >= 3 then
    raise exception 'max_user_sources_reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger user_sources_max_limit
  before insert on public.user_sources
  for each row execute function public.enforce_max_user_sources();

alter table public.custom_sources enable row level security;
alter table public.user_sources enable row level security;

create policy "user_sources: read own" on public.user_sources
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "user_sources: delete own" on public.user_sources
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "custom_sources: read watched" on public.custom_sources
  for select to authenticated
  using (
    exists (
      select 1 from public.user_sources us
      where us.source_id = custom_sources.id and us.user_id = (select auth.uid())
    )
  );
