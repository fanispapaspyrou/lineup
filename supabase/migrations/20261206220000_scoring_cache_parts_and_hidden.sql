-- Scoring cache per profile hash, 5-part sub-scores, and permanent removal ('hidden') from Dismissed.

alter table public.user_event_scores
  add column parts jsonb check (parts is null or jsonb_typeof(parts) = 'object');

alter table public.user_event_scores
  drop constraint user_event_scores_pkey,
  add primary key (user_id, event_id, profile_hash);

create index user_event_scores_user_hash_idx
  on public.user_event_scores (user_id, profile_hash);

-- Keep at most p_keep most recently scored profile hashes per user so the cache stays bounded.
create or replace function public.prune_user_scores(p_user_id uuid, p_keep integer default 3)
returns void
language sql
volatile
set search_path = public
as $$
  delete from public.user_event_scores
  where user_id = p_user_id
    and profile_hash not in (
      select profile_hash
      from public.user_event_scores
      where user_id = p_user_id
      group by profile_hash
      order by max(scored_at) desc, profile_hash desc
      limit greatest(p_keep, 1)
    );
$$;

revoke all on function public.prune_user_scores(uuid, integer) from public, anon, authenticated;
grant execute on function public.prune_user_scores(uuid, integer) to service_role;

-- Allow 'hidden' so users can permanently remove dismissed events from the Dismissed tab.
alter table public.user_event_status
  drop constraint user_event_status_status_check,
  add constraint user_event_status_status_check
    check (status in ('saved', 'going', 'dismissed', 'hidden'));
