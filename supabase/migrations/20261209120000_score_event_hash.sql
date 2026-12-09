-- A score is fresh only for the event facts it was made from: the hash of the event's card.
-- Nullable, so rows scored before this column count as stale and get re-scored once.
alter table public.user_event_scores add column event_hash text;
