-- Every scan becomes an eval case. Each photo_scans row now keeps what the model returned (and which
-- model and prompt version), and, once the person saves the review screen, what they actually kept:
-- that final list is the answer key. The photo is kept in the private scan-photos bucket for 90 days
-- (the haul function sweeps older ones; delete-account removes a person's photos).

alter table public.photo_scans
  add column kind text,
  add column model text,
  add column prompt_version text,
  add column trace_id text,
  add column items jsonb,
  add column photo_path text,
  add column label jsonb,
  add column labelled_at timestamptz;

comment on table public.photo_scans is
  'One row per scan: caps scans per day, and is the eval set (model output in items, the person''s saved list in label). photo_path points to the photo in scan-photos, cleared after 90 days.';

create index photo_scans_photo_created_idx on public.photo_scans (created_at) where photo_path is not null;
create index photo_scans_labelled_idx on public.photo_scans (labelled_at) where label is not null;

-- Private: no storage policies, so only the service role (haul, delete-account, the eval runner) can read or write.
insert into storage.buckets (id, name, public)
values ('scan-photos', 'scan-photos', false)
on conflict (id) do nothing;

-- The review screen records what the person kept, once per scan, for their own scans only.
create function public.label_scan(p_scan_id uuid, p_label jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.photo_scans
  set label = p_label, labelled_at = now()
  where id = p_scan_id and user_id = auth.uid() and label is null;
$$;

revoke all on function public.label_scan(uuid, jsonb) from public, anon;
grant execute on function public.label_scan(uuid, jsonb) to authenticated;
