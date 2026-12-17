import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { FoodPhotoError, foodPhotoHash, parseFoodPhotoRequest, readBoundedJson } from './contract.ts';
import { DEFAULT_PHOTO_MODEL, estimateFoodPhoto } from './provider.ts';
import { withAiUsage } from '../_shared/ai-usage.ts';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
function json(value:unknown,status=200){return new Response(JSON.stringify(value),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});}
function keyFromMap(name:string,legacy:string){try{const value=JSON.parse(Deno.env.get(name)??'{}').default;if(typeof value==='string'&&value)return value;}catch{/* Older environment names remain supported. */}return Deno.env.get(legacy)??'';}
function databaseError(message:string){return message.includes('PHOTO_RATE_LIMIT')?new FoodPhotoError('PHOTO_RATE_LIMIT',429,'Photo analysis has reached its short-term limit. Try later or log manually.'):message.includes('PHOTO_REQUEST_CONFLICT')?new FoodPhotoError('PHOTO_REQUEST_CONFLICT',409,'This analysis ID belongs to a different photo. Start a new attempt.'):new FoodPhotoError('PHOTO_DATABASE_UNAVAILABLE',503,'Photo analysis could not be confirmed. You can log manually.');}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(req.method!=='POST')return json({error:{code:'METHOD_NOT_ALLOWED',message:'Use POST.'}},405);
 const deadline=Date.now()+70000;const signal=AbortSignal.timeout(70000); const boundedFetch:typeof fetch=(url,options)=>fetch(url,{...options,signal:options?.signal?AbortSignal.any([options.signal,signal]):signal});
 const url=Deno.env.get('SUPABASE_URL')??''; const secret=keyFromMap('SUPABASE_SECRET_KEYS','SUPABASE_SERVICE_ROLE_KEY'); const publicKey=keyFromMap('SUPABASE_PUBLISHABLE_KEYS','SUPABASE_ANON_KEY');
 const admin=url&&secret?createClient(url,secret,{global:{fetch:boundedFetch},auth:{persistSession:false,autoRefreshToken:false}}):null;
 let userId:string|undefined;let requestId:string|undefined;let reserved=false;
 try{
  if(!url||!publicKey||!admin)throw new FoodPhotoError('PHOTO_NOT_CONFIGURED',503,'Photo analysis is being configured.');
  const authorization=req.headers.get('Authorization')??'';const bearer=/^Bearer\s+(\S+)$/i.exec(authorization);if(!bearer)throw new FoodPhotoError('SIGN_IN_REQUIRED',401,'Sign in to analyze a photo.');
  const client=createClient(url,publicKey,{global:{headers:{Authorization:authorization},fetch:boundedFetch},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:auth,error:authError}=await client.auth.getUser(bearer[1]);if(authError||!auth.user||auth.user.is_anonymous)throw new FoodPhotoError('SIGN_IN_REQUIRED',401,'Sign in to analyze a photo.');userId=auth.user.id;
  if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw new FoodPhotoError('INVALID_PHOTO_REQUEST',415,'Send JSON photo data.');
  const input=parseFoodPhotoRequest(await readBoundedJson(req,undefined,AbortSignal.any([req.signal,signal])));requestId=input.request_id;
  const apiKey=Deno.env.get('OPENAI_API_KEY')||Deno.env.get('OpenAI_API_KEY');if(!apiKey)throw new FoodPhotoError('PHOTO_AI_NOT_CONFIGURED',503,'Photo analysis is not connected yet.');
  const {data:reservation,error:reservationError}=await admin.rpc('reserve_food_photo_request',{p_id:requestId,p_user_id:userId,p_hash:await foodPhotoHash(input)});
  if(reservationError)throw databaseError(reservationError.message);
  if(!reservation||typeof reservation.created!=='boolean')throw databaseError('');
  if(!reservation.created){const status=reservation.status;throw new FoodPhotoError(status==='completed'?'PHOTO_ALREADY_COMPLETED':status==='processing'?'PHOTO_IN_PROGRESS':'PHOTO_ATTEMPT_FAILED',409,status==='completed'?'This analysis was already completed. Its result is not stored; start a new analysis if the reply was lost.':status==='processing'?'This photo is still being analyzed. Wait before checking again.':'This attempt did not finish. Start a new attempt.');}
  reserved=true;
  const result=await withAiUsage({userId,requestId,feature:'food_photo',serverUrl:url,serviceKey:secret,priceCatalog:Deno.env.get('AI_USAGE_PRICE_CATALOG')},boundedFetch,
   tracked=>estimateFoodPhoto(apiKey,input,tracked,Deno.env.get('PHOTO_MODEL')||DEFAULT_PHOTO_MODEL,deadline-Date.now()));
  const completion=await admin.rpc('complete_food_photo_request',{p_id:requestId,p_user_id:userId,p_status:'completed',p_result_kind:result.status});
  if(completion.error)throw databaseError(completion.error.message);
  return json({request_id:requestId,result});
 }catch(error){
  const safe=error instanceof FoodPhotoError?error:new FoodPhotoError('PHOTO_UNAVAILABLE',503,'Photo analysis is unavailable. You can log this meal manually.');
  if(admin&&reserved&&requestId&&userId){try{await admin.rpc('complete_food_photo_request',{p_id:requestId,p_user_id:userId,p_status:'failed',p_result_kind:null});}catch{/* Preserve the safe original error; stale processing reservations remain rate limited. */}}
  console.warn('food_photo_request_failed',{code:safe.code});return json({error:{code:safe.code,message:safe.message}},safe.status);
 }
});
