import type { NutritionFacts, Nutrients } from '../../../../shared/nutrition.ts';
import type { FoodDetailResult } from '../../../../shared/food-catalog.ts';
import { normalizeFoodBarcode } from '../../../../shared/food-catalog.ts';

export class FoodLookupError extends Error {
  constructor(public code: string, public status: number, message: string) { super(message); }
}
const object = (value: unknown): Record<string, unknown> | null => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown, max = 180) => typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;
const num = (value: unknown, max: number) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? value : null;
const noResult = (warning: string): FoodDetailResult => ({ food: null, servings: [], provenance: null, warnings: [warning] });
const fieldMap: Record<keyof Nutrients, [string, number]> = {
  kcal: ['energy-kcal', 1], fatG: ['fat', 1], saturatedFatG: ['saturated-fat', 1], transFatG: ['trans-fat', 1],
  carbsG: ['carbohydrates', 1], fibreG: ['fiber', 1], sugarsG: ['sugars', 1], proteinG: ['proteins', 1],
  cholesterolMg: ['cholesterol', 1000], sodiumMg: ['sodium', 1000], potassiumMg: ['potassium', 1000], calciumMg: ['calcium', 1000], ironMg: ['iron', 1000],
};

/** OFF's normalized _100g/_serving weights are grams, even when *_unit is mg.
 * Source: official Product-Nutrition schema. Never parse *_value as normalized.
 */
function nutrientValues(data: Record<string, unknown>, suffix: '_100g' | '_serving'): Nutrients {
  return Object.fromEntries(Object.entries(fieldMap).map(([key, [name, multiplier]]) => {
    const value = num(data[name + suffix], key === 'kcal' ? 10000 : 1000);
    return [key, value === null ? null : Math.round(value * multiplier * 1e8) / 1e8];
  })) as Nutrients;
}
function explicitUnit(product: Record<string, unknown>): 'g' | 'ml' | null {
  const servingUnit = product.serving_quantity_unit;
  const servingSize = text(product.serving_size, 300);
  // One explicit metric measure in the printed serving description is usable.
  // Conflicting mass/volume measures are not density conversions.
  if (servingSize) {
    const matches = [...servingSize.matchAll(/\b\d+(?:[.,]\d+)?\s*(g|ml)\b/gi)].map(match => match[1].toLowerCase());
    if (matches.length > 0) {
      if (!matches.every(unit => unit === matches[0])) return null;
      if ((servingUnit === 'g' || servingUnit === 'ml') && servingUnit !== matches[0]) return null;
      return matches[0] as 'g' | 'ml';
    }
  }
  if (servingUnit === 'g' || servingUnit === 'ml') return servingUnit;
  const packageUnit = product.product_quantity_unit;
  return packageUnit === 'g' || packageUnit === 'ml' ? packageUnit : null;
}
export function normalizeOffProduct(payload: unknown, requestedBarcode: string, retrievedAt: string): FoodDetailResult {
  const root = object(payload), product = object(root?.product);
  if (!product) return noResult('No product was found for that barcode. You can enter its label manually.');
  let code: string;
  try { code = normalizeFoodBarcode(product.code); } catch { throw new FoodLookupError('INVALID_PRODUCT_RESPONSE', 502, 'The product lookup returned an invalid barcode.'); }
  if (code !== normalizeFoodBarcode(requestedBarcode)) throw new FoodLookupError('PRODUCT_MISMATCH', 502, 'The returned product did not match the scanned barcode.');
  const name = text(product.product_name) ?? text(product.product_name_en) ?? text(product.product_name_fr);
  if (!name) return noResult('The barcode exists, but its product name is missing. Enter the label manually.');
  const nutriments = object(product.nutriments);
  if (!nutriments || product.no_nutrition_data === 'on') return noResult(`${name}: nutrition facts are not available. Enter the label manually.`);
  const unit = explicitUnit(product);
  let serving: NutritionFacts['serving'], nutrients: Nutrients;
  if (unit) {
    serving = { amount: 100, unit, household: null };
    nutrients = nutrientValues(nutriments, '_100g');
  } else if (text(product.serving_size, 200)) {
    serving = { amount: 1, unit: 'serving', household: text(product.serving_size, 200) };
    nutrients = nutrientValues(nutriments, '_serving');
  } else {
    return noResult(`${name}: the database does not establish whether the nutrition basis is grams or millilitres. Check the package and enter its label manually.`);
  }
  if (Object.values(nutrients).every(value => value === null)) return noResult(`${name}: usable nutrient amounts are missing. Enter the label manually.`);
  const communityWarning = 'Open Food Facts community data. Confirm the product, serving and values against your package; this is not a verified Canadian label.';
  const canadian = Array.isArray(product.countries_tags) && product.countries_tags.includes('en:canada');
  const marketWarning = canadian ? 'Community entries list Canada as a market; this does not verify Canadian packaging or formulation.' : 'Canadian-market packaging has not been confirmed for this product.';
  const unknownWeight = 'Serving weight is unknown; use only multiples of the printed serving.';
  const warnings = [communityWarning, marketWarning, ...(serving.unit === 'serving' ? [unknownWeight] : [])];
  const updated = num(product.last_modified_t, 4102444800);
  return {
    food: { schemaVersion: 1, foodId: `off:${code}`, name, brand: text(product.brands, 160), barcode: code,
      serving, state: 'as_sold', nutrients,
      source: { kind: 'open_food_facts', reference: `https://world.openfoodfacts.org/product/${code}`, retrievedAt },
      notes: `${warnings.join(' ')} Data: Open Food Facts, Open Database License (ODbL).`,
    },
    servings: [], provenance: { attribution: 'Open Food Facts contributors — Open Database License (ODbL).',
      licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/', publishedOn: null,
      updatedOn: updated === null ? null : new Date(updated * 1000).toISOString(), canadianMarketEvidence: canadian ? 'community_listed' : 'not_confirmed' }, warnings,
  };
}

