begin;
-- Read-only service boundary for self-service account deletion. The Edge
-- Function derives both IDs from verified JWT claims; clients cannot call this.
-- All existing owned application rows cascade from auth.users. Do not add a
-- public delete-user RPC or expose auth tables to the Data API.
create or replace function private.account_deletion_state(p_user_id uuid, p_session_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_exists boolean;
  v_anonymous boolean;
  v_session boolean;
  v_storage boolean;
begin
  if p_user_id is null or p_session_id is null then
    raise exception 'ACCOUNT_DELETE_INVALID_IDENTITY';
  end if;
  select exists(select 1 from auth.users where id = p_user_id),
    coalesce((select is_anonymous from auth.users where id = p_user_id), false)
    into v_exists, v_anonymous;
  select exists(select 1 from auth.sessions
    where id = p_session_id and user_id = p_user_id
      and (not_after is null or not_after > now())) into v_session;
  -- owner_id is current; owner is retained for existing legacy objects.
  select exists(select 1 from storage.objects
    where owner_id = p_user_id::text or owner = p_user_id) into v_storage;
  return jsonb_build_object('user_exists', v_exists, 'session_active', v_session,
    'is_anonymous', v_anonymous, 'owns_storage', v_storage);
end;
$$;

create or replace function public.account_deletion_state(p_user_id uuid, p_session_id uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.account_deletion_state(p_user_id, p_session_id);
$$;

revoke all on function private.account_deletion_state(uuid, uuid) from public, anon, authenticated;
revoke all on function public.account_deletion_state(uuid, uuid) from public, anon, authenticated;
grant execute on function private.account_deletion_state(uuid, uuid) to service_role;
grant execute on function public.account_deletion_state(uuid, uuid) to service_role;
commit;
