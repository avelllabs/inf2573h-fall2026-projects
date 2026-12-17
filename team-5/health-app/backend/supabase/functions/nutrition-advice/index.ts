import {createClient} from 'npm:@supabase/supabase-js@2.117.3';
import {parseNutritionAdviceInput} from '../../../../shared/nutrition-advice.ts';
import {readBoundedJson} from '../food-photo/contract.ts';
import {nutritionAdvice} from './provider.ts';
import {withAiUsage} from '../_shared/ai-usage.ts';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
function envKey(map:string,legacy:string){try{const v=JSON.parse(Deno.env.get(map)??'{}').default;if(typeof v==='string'&&v)return v;}catch{}return Deno.env.get(legacy)??'';}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});if(req.method!=='POST')return json({error:'Use POST.'},405);
 const signal=AbortSignal.timeout(65000);const fetcher:typeof fetch=(url,options)=>fetch(url,{...options,signal:options?.signal?AbortSignal.any([signal,options.signal]):signal});
 const url=Deno.env.get('SUPABASE_URL')??'',publicKey=envKey('SUPABASE_PUBLISHABLE_KEYS','SUPABASE_ANON_KEY'),secret=envKey('SUPABASE_SECRET_KEYS','SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!publicKey||!secret)return json({error:'Nutrition advice is not configured.'},503);
 const admin=createClient(url,secret,{global:{fetch:fetcher},auth:{persistSession:false,autoRefreshToken:false}});let userId='',requestId='',reserved=false;
 try{
  const authorization=req.headers.get('Authorization')??'',token=/^Bearer\s+(\S+)$/i.exec(authorization)?.[1];if(!token)return json({error:'Sign in to request nutrition advice.'},401);
  const client=createClient(url,publicKey,{global:{headers:{Authorization:authorization},fetch:fetcher},auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await client.auth.getUser(token);if(error||!data.user||data.user.is_anonymous)return json({error:'Sign in to request nutrition advice.'},401);userId=data.user.id;
  if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return json({error:'Send JSON.'},415);
  let input;try{input=parseNutritionAdviceInput(await readBoundedJson(req,8000,AbortSignal.any([signal,req.signal])));}catch{return json({error:'Check the energy target and adult reference confirmation.'},400);}requestId=input.request_id;
  const key=Deno.env.get('OPENAI_API_KEY')||Deno.env.get('OpenAI_API_KEY');if(!key)return json({error:'Nutrition advice is not connected yet.'},503);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)))),v=>v.toString(16).padStart(2,'0')).join('');
  const reservation=await admin.rpc('reserve_nutrition_advice_request',{p_id:requestId,p_user_id:userId,p_hash:hash});
  if(reservation.error)return json({error:reservation.error.message.includes('RATE_LIMIT')?'AI advice limit reached. Try later or set targets manually.':'The request could not be reserved.'},reservation.error.message.includes('RATE_LIMIT')?429:409);
  if(reservation.data?.created!==true)return json({error:'This request has already been used. No second AI call was made; start a new suggestion.'},409);reserved=true;
  const result=await withAiUsage({userId,requestId,feature:'nutrition_advice',serverUrl:url,serviceKey:secret,priceCatalog:Deno.env.get('AI_USAGE_PRICE_CATALOG')},fetcher,tracked=>nutritionAdvice(key,input,tracked));
  const completion=await admin.rpc('complete_nutrition_advice_request',{p_id:requestId,p_user_id:userId,p_status:'completed'});if(completion.error)throw new Error('UNAVAILABLE');
  return json({request_id:requestId,result});
 }catch{
  if(reserved){try{await admin.rpc('complete_nutrition_advice_request',{p_id:requestId,p_user_id:userId,p_status:'failed'});}catch{}}
  return json({error:'Nutrition advice is unavailable. Your existing targets have not changed; you can edit them manually.'},503);
 }
});
