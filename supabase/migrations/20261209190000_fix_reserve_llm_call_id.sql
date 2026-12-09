-- Fix: the function's OUT column "id" made `returning id` ambiguous ("column reference "id" is
-- ambiguous"), so every reservation failed and paid LLM calls (scoring, add-by-link, source checks)
-- errored in production. Same signature, so the grants from 20261209130000 still apply.

create or replace function public.reserve_llm_call(
  p_run_id bigint,
  p_user_id uuid,
  p_purpose text,
  p_url text,
  p_model text,
  p_cost_usd numeric,
  p_at timestamptz,
  p_daily_since timestamptz,
  p_daily_limit integer,
  p_interactive_only boolean,
  p_month_since timestamptz,
  p_month_budget numeric
)
returns table (id bigint, blocked text)
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_count integer;
  v_spent numeric;
  v_id bigint;
begin
  -- Paid calls are infrequent; one short global critical section is simpler than separate
  -- user/month locks that could deadlock in different acquisition orders.
  perform pg_advisory_xact_lock(hashtext('llm-call-reservation'));

  if p_month_since is not null and p_month_budget is not null then
    select public.llm_spend_since(p_month_since) into v_spent;
    if v_spent + p_cost_usd > p_month_budget then
      return query select null::bigint, 'budget'::text;
      return;
    end if;
  end if;

  if p_daily_since is not null and p_daily_limit is not null then
    select count(*) into v_count
    from public.llm_calls
    where user_id = p_user_id
      and purpose = p_purpose
      and at >= p_daily_since
      and (not p_interactive_only or run_id is null);
    if v_count >= p_daily_limit then
      return query select null::bigint, 'daily_cap'::text;
      return;
    end if;
  end if;

  insert into public.llm_calls as c (
    run_id, user_id, purpose, url, model, outcome, input_tokens, output_tokens, cost_usd, at
  )
  values (
    p_run_id, p_user_id, p_purpose, p_url, p_model, 'reserved', 0, 0, p_cost_usd, p_at
  )
  returning c.id into v_id;

  return query select v_id, null::text;
end;
$$;
