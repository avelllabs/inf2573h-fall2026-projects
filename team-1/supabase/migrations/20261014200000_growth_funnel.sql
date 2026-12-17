-- Growth funnel: activity tracking, lifecycle email log, referrals and the waitlist.

alter table public.profiles
  add column last_active_at timestamptz not null default now(),
  add column referral_code text unique default lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  add column referred_by text,
  add column email_reminders boolean not null default true;
update public.profiles set referral_code = lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)) where referral_code is null;
alter table public.profiles alter column referral_code set not null;

-- Called by the app when it comes to the foreground.
create or replace function public.touch_activity()
returns void language sql security definer set search_path = '' as $$
  update public.profiles set last_active_at = now() where id = auth.uid();
$$;
revoke all on function public.touch_activity() from public, anon;
grant execute on function public.touch_activity() to authenticated;

-- Every lifecycle email a user has received; the primary key stops any email from repeating.
create table public.lifecycle_emails (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.lifecycle_emails enable row level security;
create index lifecycle_emails_recent on public.lifecycle_emails (user_id, sent_at desc);

-- Waitlist from fridge-pal.com. Double opt-in (CASL): confirmed_at is set from the email link.
create table public.waitlist (
  email text primary key check (email = lower(email) and position('@' in email) > 1),
  source text,
  referral_code text,
  token text not null default replace(gen_random_uuid()::text, '-', ''),
  consent_at timestamptz not null default now(),
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.waitlist enable row level security;

-- Funnel snapshot for the team: run `select * from private.growth_funnel;` in the SQL editor.
create or replace view private.growth_funnel as
with u as (
  select p.id, p.created_at, p.onboarded_at, p.last_active_at,
    exists (select 1 from public.items i join public.household_members m on m.household_id = i.household_id
            where m.user_id = p.id and i.source = 'receipt') as scanned,
    exists (select 1 from public.item_events e where e.user_id = p.id and e.kind = 'used') as rescued,
    (select count(*) from public.item_events e where e.user_id = p.id and e.kind = 'used'
       and e.created_at > now() - interval '7 days') as rescues_7d
  from public.profiles p
)
select
  (select count(*) from public.waitlist) as waitlist,
  (select count(*) from public.waitlist where confirmed_at is not null) as waitlist_confirmed,
  count(*) as signed_up,
  count(*) filter (where onboarded_at is not null) as onboarded,
  count(*) filter (where scanned) as scanned_receipt,
  count(*) filter (where rescued) as activated_first_rescue,
  count(*) filter (where last_active_at > now() - interval '7 days') as active_7d,
  count(*) filter (where rescues_7d > 0) as rescued_7d,
  count(*) filter (where last_active_at < now() - interval '14 days') as dormant_14d
from u;

-- Daily lifecycle emails, 15:00 UTC = 11 AM Toronto (summer time).
select cron.schedule(
  'lifecycle-emails',
  '0 15 * * *',
  $$
  select net.http_post(
    url := 'https://lekajmqlkxdgiclcrhpy.supabase.co/functions/v1/lifecycle',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-email-secret', (select value from private.app_config where key = 'email_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
