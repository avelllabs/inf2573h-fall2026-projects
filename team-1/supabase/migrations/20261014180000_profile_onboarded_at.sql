-- Onboarding runs once per account (new sign-ups only), not once per device.
alter table public.profiles add column onboarded_at timestamptz;
-- Accounts that exist today have already used the app; don't send them through onboarding.
update public.profiles set onboarded_at = now() where onboarded_at is null;
