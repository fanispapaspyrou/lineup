-- Opportunities expansion (scholarships, summer schools, internships, fellowships, Erasmus+)
-- plus structured age/stage pre-filtering before paid LLM scoring.

alter table public.profiles
  add column stage text
    check (stage is null or stage in ('high_school', 'undergrad', 'grad', 'early_career')),
  add column opportunity_types text[] not null default array[
    'hackathon',
    'conference',
    'competition',
    'meetup',
    'workshop',
    'fellowship',
    'summer_school',
    'scholarship',
    'internship',
    'erasmus'
  ]::text[]
    check (
      cardinality(opportunity_types) >= 1
      and opportunity_types <@ array[
        'hackathon',
        'conference',
        'competition',
        'meetup',
        'workshop',
        'fellowship',
        'summer_school',
        'scholarship',
        'internship',
        'erasmus'
      ]::text[]
    );

alter table public.events
  add column min_age smallint check (min_age is null or min_age between 10 and 100),
  add column max_age smallint check (max_age is null or max_age between 10 and 100),
  add column audience text[] not null default '{}'
    check (audience <@ array['high_school', 'undergrad', 'grad', 'early_career']::text[]),
  add constraint events_age_range_check check (min_age is null or max_age is null or min_age <= max_age);

-- Curated cities are currently focused on Athens: move any non-Athens profiles to NULL ("Other / anywhere").
update public.profiles
set city_id = null
where city_id is not null and city_id <> 'athens';

-- Signed-in users read events column by column (20261205150000): grant the new ones too.
grant select (min_age, max_age, audience)
  on public.events to authenticated;
