-- Stats-only rollup for npm run stats: first high haiku score per user/event, with the user's
-- current reaction. service_role only; scores and statuses stay private to their owners in the API.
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
      s.user_id, s.event_id, s.score, s.scored_at
    from public.user_event_scores s
    where s.model = 'haiku'
      and s.score >= 8
      and s.scored_at >= p_since
    order by s.user_id, s.event_id, s.scored_at asc
  )
  select l.user_id, l.event_id, l.score, l.scored_at, st.status
  from first_scores l
  left join public.user_event_status st
    on st.user_id = l.user_id and st.event_id = l.event_id;
$$;

revoke all on function public.score_quality_since(timestamptz) from public, anon, authenticated;
grant execute on function public.score_quality_since(timestamptz) to service_role;
