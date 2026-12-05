-- p_error is null on success: give it a default so generated types mark it optional.
drop function public.record_source_run(text, text, timestamptz);

create function public.record_source_run(p_name text, p_now timestamptz, p_error text default null)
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

revoke execute on function public.record_source_run(text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.record_source_run(text, timestamptz, text) to service_role;
