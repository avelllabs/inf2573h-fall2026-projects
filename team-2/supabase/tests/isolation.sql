-- Run only against the disposable local fixture, after applying the migration.
insert into auth.users values ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
select public.save_bloom_garden(auth.uid(), '{"name":"A","data":{"ideas":[],"steps":[],"materials":[],"settings":{}}}', 0);
do $$ begin
  if (select revision from public.bloom_gardens) <> 1 then raise exception 'Initial save failed'; end if;
  begin
    perform public.save_bloom_garden(auth.uid(), '{"name":"stale","data":{"ideas":[],"steps":[],"materials":[],"settings":{}}}', 0);
    raise exception 'Stale save was accepted';
  exception when raise_exception then
    if sqlerrm <> 'garden_revision_conflict' then raise; end if;
  end;
  begin
    perform public.save_bloom_garden('22222222-2222-4222-8222-222222222222', '{}', 0);
    raise exception 'Cross-account save was accepted';
  exception when raise_exception then
    if sqlerrm <> 'garden_owner_mismatch' then raise; end if;
  end;
  begin
    update public.bloom_gardens set revision = 999;
    raise exception 'Direct writes bypassed revision checks';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_bloom_garden(auth.uid(), '{"name":"invalid","data":{}}', 1);
    raise exception 'Invalid document accepted';
  exception when check_violation then null;
  end;
end $$;
select public.save_bloom_garden(auth.uid(), '{"name":"A updated","data":{"ideas":[],"steps":[],"materials":[],"settings":{}}}', 1);
insert into storage.objects values ('bloom-materials', '11111111-1111-4111-8111-111111111111/photo');

select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', false);
do $$ begin
  if exists (select from public.bloom_gardens) then raise exception 'Cross-account garden read'; end if;
  if exists (select from storage.objects) then raise exception 'Cross-account file read'; end if;
  begin
    insert into storage.objects values ('bloom-materials', '11111111-1111-4111-8111-111111111111/attack');
    raise exception 'Cross-account upload accepted';
  exception when insufficient_privilege then null;
  end;
  update storage.objects set name = '22222222-2222-4222-8222-222222222222/stolen';
  if found then raise exception 'Cross-account file update accepted'; end if;
  delete from storage.objects;
  if found then raise exception 'Cross-account file delete accepted'; end if;
end $$;
select public.save_bloom_garden(auth.uid(), '{"name":"B","data":{"ideas":[],"steps":[],"materials":[],"settings":{}}}', 0);
insert into storage.objects values ('bloom-materials', '22222222-2222-4222-8222-222222222222/photo');
delete from storage.objects where name = '22222222-2222-4222-8222-222222222222/photo';

reset role;
do $$ begin
  if (select count(*) from public.bloom_gardens) <> 2 then raise exception 'Gardens lost'; end if;
  if not exists (select from storage.objects where name = '11111111-1111-4111-8111-111111111111/photo') then raise exception 'File isolation failed'; end if;
end $$;
set role anon;
do $$ begin
  begin
    perform * from public.bloom_gardens;
    raise exception 'Anonymous garden read accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_bloom_garden(null, '{}', 0);
    raise exception 'Anonymous save accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select 'PASS: revision checks, document validation, account isolation, private files, anonymous access' as result;
