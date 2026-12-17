export type FoodPhotoItem = { name: string; portion: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number };
export type FoodPhotoResult = { status: 'estimated' | 'not_food' | 'uncertain'; meal_name: string; items: FoodPhotoItem[]; kcal_low: number; kcal_high: number; notes: string[] };
export type FoodPhotoRequest = { request_id: string; image_base64: string; mime_type: 'image/jpeg'; locale: string; context: string; consent: true };
export type FoodPhotoReceipt = { request_id: string; result: FoodPhotoResult };
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const MAX_PHOTO_BODY_BYTES = 3 * 1024 * 1024;
export const photoUuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export class FoodPhotoError extends Error {
  constructor(public code: string, public status: number, message: string) { super(message); }
}
function object(value: unknown) { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object.'); return value as Record<string, unknown>; }
function keys(value: Record<string, unknown>, allowed: string[]) { if (Object.keys(value).some(key => !allowed.includes(key)) || allowed.some(key => !(key in value))) throw new Error('Unexpected fields.'); }
function text(value: unknown, max: number, empty = false) { if (typeof value !== 'string' || value.length > max || (!empty && !value.trim())) throw new Error('Invalid text.'); return value.trim(); }
function number(value: unknown, max: number) { if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) throw new Error('Invalid nutrient value.'); return value; }
export function parseFoodPhotoRequest(value: unknown): FoodPhotoRequest {
  try {
    const data = object(value); keys(data, ['request_id','image_base64','mime_type','locale','context','consent']);
    if (typeof data.request_id !== 'string' || !photoUuidPattern.test(data.request_id) || data.mime_type !== 'image/jpeg' || data.consent !== true) throw new Error('Invalid request.');
    const locale = text(data.locale, 35); if (!/^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})*$/i.test(locale)) throw new Error('Invalid locale.');
    const context = text(data.context, 500, true); const image = data.image_base64;
    if (typeof image !== 'string' || image.length < 8 || image.length > Math.ceil(MAX_PHOTO_BYTES / 3) * 4 || image.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) throw new Error('Invalid image.');
    const decoded = atob(image);
    if (decoded.length > MAX_PHOTO_BYTES || decoded.length < 8 || btoa(decoded) !== image || decoded.charCodeAt(0) !== 255 || decoded.charCodeAt(1) !== 216 || decoded.charCodeAt(2) !== 255 || decoded.charCodeAt(decoded.length - 2) !== 255 || decoded.charCodeAt(decoded.length - 1) !== 217) throw new Error('Invalid JPEG.');
    return { request_id: data.request_id, image_base64: image, mime_type: 'image/jpeg', locale: locale.replaceAll('_','-'), context, consent: true };
  } catch { throw new FoodPhotoError('INVALID_PHOTO_REQUEST', 400, 'Choose a JPEG up to 2 MB, check the details and allow this analysis.'); }
}
export function sumPhotoNutrients(result: FoodPhotoResult) {
  if (result.status !== 'estimated') return null;
  const sum = result.items.reduce((total,item) => ({ kcal:total.kcal+item.kcal,protein_g:total.protein_g+item.protein_g,carbs_g:total.carbs_g+item.carbs_g,fat_g:total.fat_g+item.fat_g }), {kcal:0,protein_g:0,carbs_g:0,fat_g:0});
  return { kcal:Math.round(sum.kcal*10)/10,protein_g:Math.round(sum.protein_g*10)/10,carbs_g:Math.round(sum.carbs_g*10)/10,fat_g:Math.round(sum.fat_g*10)/10 };
}
export function parseFoodPhotoResult(value: unknown): FoodPhotoResult {
  try {
    const data = object(value); keys(data,['status','meal_name','items','kcal_low','kcal_high','notes']);
    if (typeof data.status !== 'string' || !['estimated','not_food','uncertain'].includes(data.status) || !Array.isArray(data.items) || data.items.length > 12 || !Array.isArray(data.notes) || !data.notes.length || data.notes.length > 6) throw new Error('Invalid estimate.');
    const status = data.status as FoodPhotoResult['status'];
    const items = data.items.map(raw => { const item = object(raw); keys(item,['name','portion','kcal','protein_g','carbs_g','fat_g']); return {name:text(item.name,80),portion:text(item.portion,160),kcal:number(item.kcal,10000),protein_g:number(item.protein_g,1000),carbs_g:number(item.carbs_g,1000),fat_g:number(item.fat_g,1000)}; });
    const result: FoodPhotoResult = { status, meal_name:text(data.meal_name,160,status!=='estimated'),items,kcal_low:number(data.kcal_low,20000),kcal_high:number(data.kcal_high,20000),notes:data.notes.map(note=>text(note,300)) };
    if (status !== 'estimated') { if (items.length || result.kcal_low !== 0 || result.kcal_high !== 0) throw new Error('Uncertain food has no numeric suggestion.'); return result; }
    const sum = sumPhotoNutrients(result)!;
    if (!items.length || result.kcal_low >= result.kcal_high || sum.kcal < result.kcal_low || sum.kcal > result.kcal_high || sum.kcal > 20000 || sum.protein_g > 2000 || sum.carbs_g > 2000 || sum.fat_g > 2000) throw new Error('Invalid totals.');
    return result;
  } catch { throw new FoodPhotoError('INVALID_PHOTO_RESULT', 502, 'A reliable estimate could not be prepared. Add this meal manually or try a clearer photo.'); }
}
