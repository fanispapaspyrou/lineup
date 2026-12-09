-- scored_at moves on every re-score (the upsert overwrites it); first_scored_at copies scored_at
-- when the row is created and is never written by the app, so "first high score" stays put.
alter table public.user_event_scores add column first_scored_at timestamptz;
update public.user_event_scores set first_scored_at = scored_at;

create or replace function public.set_first_scored_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.first_scored_at := coalesce(new.first_scored_at, new.scored_at);
  return new;
end;
$$;

create trigger user_event_scores_first_scored_at
  before insert on public.user_event_scores
  for each row execute function public.set_first_scored_at();

alter table public.user_event_scores alter column first_scored_at set not null;

-- Stats-only rollup for npm run stats: the first high haiku score per user/event (first ever among
-- the kept rows, then filtered to the window, so a later re-score never counts as new), with the
-- user's current reaction. "Scored", not "seen": cron scores for users who never opened the app
-- count too. service_role only; scores and statuses stay private to their owners in the API.
create or replace function public.score_quality_since(p_since timestamptz)
returns table (
  user_id uuid,
  event_id bigint,
  score smallint,
  scored_at timestamptz,
  status text
)
language sql
stable
security definer
set search_path = public
as $$
  with first_scores as (
    select distinct on (s.user_id, s.event_id)
      s.user_id, s.event_id, s.score, s.first_scored_at as scored_at
    from public.user_event_scores s
    where s.model = 'haiku'
      and s.score >= 8
    order by s.user_id, s.event_id, s.first_scored_at asc
  )
  select l.user_id, l.event_id, l.score, l.scored_at, st.status
  from first_scores l
  left join public.user_event_status st
    on st.user_id = l.user_id and st.event_id = l.event_id
  where l.scored_at >= p_since;
$$;

revoke all on function public.score_quality_since(timestamptz) from public, anon, authenticated;
grant execute on function public.score_quality_since(timestamptz) to service_role;