export async function readSmallJson(response: Response | Request, maxBytes = 300000, signal?: AbortSignal): Promise<unknown> {
  if (!response.body || Number(response.headers.get('content-length')) > maxBytes) throw new FoodLookupError('RESPONSE_TOO_LARGE', 413, 'The food lookup data is too large.');
  const reader = response.body.getReader(); const decoder = new TextDecoder(); let bytes = 0, body = '';
  const onAbort = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    while (true) {
      if (signal?.aborted) throw new FoodLookupError('LOOKUP_TIMEOUT', 504, 'Food lookup timed out. Try again.');
      const part = await reader.read();
      if (signal?.aborted) throw new FoodLookupError('LOOKUP_TIMEOUT', 504, 'Food lookup timed out. Try again.');
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > maxBytes) { await reader.cancel(); throw new FoodLookupError('RESPONSE_TOO_LARGE', 413, 'The food lookup data is too large.'); }
      body += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch (error) {
    if (error instanceof FoodLookupError) throw error;
    throw new FoodLookupError('INVALID_LOOKUP_JSON', 400, 'Food lookup expected valid JSON.');
  } finally { signal?.removeEventListener('abort', onAbort); reader.releaseLock(); }
}
export async function lookupBarcode(barcode: string, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<FoodDetailResult> {
  const code = normalizeFoodBarcode(barcode);
  // Pin the documented normalized-nutriments schema. 3.5+ changes that structure;
  // a future upgrade must be validated before changing this compatibility version.
  const url = new URL(`https://world.openfoodfacts.org/api/v3.4/product/${code}.json`);
  url.searchParams.set('fields', 'code,product_name,product_name_en,product_name_fr,brands,serving_size,serving_quantity_unit,product_quantity_unit,nutriments,no_nutrition_data,countries_tags,last_modified_t');
  let response: Response;
  const deadline = signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000);
  try {
    response = await fetcher(url, { method: 'GET', headers: { 'User-Agent': 'Form/0.1 (+https://github.com/Eddie-H-Lin/INF2573H-Vibe5)', Accept: 'application/json' }, signal: deadline, redirect: 'error' });
  } catch { throw new FoodLookupError('BARCODE_UNAVAILABLE', 503, 'Barcode lookup is unavailable. Try again or enter the label manually.'); }
  if (response.status === 404) return noResult('No product was found for that barcode. You can enter its label manually.');
  if (response.status === 429) throw new FoodLookupError('BARCODE_RATE_LIMIT', 429, 'Barcode lookup is busy. Wait a minute or enter the label manually.');
  if (!response.ok) throw new FoodLookupError('BARCODE_UNAVAILABLE', 503, 'Barcode lookup is unavailable. Try again or enter the label manually.');
  return normalizeOffProduct(await readSmallJson(response, 300000, deadline), code, new Date().toISOString());
}
