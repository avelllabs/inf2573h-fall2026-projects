-- AI recipe suggestions (Gemini), cached per household so repeat opens of the Recipes tab
-- don't spend the free daily quota. Only the recipes edge function (service_role) touches it.
create table public.recipe_cache (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  key text not null,
  recipes jsonb not null,
  created_at timestamptz not null default now()
);

create index recipe_cache_household_created_idx on public.recipe_cache (household_id, created_at desc);

alter table public.recipe_cache enable row level security;
