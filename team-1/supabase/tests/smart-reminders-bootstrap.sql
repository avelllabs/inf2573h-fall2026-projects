-- Augment the disposable shared-fridge test database only. Never run on a real project.
create table auth.sessions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  not_after timestamptz
);
create function auth.jwt() returns jsonb language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb;
$$;
create or replace function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), auth.jwt()->>'sub')::uuid;
$$;
create schema cron;
-- Record no jobs and make no network calls in tests.
create function cron.schedule(text,text,text) returns bigint language sql as $$ select 1::bigint; $$;
