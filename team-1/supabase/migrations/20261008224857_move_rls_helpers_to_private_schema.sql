-- Keep the RLS helpers out of the exposed API schema so they can't be called as /rpc endpoints.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

alter function public.is_household_member(uuid) set schema private;
alter function public.shares_household(uuid) set schema private;
