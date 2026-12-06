-- Sharper scoring: facts the scorer weighs, read from the event page and verified against it.
-- All nullable: null means the page didn't state it (or the statement couldn't be verified).
alter table public.events
  add column participation text
    check (participation in ('solo', 'team', 'either')),
  add column skill_level text
    check (skill_level in ('beginner', 'intermediate', 'advanced', 'all')),
  add column selectivity text check (char_length(selectivity) <= 300),
  add column expected_size integer check (expected_size > 0),
  add column perks text check (char_length(perks) <= 300);

-- Signed-in users read events column by column (20261205150000): grant the new ones too.
grant select (participation, skill_level, selectivity, expected_size, perks)
  on public.events to authenticated;
