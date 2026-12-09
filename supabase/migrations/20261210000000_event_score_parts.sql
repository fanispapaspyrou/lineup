-- Split scoring: payoff and hands-on are facts about the event, judged once at extraction.
-- Null means the page didn't support a rating (or the event predates this extraction schema).
alter table public.events
  add column payoff smallint check (payoff between 0 and 3),
  add column hands_on smallint check (hands_on between 0 and 2);

grant select (payoff, hands_on) on public.events to authenticated;
