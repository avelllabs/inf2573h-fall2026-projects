-- Per-user daily scan counter for the `scan` edge function's rate limit.
-- Only the service role touches it: RLS is on and there are no policies.
create table public.scan_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  scanned_on date not null default current_date,
  count integer not null default 0,
  primary key (user_id, scanned_on)
);

alter table public.scan_usage enable row level security;

-- Atomically bumps today's count and returns the new value. Lives in public so
-- the edge function can call it over PostgREST, but only service_role may run it.
create or replace function public.bump_scan_usage(uid uuid)
returns integer
language sql
security definer
set search_path = ''
as $$
  insert into public.scan_usage (user_id, scanned_on, count)
  values (uid, current_date, 1)
  on conflict (user_id, scanned_on) do update set count = public.scan_usage.count + 1
  returning count;
$$;

revoke all on function public.bump_scan_usage(uuid) from public, anon, authenticated;
grant execute on function public.bump_scan_usage(uuid) to service_role;
