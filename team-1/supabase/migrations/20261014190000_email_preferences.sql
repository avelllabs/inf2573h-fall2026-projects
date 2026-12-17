-- Email preferences. The weekly recap is a service email about the user's own fridge (on by default,
-- one-click unsubscribe); tips/news are commercial and need express opt-in under CASL (off by default).
alter table public.profiles
  add column email_recap boolean not null default true,
  add column email_tips boolean not null default false,
  add column email_tips_consent_at timestamptz,
  add column welcome_sent_at timestamptz;

-- Shared secret for scheduled jobs and unsubscribe links. Only reachable through the service role.
create table private.app_config (key text primary key, value text not null);
insert into private.app_config (key, value) values ('email_secret', encode(gen_random_bytes(32), 'hex'));

create or replace function public.get_email_secret()
returns text language sql security definer set search_path = '' as $$
  select value from private.app_config where key = 'email_secret';
$$;
revoke all on function public.get_email_secret() from public, anon, authenticated;
grant execute on function public.get_email_secret() to service_role;
