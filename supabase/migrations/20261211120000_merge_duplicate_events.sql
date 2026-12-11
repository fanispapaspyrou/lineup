-- The same event listed twice (MLH and Devpost, or one source under two titles): the scout keeps
-- the copy with more details and marks the other `duplicate` of it. The duplicate stays as a
-- tombstone, so its URL and source id are never inserted again. Pipeline only: duplicate_of is not
-- granted to users, and users only ever read ready events.
alter table public.events
  drop constraint events_status_check,
  add constraint events_status_check
    check (status in ('pending_extraction', 'ready', 'closed', 'rejected', 'extraction_failed', 'duplicate')),
  add column duplicate_of bigint references public.events (id) on delete set null;

-- Merges a ready scout event into the kept copy: users' Save / Going / Dismiss / Hide move to the
-- kept copy (keeping when they were set, so "going" order holds) unless the user already has a
-- status there, and so do their links and digest history; then the event becomes a duplicate.
-- True when merged; false (nothing changed) when either event is not a ready scout event.
-- Statuses are re-inserted, never updated: their event_id can't change
-- (user_event_status_no_reparent).
create function public.merge_duplicate_event(p_drop_id bigint, p_keep_id bigint, p_now timestamptz)
returns boolean
language plpgsql
volatile
set search_path = ''
as $$
begin
  if p_drop_id = p_keep_id then
    return false;
  end if;
  -- Lock both rows, in id order, so concurrent merges can't deadlock or race a status change.
  perform 1 from public.events
  where id in (p_drop_id, p_keep_id) and status = 'ready' and origin = 'scout'
  order by id
  for update;
  if (
    select count(*) from public.events
    where id in (p_drop_id, p_keep_id) and status = 'ready' and origin = 'scout'
  ) <> 2 then
    return false;
  end if;

  insert into public.user_event_status (user_id, event_id, status, updated_at)
  select s.user_id, p_keep_id, s.status, s.updated_at
  from public.user_event_status s
  where s.event_id = p_drop_id
  on conflict (user_id, event_id) do nothing;
  delete from public.user_event_status where event_id = p_drop_id;

  -- "Added by you" follows the event; a pasted link (via_source false) wins over a watched source.
  insert into public.user_links as l (user_id, event_id, added_at, via_source)
  select u.user_id, p_keep_id, u.added_at, u.via_source
  from public.user_links u
  where u.event_id = p_drop_id
  on conflict (user_id, event_id) do update set via_source = l.via_source and excluded.via_source;
  delete from public.user_links where event_id = p_drop_id;

  -- Already emailed under the dropped listing counts as emailed under the kept one.
  update public.digests
  set event_ids = event_ids || p_keep_id
  where p_drop_id = any (event_ids) and not (p_keep_id = any (event_ids));

  update public.events
  set status = 'duplicate', duplicate_of = p_keep_id, updated_at = p_now
  where id = p_drop_id;
  return true;
end;
$$;

revoke execute on function public.merge_duplicate_event(bigint, bigint, timestamptz) from public, anon, authenticated;
grant execute on function public.merge_duplicate_event(bigint, bigint, timestamptz) to service_role;

-- A status can only be set on a ready event. RLS checks this too, but before waiting on a merge
-- that holds the event's row: this re-checks under a share lock, so a Save racing a merge fails
-- instead of landing on the tombstone. Security definer: locking a row needs UPDATE on events.
create function public.user_event_status_ready_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.events where id = new.event_id and status = 'ready' for share;
  if not found then
    raise exception 'event % is not ready', new.event_id using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function public.user_event_status_ready_event() from public, anon, authenticated;

create trigger user_event_status_ready_event
  before insert on public.user_event_status
  for each row execute function public.user_event_status_ready_event();
