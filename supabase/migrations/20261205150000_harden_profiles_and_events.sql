-- Review hardening (M1).

-- Profiles are writable by their owner straight through PostgREST, so the database itself bounds
-- what Who's Going shows other users and what reaches paid scoring prompts.
alter table public.profiles
  add constraint profiles_display_name_len check (char_length(display_name) <= 80),
  add constraint profiles_social_url_https
    check (social_url ~ '^https://[^\s<>"'']+$' and char_length(social_url) <= 300),
  add constraint profiles_interests_bounds
    check (cardinality(interests) <= 20 and char_length(array_to_string(interests, ',')) <= 600),
  add constraint profiles_city_id_len check (char_length(city_id) <= 40);

-- Signed-in users see ready events, but not who added one, nor pipeline internals.
revoke select on public.events from anon, authenticated;
grant select (
  id, source, source_id, canonical_url, title, organiser, type, starts_at, ends_at, timezone,
  location_text, city, country, is_online, scouted_city_id, access_type, register_url,
  register_steps, apply_deadline, results_date, cost, travel_support, prizes, eligibility,
  summary, tags, unverified_fields, status, origin, first_seen_at, updated_at
) on public.events to authenticated;
