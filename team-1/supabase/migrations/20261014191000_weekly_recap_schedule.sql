create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Sundays 22:00 UTC = 6 PM Toronto in summer time (5 PM in winter).
select cron.schedule(
  'weekly-recap',
  '0 22 * * 0',
  $$
  select net.http_post(
    url := 'https://lekajmqlkxdgiclcrhpy.supabase.co/functions/v1/weekly-recap',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-email-secret', (select value from private.app_config where key = 'email_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
