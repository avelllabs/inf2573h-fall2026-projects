-- The pre-model check avoids spending model time for a full quota. The final
-- check and record share a per-user transaction lock across Edge workers.
create function public.process_haul_scan(
  p_user_id uuid, p_session_id uuid, p_scan_id uuid, p_result jsonb default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  existing public.photo_scans%rowtype;
begin
  -- Signed claims identify the user. Check current account and session state
  -- in the same query as quota. A null session means Auth verified it remotely.
  if p_session_id is not null and not exists (
    select 1
    from auth.sessions s
    join auth.users u on u.id = s.user_id
    where s.id = p_session_id and s.user_id = p_user_id
      and s.oauth_client_id is null and u.deleted_at is null
      and (s.not_after is null or s.not_after > now())
      and (u.banned_until is null or u.banned_until <= now())
  ) then
    return jsonb_build_object('status', 'unauthorized');
  end if;

  if p_result is not null then
    perform pg_advisory_xact_lock(hashtextextended('haul:' || p_user_id::text, 0));
  end if;

  select * into existing from public.photo_scans where id = p_scan_id;
  if found then
    if existing.user_id <> p_user_id then
      return jsonb_build_object('status', 'id_conflict');
    end if;
    return jsonb_build_object('status', 'saved', 'kind', existing.kind, 'items', existing.items);
  end if;

  if (select count(*) from public.photo_scans
      where user_id = p_user_id and created_at >= now() - interval '24 hours') >= 10 then
    return jsonb_build_object('status', 'scan_limit');
  end if;

  if p_result is null then
    return jsonb_build_object('status', 'ready');
  end if;

  insert into public.photo_scans (id, user_id, items_found, kind, model, prompt_version, trace_id, items, photo_path)
  values (p_scan_id, p_user_id, jsonb_array_length(p_result->'items'), p_result->>'kind',
          p_result->>'model', p_result->>'prompt_version', p_result->>'trace_id',
          p_result->'items', p_result->>'photo_path')
  on conflict (id) do nothing
  returning * into existing;
  if not found then
    return jsonb_build_object('status', 'id_conflict');
  end if;

  return jsonb_build_object('status', 'saved', 'kind', existing.kind, 'items', existing.items);
end;
$$;

revoke all on function public.process_haul_scan(uuid, uuid, uuid, jsonb) from public, anon, authenticated, service_role;
