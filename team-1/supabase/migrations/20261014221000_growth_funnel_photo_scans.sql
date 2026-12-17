-- Food-photo scans count as scanning too: add photo and either-kind counts to the funnel view.
-- (New columns go at the end so existing ones keep their names and order.)
create or replace view private.growth_funnel as
with u as (
  select
    p.id,
    p.created_at,
    p.onboarded_at,
    p.last_active_at,
    exists (
      select 1 from public.items i join public.household_members m on m.household_id = i.household_id
      where m.user_id = p.id and i.source = 'receipt'
    ) as scanned,
    exists (
      select 1 from public.items i join public.household_members m on m.household_id = i.household_id
      where m.user_id = p.id and i.source = 'photo'
    ) as scanned_photo,
    exists (select 1 from public.item_events e where e.user_id = p.id and e.kind = 'used') as rescued,
    (select count(*) from public.item_events e where e.user_id = p.id and e.kind = 'used' and e.created_at > now() - interval '7 days') as rescues_7d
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
  count(*) filter (where last_active_at < now() - interval '14 days') as dormant_14d,
  count(*) filter (where scanned_photo) as scanned_photo,
  count(*) filter (where scanned or scanned_photo) as scanned_any
from u;
