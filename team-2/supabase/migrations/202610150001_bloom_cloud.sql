-- Store the existing garden model atomically without changing the product's data shape.
-- Apply to the intended user-testing project before enabling cloud sign-in.
begin;

create table public.bloom_gardens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  document jsonb not null,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  constraint bloom_document_shape check (
    jsonb_typeof(document) = 'object'
    and jsonb_typeof(document->'name') = 'string'
    and jsonb_typeof(document->'data') = 'object'
    and jsonb_typeof(document->'data'->'ideas') = 'array'
    and jsonb_typeof(document->'data'->'steps') = 'array'
    and jsonb_typeof(document->'data'->'materials') = 'array'
    and jsonb_typeof(document->'data'->'settings') = 'object'
    and document ?& array['name', 'data']
    and (document->'data') ?& array['ideas', 'steps', 'materials', 'settings']
  )
);
alter table public.bloom_gardens enable row level security;
revoke all on public.bloom_gardens from anon, authenticated;
grant select on public.bloom_gardens to authenticated;
create policy "Read own Bloom garden" on public.bloom_gardens
  for select to authenticated using (user_id = (select auth.uid()));

-- The only write entry point; callers cannot choose another user's id or skip the revision check.
create function public.save_bloom_garden(garden_user_id uuid, garden_document jsonb, expected_revision bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  saved_revision bigint;
begin
  if owner_id is null then raise exception 'authentication_required'; end if;
  if garden_user_id is distinct from owner_id then raise exception 'garden_owner_mismatch'; end if;
  if expected_revision is null or expected_revision < 0 then raise exception 'invalid_revision'; end if;
  if garden_document is null or octet_length(garden_document::text) > 5242880 then
    raise exception 'invalid_garden_document';
  end if;
  if expected_revision = 0 then
    insert into public.bloom_gardens(user_id, document)
      values (owner_id, garden_document)
      on conflict (user_id) do nothing
      returning revision into saved_revision;
  else
    update public.bloom_gardens set document = garden_document,
      revision = revision + 1, updated_at = now()
      where user_id = owner_id and revision = expected_revision
      returning revision into saved_revision;
  end if;
  if saved_revision is null then raise exception 'garden_revision_conflict'; end if;
  return saved_revision;
end;
$$;
revoke all on function public.save_bloom_garden(uuid, jsonb, bigint) from public, anon;
grant execute on function public.save_bloom_garden(uuid, jsonb, bigint) to authenticated;

insert into storage.buckets(id, name, public, file_size_limit)
  values ('bloom-materials', 'bloom-materials', false, 209715200);
create policy "Read own Bloom files" on storage.objects for select to authenticated
  using (bucket_id = 'bloom-materials' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Upload own Bloom files" on storage.objects for insert to authenticated
  with check (bucket_id = 'bloom-materials' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Update own Bloom files" on storage.objects for update to authenticated
  using (bucket_id = 'bloom-materials' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'bloom-materials' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Delete own Bloom files" on storage.objects for delete to authenticated
  using (bucket_id = 'bloom-materials' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
