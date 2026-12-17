import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { parseBodyAdviceInput } from '../../../../shared/body-advice.ts';
import { readBoundedJson } from '../food-photo/contract.ts';
import { extractBodyAdvice } from './provider.ts';
import { withAiUsage } from '../_shared/ai-usage.ts';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
function envKey(map:string,legacy:string){try{const v=JSON.parse(Deno.env.get(map)??'{}').default;if(typeof v==='string'&&v)return v;}catch{}return Deno.env.get(legacy)??'';}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});if(req.method!=='POST')return json({error:'Use POST.'},405);
 const signal=AbortSignal.timeout(60000),fetcher:typeof fetch=(url,options)=>fetch(url,{...options,signal:options?.signal?AbortSignal.any([signal,options.signal]):signal});
 const url=Deno.env.get('SUPABASE_URL')??'',publicKey=envKey('SUPABASE_PUBLISHABLE_KEYS','SUPABASE_ANON_KEY'),secret=envKey('SUPABASE_SECRET_KEYS','SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!publicKey||!secret)return json({error:'Body updates are not configured.'},503);
 const admin=createClient(url,secret,{global:{fetch:fetcher},auth:{persistSession:false,autoRefreshToken:false}});let userId='',requestId='',reserved=false;
 try{
  const authorization=req.headers.get('Authorization')??'',token=/^Bearer\s+(\S+)$/i.exec(authorization)?.[1];if(!token)return json({error:'Sign in to prepare a body update.'},401);
  const client=createClient(url,publicKey,{global:{headers:{Authorization:authorization},fetch:fetcher},auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await client.auth.getUser(token);if(error||!data.user||data.user.is_anonymous)return json({error:'Sign in to prepare a body update.'},401);userId=data.user.id;
  if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return json({error:'Send JSON.'},415);
  let input;try{input=parseBodyAdviceInput(await readBoundedJson(req,24000,AbortSignal.any([signal,req.signal])));}catch{return json({error:'Enter measurements with units in a message of up to 4,000 characters.'},400);}requestId=input.request_id;
  const key=Deno.env.get('OPENAI_API_KEY')||Deno.env.get('OpenAI_API_KEY');if(!key)return json({error:'Body interpretation is not connected. You can enter measurements manually.'},503);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)))),v=>v.toString(16).padStart(2,'0')).join('');
  const reservation=await admin.rpc('reserve_body_advice_request',{p_id:requestId,p_user_id:userId,p_hash:hash});
  if(reservation.error)return json({error:reservation.error.message.includes('RATE_LIMIT')?'Body interpretation limit reached. Try later or enter values manually.':'The body request could not be reserved.'},reservation.error.message.includes('RATE_LIMIT')?429:409);
  if(reservation.data?.created!==true)return json({error:'This request has already been used. No second AI call was made; request a new draft.'},409);reserved=true;
  const result=await withAiUsage({userId,requestId,feature:'body_advice',serverUrl:url,serviceKey:secret,priceCatalog:Deno.env.get('AI_USAGE_PRICE_CATALOG')},fetcher,tracked=>extractBodyAdvice(key,input,tracked));
  const completion=await admin.rpc('complete_body_advice_request',{p_id:requestId,p_user_id:userId,p_status:'completed'});if(completion.error)throw new Error('UNAVAILABLE');
  return json({request_id:requestId,result});
 }catch{
  if(reserved){try{await admin.rpc('complete_body_advice_request',{p_id:requestId,p_user_id:userId,p_status:'failed'});}catch{}}
  return json({error:'A reliable body draft could not be prepared. No body record or nutrition target changed. Try explicit numbers and units, or enter them manually.'},503);
 }
});
