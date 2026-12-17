import type { NutritionFacts } from './nutrition.ts';

export type FoodServing = { id: string; label: string; labelFr: string | null; grams: number };
export type FoodProvenance = {
  attribution: string;
  licenseUrl: string | null;
  publishedOn: string | null;
  updatedOn: string | null;
  canadianMarketEvidence: 'cnf_composition' | 'official_canadian_menu' | 'community_listed' | 'not_confirmed';
};
export type FoodLookupRequest =
  | { action: 'search'; query: string; locale?: string }
  | { action: 'detail'; id: string; locale?: string }
  | { action: 'barcode'; barcode: string; locale?: string };
export type FoodSearchResult = { foods: NutritionFacts[]; total: number; release: string };
export type FoodDetailResult = {
  food: NutritionFacts | null;
  servings: FoodServing[];
  provenance: FoodProvenance | null;
  warnings: string[];
};

/** Canonical GTIN identity. UPC-A/EAN leading-zero variants identify the same item.
 * UPC-E compression and variable-price store codes need separate interpretation and
 * are deliberately not guessed. Scanners should request EAN-8/13 and UPC-A only.
 */
export function normalizeFoodBarcode(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Enter the numbers printed below the barcode.');
  const code = value.trim().replace(/[ -]/g, '');
  if (!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(code) || /^0+$/.test(code)) {
    throw new Error('Use an EAN-8, UPC-A, EAN-13 or GTIN-14 food barcode.');
  }
  let sum = 0;
  for (let index = code.length - 2, position = 0; index >= 0; index--, position++) {
    sum += Number(code[index]) * (position % 2 === 0 ? 3 : 1);
  }
  if ((10 - sum % 10) % 10 !== Number(code.at(-1))) throw new Error('The barcode check digit does not match. Check the printed numbers.');
  const unpadded = code.replace(/^0+/, '');
  return unpadded.length <= 8 ? unpadded.padStart(8, '0') : unpadded.length <= 13 ? unpadded.padStart(13, '0') : code;
}
