-- 1. Tighten user_event_status RLS so authenticated users calling PostgREST directly
--    cannot attach statuses (e.g. 'going') to another user's private link events or non-ready events,
--    and cannot reparent an existing row to a different event_id/user_id on UPDATE,
--    while keeping bulk clearDismissed() working even if a dismissed event later changed status.

drop policy "status: insert own" on public.user_event_status;
create policy "status: insert own" on public.user_event_status
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.events e
      where e.id = event_id
        and e.status = 'ready'
        and public.can_see_event(e.id, e.origin)
    )
  );

create function public.prevent_user_event_status_reparent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id <> old.user_id or new.event_id <> old.event_id then
    raise exception 'cannot change user_id or event_id on user_event_status' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger user_event_status_no_reparent
  before update on public.user_event_status
  for each row execute function public.prevent_user_event_status_reparent();

-- 2. Atomic Firecrawl quota reservation across concurrent serverless instances (service_role only).
create function public.take_firecrawl_quota(
  p_month_key text,
  p_month_limit integer,
  p_now timestamptz,
  p_user_key text default null,
  p_user_limit integer default null
)
returns table (allowed boolean, cap text, month_count integer)
language plpgsql
set search_path = ''
as $$
declare
  v_month integer;
  v_user integer;
begin
  perform pg_advisory_xact_lock(hashtext('firecrawl:' || p_month_key));

  select case when value ~ '^\d+$' then value::integer else 0 end
    into v_month
    from public.settings
    where key = p_month_key;
  v_month := coalesce(v_month, 0);

  if p_user_key is not null and p_user_limit is not null then
    select case when value ~ '^\d+$' then value::integer else 0 end
      into v_user
      from public.settings
      where key = p_user_key;
    v_user := coalesce(v_user, 0);
    if v_user >= p_user_limit then
      return query select false, 'user'::text, v_month;
      return;
    end if;
  end if;

  if v_month >= p_month_limit then
    return query select false, 'month'::text, v_month;
    return;
  end if;

  if p_user_key is not null and p_user_limit is not null then
    insert into public.settings (key, value, updated_at)
    values (p_user_key, (v_user + 1)::text, p_now)
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  end if;

  insert into public.settings (key, value, updated_at)
  values (p_month_key, (v_month + 1)::text, p_now)
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;

  return query select true, null::text, v_month + 1;
end;
$$;

revoke execute on function public.take_firecrawl_quota(text, integer, timestamptz, text, integer) from public, anon, authenticated;
grant execute on function public.take_firecrawl_quota(text, integer, timestamptz, text, integer) to service_role;
