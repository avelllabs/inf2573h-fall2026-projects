-- Comms system: one log for every lifecycle email, recap and server push, so channels can see each other
-- (push goes first, email waits; caps count across both), plus the opt-ins and answers the emails offer.

create table public.comms_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null check (channel in ('email', 'push')),
  moment text not null,
  key text not null,
  tier text check (tier in ('vip', 'engaged', 'less')),
  -- Holdout: planned for someone in the 10% control group and deliberately not sent.
  held boolean not null default false,
  sent_at timestamptz not null default now()
);
-- A message key is only ever sent once per person.
create unique index comms_log_once on public.comms_log (user_id, key);
create index comms_log_recent on public.comms_log (user_id, sent_at desc);
alter table public.comms_log enable row level security;
revoke all on public.comms_log from public, anon, authenticated;
grant all on public.comms_log to service_role;

-- Carry over lifecycle history so nothing already sent goes out again.
insert into public.comms_log (user_id, channel, moment, key, sent_at)
select user_id, 'email',
  case
    when key like 're%' then 'reactivation'
    when key = 'act_recipe' then 'recipe'
    when key like 'ms_%' then 'recap'
    else 'activation'
  end,
  key, sent_at
from public.lifecycle_emails
on conflict do nothing;

-- "Check in with me in January" (last re-activation email) and "Count me in" (Founding Fridges, VIP recap).
alter table public.profiles
  add column checkin_after date,
  add column founding_at timestamptz;

-- Anonymous answers to "Why did you leave?" in the deletion email. No user id: the account is already gone.
create table public.exit_feedback (
  nonce text primary key check (nonce ~ '^[0-9a-f]{32}$'),
  reason text not null check (reason in ('effort', 'dates', 'noise', 'value', 'other')),
  created_at timestamptz not null default now()
);
alter table public.exit_feedback enable row level security;
revoke all on public.exit_feedback from public, anon, authenticated;
grant all on public.exit_feedback to service_role;

-- The activation ladder, real accounts only (usability-test profiles are anonymous). One row: how many
-- people sit on each step, and how many of them the 10% holdout holds back. Service role only.
create view private.activation_ladder as
with u as (
  select
    p.id,
    p.onboarded_at,
    p.last_active_at,
    (select min(i.created_at) from public.items i join public.household_members m on m.household_id = i.household_id where m.user_id = p.id) as first_item_at,
    (select count(*) from public.item_events e where e.user_id = p.id and e.kind = 'used') as rescues,
    (select count(distinct date_trunc('week', e.created_at)) from public.item_events e where e.user_id = p.id and e.kind = 'used') as rescue_weeks,
    (('x' || right(replace(p.id::text, '-', ''), 2))::bit(8)::int % 10 = 0) as holdout
  from public.profiles p
  join auth.users au on au.id = p.id
  where not coalesce(au.is_anonymous, false)
)
select
  count(*) as signed_in,
  count(*) filter (where onboarded_at is not null) as onboarded,
  count(*) filter (where first_item_at is not null) as stocked,
  count(*) filter (where rescues >= 1) as first_rescue,
  count(*) filter (where rescues >= 3) as activated,
  count(*) filter (where rescue_weeks >= 3) as habit_3_weeks,
  count(*) filter (where last_active_at > now() - interval '7 days') as active_7d,
  count(*) filter (where holdout) as holdout,
  count(*) filter (where holdout and rescues >= 3) as holdout_activated
from u;
revoke all on private.activation_ladder from public, anon, authenticated;
grant select on private.activation_ladder to service_role;

-- Housemate activity push, daily at 23:00 UTC = 6 PM Toronto in winter (7 PM in summer).
select cron.schedule(
  'household-push',
  '0 23 * * *',
  $$
  select net.http_post(
    url := 'https://lekajmqlkxdgiclcrhpy.supabase.co/functions/v1/household-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-email-secret', (select value from private.app_config where key = 'email_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
