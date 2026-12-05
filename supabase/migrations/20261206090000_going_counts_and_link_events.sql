-- M4: per-user links for add-by-link, and Who's Going counts on feed cards.

-- Events a user added by link are theirs alone: a pasted page never lands in anyone else's
-- lineup, scoring or Who's Going. A second user pasting the same URL gets their own row (cache
-- hit). An event the scout also finds is promoted to origin 'scout' and becomes global.
create table public.user_links (
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id bigint not null references public.events (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

alter table public.user_links enable row level security;

-- Read own rows; writes are service role only (add-by-link runs server-side).
create policy "user_links: read own" on public.user_links
  for select to authenticated using ((select auth.uid()) = user_id);
grant select on public.user_links to authenticated;

-- Whether the signed-in user may see a ready event: scouted, or a link they added.
-- security definer so the events policy can read user_links without recursion concerns.
create function public.can_see_event(p_event_id bigint, p_origin text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_origin = 'scout' or exists (
    select 1 from public.user_links l
    where l.event_id = p_event_id and l.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.can_see_event(bigint, text) from public, anon;
grant execute on function public.can_see_event(bigint, text) to authenticated;

drop policy "events: read ready" on public.events;
create policy "events: read ready" on public.events
  for select to authenticated using (status = 'ready' and public.can_see_event(id, origin));

-- "N going" per event: opted-in goers only, matching event_goers (a goer with Who's Going off is
-- neither listed nor counted). Ready events the caller can see only.
create function public.event_going_counts(p_event_ids bigint[])
returns table (event_id bigint, going integer)
language sql
stable
security definer
set search_path = ''
as $$
  select s.event_id, count(*)::integer
  from public.user_event_status s
  join public.profiles p on p.id = s.user_id
  join public.events e on e.id = s.event_id
  where s.event_id = any (p_event_ids) and s.status = 'going' and p.show_going
    and e.status = 'ready' and public.can_see_event(e.id, e.origin)
  group by s.event_id;
$$;

revoke execute on function public.event_going_counts(bigint[]) from public, anon;
grant execute on function public.event_going_counts(bigint[]) to authenticated;

-- Goers of ready events the caller can see only.
create or replace function public.event_goers(p_event_id bigint)
returns table (display_name text, social_url text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.display_name, p.social_url
  from public.user_event_status s
  join public.profiles p on p.id = s.user_id
  join public.events e on e.id = s.event_id
  where s.event_id = p_event_id and s.status = 'going' and p.show_going
    and e.status = 'ready' and public.can_see_event(e.id, e.origin)
  order by s.updated_at;
$$;
