-- Distributed paid-provider limits. Contains counters only, never receipt text or images.
create schema if not exists receipt_review_private;
revoke all on schema receipt_review_private from public, anon, authenticated;
grant usage on schema receipt_review_private to service_role;

create table receipt_review_private.quota (
  principal text primary key,
  window_started timestamptz not null,
  last_request timestamptz not null,
  request_count integer not null check (request_count >= 0)
);
alter table receipt_review_private.quota enable row level security;
revoke all on receipt_review_private.quota from public, anon, authenticated;
grant select, insert, update, delete on receipt_review_private.quota to service_role;

-- Invoker, service-only RPC. Uses a global row lock to serialize admissions across isolates.
create or replace function public.reserve_receipt_review(caller_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  now_at timestamptz := clock_timestamp();
  global_quota receipt_review_private.quota%rowtype;
  user_quota receipt_review_private.quota%rowtype;
  user_key text := 'user:' || caller_id::text;
begin
  if caller_id is null then return false; end if;
  insert into receipt_review_private.quota values ('global', now_at, '-infinity', 0)
    on conflict do nothing;
  select * into global_quota from receipt_review_private.quota where principal = 'global' for update;
  if global_quota.window_started <= now_at - interval '1 hour' then
    global_quota.window_started := now_at;
    global_quota.request_count := 0;
  end if;
  if global_quota.request_count >= 200 or global_quota.last_request > now_at - interval '1 second' then return false; end if;
  insert into receipt_review_private.quota values (user_key, now_at, '-infinity', 0)
    on conflict do nothing;
  select * into user_quota from receipt_review_private.quota where principal = user_key for update;
  if user_quota.window_started <= now_at - interval '1 hour' then
    user_quota.window_started := now_at;
    user_quota.request_count := 0;
  end if;
  if user_quota.request_count >= 20 then return false; end if;
  update receipt_review_private.quota set window_started = global_quota.window_started,
    last_request = now_at, request_count = global_quota.request_count + 1 where principal = 'global';
  update receipt_review_private.quota set window_started = user_quota.window_started,
    last_request = now_at, request_count = user_quota.request_count + 1 where principal = user_key;
  delete from receipt_review_private.quota where principal <> 'global' and last_request < now_at - interval '1 day';
  return true;
end;
$$;
revoke all on function public.reserve_receipt_review(uuid) from public, anon, authenticated;
grant execute on function public.reserve_receipt_review(uuid) to service_role;
