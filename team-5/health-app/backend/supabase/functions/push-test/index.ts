import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { parseTickets, providerError, readExpoJson } from '../push-nudges/messages.ts';

const cors = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json = (body:unknown,status=200) => new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
const uuid = (value:unknown):value is string => typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
function key(name:string,legacy:string){try{const value=JSON.parse(Deno.env.get(name)??'{}').default;if(typeof value==='string')return value;}catch{/* legacy fallback */}return Deno.env.get(legacy)??'';}

/** One deliberate, generic test to the caller's current registration. No client token/recipient is accepted. */
Deno.serve(async req => {
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(req.method!=='POST')return json({error:{code:'METHOD_NOT_ALLOWED',message:'Use POST.'}},405);
 const fail=(code:string,message:string,status:number)=>json({error:{code,message}},status);
 const auth=req.headers.get('authorization');
 if(!auth?.startsWith('Bearer '))return fail('AUTH_REQUIRED','Sign in to test this device.',401);
 const url=Deno.env.get('SUPABASE_URL')??'',publicKey=key('SUPABASE_PUBLISHABLE_KEYS','SUPABASE_ANON_KEY'),secret=key('SUPABASE_SECRET_KEYS','SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!publicKey||!secret)return fail('UNAVAILABLE','Notification testing is unavailable. Try again later.',503);
 const signal=AbortSignal.timeout(20000);
 const boundedFetch:typeof fetch=(input,init)=>fetch(input,{...init,signal:AbortSignal.any([signal,...(init?.signal?[init.signal]:[])])});
 const userClient=createClient(url,publicKey,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:auth},fetch:boundedFetch}});
 const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:boundedFetch}});
 let owner:string|null=null,requestId:string|null=null,registrationId:string|null=null,reserved=false;
 try{
  const {data:{user},error}=await userClient.auth.getUser(auth.slice(7));
  if(error||!user||user.is_anonymous)return fail('AUTH_REQUIRED','Sign in to test this device.',401);
  owner=user.id;
  if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json'||Number(req.headers.get('content-length')??0)>1024)return fail('INVALID_REQUEST','Send a valid device test request.',400);
  // Stream-capped input, including bodies without Content-Length.
  const reader=req.body?.getReader();if(!reader)return fail('INVALID_REQUEST','Send a device test request.',400);
  const pieces:Uint8Array[]=[];let length=0;
  const abort=()=>{void reader.cancel().catch(()=>{});};signal.addEventListener('abort',abort,{once:true});
  try{if(signal.aborted)throw Error('timeout');while(true){const {value,done}=await reader.read();if(signal.aborted)throw Error('timeout');if(done)break;length+=value.byteLength;if(length>1024){void reader.cancel();return fail('INVALID_REQUEST','The request is too large.',400);}pieces.push(value);}}
  finally{signal.removeEventListener('abort',abort);reader.releaseLock();}
  const bytes=new Uint8Array(length);let offset=0;for(const piece of pieces){bytes.set(piece,offset);offset+=piece.length;}
  let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{return fail('INVALID_REQUEST','Send a valid device test request.',400);}
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).sort().join(',')!=='registration_id,request_id'||!uuid(body.request_id)||!uuid(body.registration_id))return fail('INVALID_REQUEST','Refresh reminders before testing this device.',400);
  requestId=body.request_id;registrationId=body.registration_id;
  const {data:claim,error:claimError}=await admin.rpc('reserve_push_test',{p_user_id:owner,p_request_id:requestId,p_registration_id:registrationId});
  if(claimError){
   if(claimError.message.includes('PUSH_TEST_RATE_LIMIT'))return fail('RATE_LIMIT','Wait one minute between tests. You can send up to five tests a day.',429);
   if(/PUSH_DEVICE_NOT_REGISTERED|PUSH_TEST_CONFLICT/.test(claimError.message))return fail('REGISTRATION_CHANGED','Refresh reminder status, then try again.',409);
   return fail('UNAVAILABLE','The device test could not start. Try again later.',503);
  }
  if(!claim||claim.request_id!==requestId||typeof claim.send!=='boolean')throw Error('invalid claim');
  if(!claim.send)return json({request_id:requestId,status:claim.status==='accepted'?'accepted':claim.status==='failed'?'failed':'unknown',error_code:claim.error_code??null,delivery_verified:false});
  if(claim.user_id!==owner||claim.registration_id!==registrationId||typeof claim.token!=='string'||!/^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/.test(claim.token))throw Error('invalid recipient');
  reserved=true;
  const expoToken=Deno.env.get('EXPO_ACCESS_TOKEN');
  const response=await fetch('https://exp.host/--/api/v2/push/send',{method:'POST',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),headers:{'Content-Type':'application/json',...(expoToken?{Authorization:`Bearer ${expoToken}`}:{})},body:JSON.stringify([{to:claim.token,title:'Forme is connected',body:'Your test notification arrived. You are ready for gentle reminders.',sound:'default',channelId:'reminders',ttl:60,data:{account:owner,kind:'test',request_id:requestId,url:'/today'}}])});
  if(!response.ok)throw Error('provider unavailable');
  const ticket=parseTickets(await readExpoJson(response,signal),1)[0];
  const status=ticket.status==='ok'?'accepted':'failed',errorCode=ticket.status==='error'?providerError(ticket.details?.error):null;
  const completed=await admin.rpc('complete_push_test',{p_user_id:owner,p_request_id:requestId,p_registration_id:registrationId,p_status:status,p_error_code:errorCode});
  if(completed.error)throw Error('receipt unavailable');
  if(errorCode==='DeviceNotRegistered')await admin.rpc('forget_push_registrations',{p_devices:[{token:claim.token,user_id:owner,registration_id:registrationId}]});
  return json({request_id:requestId,status,error_code:errorCode,delivery_verified:false});
 }catch{
  // An unknown send is never retried automatically. Replaying the same request only
  // reads its reservation; Expo acceptance cannot be promoted to actual display.
  if(reserved&&owner&&requestId&&registrationId){try{await admin.rpc('complete_push_test',{p_user_id:owner,p_request_id:requestId,p_registration_id:registrationId,p_status:'unknown',p_error_code:null});}catch{/* reservation already prevents resend */}}
  return fail('TEST_UNCONFIRMED','The result could not be confirmed. Check this phone before sending another test.',503);
 }
});
