import type { FoodLookupRequest } from '../../../../shared/food-catalog.ts';
import { normalizeFoodBarcode } from '../../../../shared/food-catalog.ts';
import { FoodLookupError } from './off.ts';

export function parseFoodLookupRequest(input: unknown): FoodLookupRequest {
  const fail = (message: string): never => { throw new FoodLookupError('INVALID_FOOD_LOOKUP', 400, message); };
  if (!input || typeof input !== 'object' || Array.isArray(input)) return fail('Send a food lookup request.');
  const value = input as Record<string, unknown>;
  if (value.locale !== undefined && (typeof value.locale !== 'string' || !/^(?:en(?:-CA)?|fr(?:-CA)?|zh(?:-CN)?)$/.test(value.locale))) return fail('Choose a supported language.');
  const locale = value.locale as string | undefined;
  const valueKey = value.action === 'search' ? 'query' : value.action === 'detail' ? 'id' : value.action === 'barcode' ? 'barcode' : null;
  if (!valueKey || Object.keys(value).some(key => !['action', 'locale', valueKey].includes(key))) return fail('Choose search, detail or barcode.');
  if (value.action === 'search') {
    if (typeof value.query !== 'string' || value.query.trim().length < 3 || value.query.length > 80 || value.query.trim().split(/\s+/).length > 8 || /[\u0000-\u001f]/.test(value.query)) return fail('Search needs 3–80 characters and at most 8 words.');
    return { action: 'search', query: value.query.trim(), ...(locale ? { locale } : {}) };
  }
  if (value.action === 'detail') {
    if (typeof value.id !== 'string' || !/^(?:cnf:2026:\d{1,8}|chain:[a-z0-9-]{1,100})$/.test(value.id)) return fail('Choose a food from search results.');
    return { action: 'detail', id: value.id, ...(locale ? { locale } : {}) };
  }
  try { return { action: 'barcode', barcode: normalizeFoodBarcode(value.barcode), ...(locale ? { locale } : {}) }; }
  catch (error) { return fail(error instanceof Error ? error.message : 'Check the barcode.'); }
}
