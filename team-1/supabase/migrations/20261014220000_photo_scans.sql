-- One row per grocery-photo scan sent to Gemini, used to cap scans per person per day.
-- The photo itself is never stored. Only the haul edge function (service_role) touches it.
create table public.photo_scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  items_found integer not null default 0,
  created_at timestamptz not null default now()
);

create index photo_scans_user_created_idx on public.photo_scans (user_id, created_at desc);

alter table public.photo_scans enable row level security;
