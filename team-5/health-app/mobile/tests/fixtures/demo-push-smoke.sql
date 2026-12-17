-- Synthetic only. This entire transaction rolls back, including the temporary assertions.
begin;
create function pg_temp.assert_demo(ok boolean) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'demo smoke assertion failed'; end if; end $$;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  r uuid:=gen_random_uuid(); next_r uuid:=gen_random_uuid(); reg uuid:=gen_random_uuid(); reg2 uuid:=gen_random_uuid();
  s text:=repeat('a',64); target text:='ExponentPushToken[synthetic-demo-a]'; result jsonb; n integer;
begin
  insert into auth.users(id) values(a),(b);
  insert into private.push_devices(token,user_id,platform,weekly_recap,comeback,registration_id) values
    (target,a,'ios',true,true,reg),('ExponentPushToken[synthetic-demo-b]',b,'ios',true,true,reg2);
  insert into private.demo_push_controls(id,user_id,secret_hash,target_token_hash,expires_at)
    values(c,a,s,encode(sha256(convert_to(target,'UTF8')),'hex'),clock_timestamp()+interval '1 hour');
  perform pg_temp.assert_demo(not has_table_privilege('authenticated','private.demo_push_controls','SELECT'));
  perform pg_temp.assert_demo(not has_table_privilege('service_role','private.demo_push_requests','SELECT'));
  foreach result in array array[to_jsonb('anon'::text),to_jsonb('authenticated'::text)] loop
    perform pg_temp.assert_demo(not has_function_privilege(result#>>'{}','public.demo_push_request(uuid,text,uuid,text)','EXECUTE'));
    perform pg_temp.assert_demo(not has_function_privilege(result#>>'{}','public.complete_demo_push(uuid,uuid,text,text,text,text)','EXECUTE'));
    perform pg_temp.assert_demo(not has_function_privilege(result#>>'{}','private.demo_push_request(uuid,text,uuid,text)','EXECUTE'));
  end loop;
  perform pg_temp.assert_demo(has_function_privilege('service_role','public.demo_push_request(uuid,text,uuid,text)','EXECUTE'));
  execute 'set local role anon';
  begin perform public.demo_push_request(c,s,r,'send'); raise exception 'anonymous RPC allowed'; exception when insufficient_privilege then null; end;
  execute 'reset role';
  execute 'set local role authenticated';
  begin perform public.complete_demo_push(c,r,'ticket','unknown',null,null); raise exception 'authenticated RPC allowed'; exception when insufficient_privilege then null; end;
  execute 'reset role';
  begin perform public.demo_push_request(c,repeat('b',64),r,'send'); raise exception 'wrong secret accepted'; exception when others then if sqlerrm<>'DEMO_UNAUTHORIZED' then raise; end if; end;
  begin perform public.demo_push_request(gen_random_uuid(),s,r,'send'); raise exception 'wrong control accepted'; exception when others then if sqlerrm<>'DEMO_UNAUTHORIZED' then raise; end if; end;
  update private.demo_push_controls set created_at=clock_timestamp()-interval '2 hours',expires_at=clock_timestamp()-interval '1 hour' where id=c;
  begin perform public.demo_push_request(c,s,r,'send'); raise exception 'expired accepted'; exception when others then if sqlerrm<>'DEMO_UNAVAILABLE' then raise; end if; end;
  update private.demo_push_controls set expires_at=clock_timestamp()+interval '1 hour' where id=c;
  update auth.users set is_anonymous=true where id=a;
  begin perform public.demo_push_request(c,s,r,'send'); raise exception 'anonymous owner accepted'; exception when others then if sqlerrm<>'DEMO_UNAVAILABLE' then raise; end if; end;
  update auth.users set is_anonymous=false where id=a;
  update private.push_devices set user_id=b where token=target;
  begin perform public.demo_push_request(c,s,r,'send'); raise exception 'wrong owner accepted'; exception when others then if sqlerrm<>'DEMO_UNAVAILABLE' then raise; end if; end;
  update private.push_devices set user_id=a,weekly_recap=false,comeback=false where token=target;
  begin perform public.demo_push_request(c,s,r,'send'); raise exception 'no consent accepted'; exception when others then if sqlerrm<>'DEMO_UNAVAILABLE' then raise; end if; end;
  update private.push_devices set weekly_recap=true where token=target;
  update private.demo_push_controls set target_token_hash=repeat('0',64) where id=c;
  begin perform public.demo_push_request(c,s,r,'send'); raise exception 'wrong token accepted'; exception when others then if sqlerrm<>'DEMO_UNAVAILABLE' then raise; end if; end;
  update private.demo_push_controls set target_token_hash=encode(sha256(convert_to(target,'UTF8')),'hex') where id=c;
  select registration_id into reg from private.push_devices where token=target;
  perform pg_temp.assert_demo((select count(*)=0 from private.demo_push_requests where control_id=c));
  begin perform public.demo_push_request(c,s,r,'status'); raise exception 'missing status accepted'; exception when others then if sqlerrm<>'DEMO_REQUEST_NOT_FOUND' then raise; end if; end;
  execute 'set local role service_role';
  result:=public.demo_push_request(c,s,r,'send');
  execute 'reset role';
  perform pg_temp.assert_demo(result->>'token'=target and result->>'registration_id'=reg::text and (result->>'send')::boolean);
  perform pg_temp.assert_demo(not (public.demo_push_request(c,s,r,'send')->>'send')::boolean);
  begin perform public.demo_push_request(c,s,next_r,'send'); raise exception 'interval accepted'; exception when others then if sqlerrm<>'DEMO_RATE_LIMIT' then raise; end if; end;
  result:=public.complete_demo_push(c,r,'ticket','accepted','synthetic-ticket',null);
  perform pg_temp.assert_demo(result->>'status'='accepted');
  perform pg_temp.assert_demo((public.demo_push_request(c,s,r,'status')->>'poll')::boolean);
  perform pg_temp.assert_demo(not (public.demo_push_request(c,s,r,'status')->>'poll')::boolean);
  begin perform public.complete_demo_push(c,r,'receipt','provider_delivered','wrong-ticket',null); raise exception 'wrong receipt accepted'; exception when others then if sqlerrm<>'DEMO_INVALID_REQUEST' then raise; end if; end;
  result:=public.complete_demo_push(c,r,'receipt','pending','synthetic-ticket',null);
  perform pg_temp.assert_demo(result->>'status'='pending');
  -- A newly registered generation of the exact device survives an old invalid-token receipt.
  update private.push_devices set registration_id=reg2 where token=target;
  select registration_id into reg2 from private.push_devices where token=target;
  result:=public.complete_demo_push(c,r,'receipt','failed','synthetic-ticket','DeviceNotRegistered');
  perform pg_temp.assert_demo(result->>'status'='failed');
  perform pg_temp.assert_demo(exists(select 1 from private.push_devices where token=target and registration_id=reg2));
  perform pg_temp.assert_demo(public.complete_demo_push(c,r,'ticket','unknown',null,null)->>'status'='failed');
  update private.demo_push_requests set created_at=clock_timestamp()-interval '2 minutes' where control_id=c;
  result:=public.demo_push_request(c,s,next_r,'send');
  perform pg_temp.assert_demo(result->>'registration_id'=reg2::text);
  result:=public.complete_demo_push(c,next_r,'ticket','unknown',null,null);
  perform pg_temp.assert_demo(not (public.demo_push_request(c,s,next_r,'send')->>'send')::boolean);
  -- A successful receipt is terminal, and cannot later remove a device.
  update private.demo_push_requests set created_at=clock_timestamp()-interval '2 minutes' where control_id=c;
  next_r:=gen_random_uuid(); result:=public.demo_push_request(c,s,next_r,'send');
  perform public.complete_demo_push(c,next_r,'ticket','accepted','synthetic-delivered',null);
  result:=public.complete_demo_push(c,next_r,'receipt','provider_delivered','synthetic-delivered',null);
  perform pg_temp.assert_demo(result->>'status'='provider_delivered');
  result:=public.complete_demo_push(c,next_r,'receipt','failed','synthetic-delivered','DeviceNotRegistered');
  perform pg_temp.assert_demo(result->>'status'='provider_delivered');
  perform pg_temp.assert_demo(exists(select 1 from private.push_devices where token=target));
  -- Conversely, an error for the currently registered generation does remove it.
  update private.demo_push_requests set created_at=clock_timestamp()-interval '2 minutes' where control_id=c;
  next_r:=gen_random_uuid(); perform public.demo_push_request(c,s,next_r,'send');
  perform public.complete_demo_push(c,next_r,'ticket','failed',null,'DeviceNotRegistered');
  perform pg_temp.assert_demo(not exists(select 1 from private.push_devices where token=target));
  insert into private.push_devices(token,user_id,platform,weekly_recap,comeback,registration_id) values(target,a,'ios',true,true,reg2);
  update private.demo_push_requests set created_at=clock_timestamp()-interval '2 hours' where control_id=c;
  for n in 1..16 loop insert into private.demo_push_requests(control_id,request_id,registration_id,created_at)
    values(c,gen_random_uuid(),reg2,clock_timestamp()-interval '3 hours'); end loop;
  begin perform public.demo_push_request(c,s,gen_random_uuid(),'send'); raise exception 'daily cap accepted'; exception when others then if sqlerrm<>'DEMO_RATE_LIMIT' then raise; end if; end;
  perform pg_temp.assert_demo((select count(*)=20 from private.demo_push_requests where control_id=c));
  delete from auth.users where id=a;
  perform pg_temp.assert_demo(not exists(select 1 from private.demo_push_controls where id=c));
  perform pg_temp.assert_demo(not exists(select 1 from private.demo_push_requests where control_id=c));
  perform pg_temp.assert_demo(not exists(select 1 from private.push_devices where user_id=a));
  perform pg_temp.assert_demo(exists(select 1 from private.push_devices where user_id=b));
  delete from auth.users where id=b;
end $$;
select 'PASS: capability, roles, replay, quotas, generations, receipts, cascades; rollback' as demo_push_smoke;
rollback;
