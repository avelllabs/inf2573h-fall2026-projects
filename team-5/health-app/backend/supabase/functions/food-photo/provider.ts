import type { FoodPhotoRequest, FoodPhotoResult } from '../../../../shared/food-photo.ts';
import { FoodPhotoError, foodPhotoInstructions, foodPhotoSchema, parseFoodPhotoResult, readBoundedJson } from './contract.ts';
export const DEFAULT_PHOTO_MODEL = 'gpt-6-luna';
export async function estimateFoodPhoto(apiKey:string,input:FoodPhotoRequest,fetcher:typeof fetch=fetch,model=DEFAULT_PHOTO_MODEL,timeoutMs=55000):Promise<FoodPhotoResult>{
  if(timeoutMs<=0)throw new FoodPhotoError('PHOTO_TIMEOUT',504,'The analysis timed out. You can make a new attempt.');
  const signal=AbortSignal.timeout(Math.max(1,Math.min(timeoutMs,55000)));
  let response:Response;
  try { response=await fetcher('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},signal,redirect:'error',body:JSON.stringify({model,store:false,instructions:foodPhotoInstructions,reasoning:{effort:'low'},max_output_tokens:2500,input:[{role:'user',content:[{type:'input_text',text:JSON.stringify({locale:input.locale,context:input.context})},{type:'input_image',image_url:`data:image/jpeg;base64,${input.image_base64}`,detail:'high'}]}],text:{format:{type:'json_schema',name:'form_food_photo',strict:true,schema:foodPhotoSchema}}})}); }
  catch { throw new FoodPhotoError('PHOTO_TIMEOUT',504,'The analysis could not connect in time. You can make a new attempt.'); }
  if(!response.ok)throw new FoodPhotoError(response.status===429?'PHOTO_PROVIDER_LIMIT':'PHOTO_UNAVAILABLE',503,'Photo analysis is unavailable. You can log the meal manually.');
  let body:Record<string,unknown>;
  try { body=await readBoundedJson(response,100000,signal) as Record<string,unknown>; } catch (error) { if(error instanceof FoodPhotoError&&error.code==='PHOTO_TIMEOUT')throw error;throw new FoodPhotoError('INVALID_PHOTO_RESULT',502,'The analysis returned incomplete data. Try a clearer photo or log manually.'); }
  try { (fetcher as typeof fetch & { observeUsage?: (response: Response, body: unknown) => void }).observeUsage?.(response, body); } catch { /* Accounting never changes the provider result. */ }
  if(!body||body.status!=='completed'||!Array.isArray(body.output)||body.output.length>32)throw new FoodPhotoError('PHOTO_INCOMPLETE',502,'The analysis did not finish. You can make a new attempt.');
  const content=body.output.flatMap(item=>item&&item.type==='message'&&Array.isArray(item.content)?item.content:[]);
  if(content.some(item=>item?.type==='refusal'))throw new FoodPhotoError('PHOTO_REFUSED',422,'This photo could not be analyzed. Choose another food photo or log manually.');
  if(body.output.some(item=>!item||!['message','reasoning'].includes(item.type)))throw new FoodPhotoError('INVALID_PHOTO_RESULT',502,'The analysis could not be verified.');
  const texts=content.filter(item=>item?.type==='output_text');
  if(texts.length!==1||typeof texts[0].text!=='string'||texts[0].text.length>12000)throw new FoodPhotoError('INVALID_PHOTO_RESULT',502,'The analysis could not be verified.');
  let output:unknown;try{output=JSON.parse(texts[0].text);}catch{throw new FoodPhotoError('INVALID_PHOTO_RESULT',502,'The analysis could not be verified.');}
  return parseFoodPhotoResult(output);
}
