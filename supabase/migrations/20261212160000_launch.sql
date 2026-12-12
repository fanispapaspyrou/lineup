-- Availability changes independently of page extraction and of the user's saved plans.
alter table public.events add column registration text
  check (registration in ('open', 'waitlist', 'sold-out', 'cancelled'));
grant select (registration) on public.events to authenticated;

create function public.refresh_registrations(p_updates jsonb)
returns void language sql set search_path = '' as $$
  update public.events e
  set registration = case when u.registration = 'confirmed' then null else u.registration end
  from jsonb_to_recordset(p_updates) as u(source text, "sourceId" text, "canonicalUrl" text, registration text)
  where e.origin = 'scout'
    and ((e.source = u.source and e.source_id = u."sourceId")
         or (e.source = 'link' and e.canonical_url = u."canonicalUrl"))
    and e.status in ('ready','pending_extraction')
    and (u.registration <> 'confirmed' or e.registration = 'cancelled')
    and e.registration is distinct from u.registration;
$$;
revoke all on function public.refresh_registrations(jsonb) from public, anon, authenticated;
grant execute on function public.refresh_registrations(jsonb) to service_role;

-- First card view per account and public event. No browsing history or URL payloads.
create table public.recommendation_views (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id bigint not null references public.events(id) on delete cascade,
  seen_at timestamptz not null default now(),
  opened boolean not null default false,
  primary key(user_id,event_id)
);
alter table public.recommendation_views enable row level security;
revoke all on public.recommendation_views from public, anon, authenticated;
grant select on public.recommendation_views to service_role;
create index recommendation_views_seen on public.recommendation_views (seen_at);

create function public.record_recommendations(p_seen bigint[], p_opened bigint[])
returns void language sql security definer set search_path = '' as $$
  insert into public.recommendation_views (user_id,event_id,opened)
  select auth.uid(), e.id, e.id = any(coalesce(p_opened,'{}'))
  from public.events e
  where e.id = any(p_seen || p_opened) and e.origin = 'scout' and e.status = 'ready'
    and cardinality(p_seen || p_opened) <= 100
    and exists (select 1 from public.user_event_scores s where s.user_id = auth.uid()
                and s.event_id = e.id and s.model = 'haiku')
  order by e.id
  on conflict (user_id,event_id) do update set opened = true
    where excluded.opened and not recommendation_views.opened;
$$;
revoke all on function public.record_recommendations(bigint[],bigint[]) from public, anon;
grant execute on function public.record_recommendations(bigint[],bigint[]) to authenticated;

create function public.recommendation_stats(p_since timestamptz)
returns table (seen bigint, opened bigint, saved bigint, going bigint)
language sql stable set search_path = '' as $$
  select count(*), count(*) filter (where v.opened),
    count(*) filter (where s.status='saved'), count(*) filter (where s.status='going')
  from public.recommendation_views v
  left join public.user_event_status s using (user_id,event_id)
  where v.seen_at >= p_since;
$$;
revoke all on function public.recommendation_stats(timestamptz) from public, anon, authenticated;
grant execute on function public.recommendation_stats(timestamptz) to service_role;
