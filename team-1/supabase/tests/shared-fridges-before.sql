-- Fixtures that predate the preference migration. User 1 currently sees user 2's fridge.
insert into auth.users (id, email) values
 ('10000000-0000-0000-0000-000000000001', 'one@example.test'),
 ('10000000-0000-0000-0000-000000000002', 'two@example.test'),
 ('10000000-0000-0000-0000-000000000003', 'outsider@example.test');
update public.household_members set joined_at = now() - interval '3 days';
insert into public.household_members (household_id, user_id, joined_at)
select household_id, '10000000-0000-0000-0000-000000000001', now() - interval '1 day'
from public.household_members where user_id = '10000000-0000-0000-0000-000000000002';
insert into public.items (household_id, name, best_by)
select household_id, 'Original food', current_date + 3 from public.household_members
where user_id = '10000000-0000-0000-0000-000000000001' and role = 'owner';
