import { FunctionsHttpError } from '@supabase/supabase-js';
import { parseFoodPhotoResult, photoUuidPattern, type FoodPhotoReceipt, type FoodPhotoRequest } from '../../../shared/food-photo';
import { AccountRequestError, accountRequest, assertRequestAccount } from './account-request';

export class PhotoAnalysisError extends Error {
  constructor(public code: string) { super(code); this.name = 'PhotoAnalysisError'; }
}
export function photoAnalysisErrorKind(error: unknown): 'limit' | 'auth' | 'unknown' {
  if (error instanceof AccountRequestError) return 'auth';
  if (!(error instanceof PhotoAnalysisError)) return 'unknown';
  if (/RATE|LIMIT|QUOTA/.test(error.code)) return 'limit';
  if (/AUTH|SESSION|SIGN_IN_REQUIRED/.test(error.code)) return 'auth';
  return 'unknown';
}
export async function analyzeFoodPhoto(request: FoodPhotoRequest, signal: AbortSignal): Promise<FoodPhotoReceipt> {
  if (signal.aborted) throw new PhotoAnalysisError('CANCELLED');
  const account = await accountRequest();
  if (signal.aborted) throw new PhotoAnalysisError('CANCELLED');
  const { data, error } = await account.db.functions.invoke('food-photo', { body: request, signal, timeout: 75000, headers: { Authorization: account.authorization } });
  if (signal.aborted) throw new PhotoAnalysisError('CANCELLED');
  await assertRequestAccount(account);
  if (error) {
    if (error instanceof FunctionsHttpError) {
      let detail: { error?: { code?: string } } | null = null;
      try { detail = await error.context.json(); } catch { /* Gateways may have no JSON body. */ }
      if (typeof detail?.error?.code === 'string' && /^[A-Z_]{1,80}$/.test(detail.error.code)) throw new PhotoAnalysisError(detail.error.code);
    }
    // Do not silently repeat an uncertain provider operation.
    throw new PhotoAnalysisError('CONNECTION_UNKNOWN');
  }
  if (!data || data.request_id !== request.request_id || !photoUuidPattern.test(data.request_id)) throw new PhotoAnalysisError('INVALID_PHOTO_RESULT');
  try { return { request_id: data.request_id, result: parseFoodPhotoResult(data.result) }; }
  catch { throw new PhotoAnalysisError('INVALID_PHOTO_RESULT'); }
}
export type ConfirmedPhotoMeal = {
  id: string; requestId: string; name: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number;
  kcalLow: number; kcalHigh: number; portionNote: string;
};
export async function logPhotoMeal(meal: ConfirmedPhotoMeal) {
  const account = await accountRequest();
  const { error } = await account.db.rpc('log_photo_meal', {
    p_id: meal.id, p_request_id: meal.requestId, p_name: meal.name.trim(), p_kcal: meal.kcal,
    p_protein_g: meal.protein_g, p_carbs_g: meal.carbs_g, p_fat_g: meal.fat_g,
    p_kcal_low: meal.kcalLow, p_kcal_high: meal.kcalHigh, p_portion_note: meal.portionNote, p_confirmed: true,
  }).setHeader('Authorization', account.authorization);
  await assertRequestAccount(account);
  if (error) throw new Error('Saving this confirmed photo estimate could not be verified. Keep this form open and retry Save record to avoid a duplicate.');
}
