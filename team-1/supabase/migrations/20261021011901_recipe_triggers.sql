-- Record why each recipe batch was generated, so the recipes function can tell automatic
-- batches (a new day with new food about to expire) from deliberate "new ideas" refreshes,
-- which are capped per household per day.
alter table public.recipe_cache
  add column trigger text not null default 'auto' check (trigger in ('auto', 'refresh')),
  add column day date not null default (now() at time zone 'utc')::date,
  add column urgent_ids text[] not null default '{}';

create index recipe_cache_household_day_idx on public.recipe_cache (household_id, day, trigger);
