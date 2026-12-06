-- Optional user age (13-100) for eligibility filtering during scoring.
alter table public.profiles
  add column age smallint check (age is null or age between 13 and 100);
