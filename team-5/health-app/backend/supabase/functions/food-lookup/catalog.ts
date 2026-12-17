import type { NutritionFacts, Nutrients } from '../../../../shared/nutrition.ts';
import type { FoodDetailResult, FoodSearchResult, FoodServing } from '../../../../shared/food-catalog.ts';

type PackedFood = [number, string, string, string | null, string | null, string, (number | null)[], [number, number][]];
type PackedChain = [string, string, string, string, string, number | null, number | null, (number | null)[], string | null, string];
export type CatalogSnapshot = {
  schemaVersion: 1; nutrientKeys: (keyof Nutrients)[];
  source: { release_id: string; source_url: string; retrieved_at: string; published_on: string; attribution: string; license_url: string };
  measureLabels: Record<string, [string, string]>; foods: PackedFood[]; chains: PackedChain[];
  chainSources: Record<string, { chain_name: string; checked_on: string; data_url: string; published_as_of: string | null }>;
};
const empty: FoodDetailResult = { food: null, servings: [], provenance: null, warnings: [] };
const fold = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('en-CA');
function state(name: string): NutritionFacts['state'] {
  // A mixed label such as "raw or cooked" does not establish a single basis.
  const raw = /\braw\b/i.test(name), cooked = /\b(cooked|boiled|baked|roasted|grilled|fried|steamed|broiled|braised|stewed)\b/i.test(name);
  return raw && !cooked ? 'raw' : cooked && !raw ? 'cooked' : 'unspecified';
}
export function makeCatalog(snapshot: CatalogSnapshot) {
  if (snapshot.schemaVersion !== 1 || snapshot.foods.length !== 5993 || snapshot.chains.length !== 876 || snapshot.nutrientKeys.length !== 13) throw new Error('Unexpected catalog release');
  const foods = new Map(snapshot.foods.map(row => [`cnf:2026:${row[0]}`, row]));
  const chains = new Map(snapshot.chains.map(row => [`chain:${row[0]}`, row]));
  const searchRows = [
    ...snapshot.foods.map(row => ({ id: `cnf:2026:${row[0]}`, text: fold(row.slice(1, 5).filter(Boolean).join(' ')) })),
    ...snapshot.chains.map(row => ({ id: `chain:${row[0]}`, text: fold(`${snapshot.chainSources[row[2]].chain_name} ${row[1]} ${row[3]}`) })),
  ];
  const nutrients = (values: (number | null)[]) => Object.fromEntries(snapshot.nutrientKeys.map((key, index) => [key, values[index] ?? null])) as Nutrients;
  function detail(id: string, locale = 'en-CA'): FoodDetailResult {
    const row = foods.get(id);
    if (row) {
      const servings: FoodServing[] = row[7].map(([code, grams]) => ({ id: `cnf:${code}`, label: snapshot.measureLabels[code][0], labelFr: snapshot.measureLabels[code][1], grams }));
      return {
        food: { schemaVersion: 1, foodId: id, name: locale.startsWith('fr') ? row[2] : row[1], brand: null, barcode: null,
          serving: { amount: 100, unit: 'g', household: '100 g edible portion' }, state: state(row[1]), nutrients: nutrients(row[6]),
          source: { kind: 'cnf', reference: `${snapshot.source.source_url}#food-${row[0]}`, retrievedAt: snapshot.source.retrieved_at },
          notes: `CNF 2026 food composition. ${snapshot.source.attribution} Missing values are unknown; this is not a verified retail label.` },
        servings, provenance: { attribution: snapshot.source.attribution, licenseUrl: snapshot.source.license_url,
          publishedOn: snapshot.source.published_on, updatedOn: row[5], canadianMarketEvidence: 'cnf_composition' },
        warnings: [],
      };
    }
    const chain = chains.get(id);
    if (!chain) return { ...empty };
    const source = snapshot.chainSources[chain[2]];
    const unit = chain[5] !== null ? 'g' : chain[6] !== null ? 'ml' : 'serving';
    const warning = 'Nutrition is for the exact published size and configuration; availability and formulations can change.';
    const unknownWeight = 'Serving weight is not available. Use multiples of this named serving; grams and millilitres cannot be calculated.';
    return {
      food: { schemaVersion: 1, foodId: id, name: chain[1], brand: source.chain_name, barcode: null,
        serving: { amount: chain[5] ?? chain[6] ?? 1, unit, household: chain[4] }, state: 'prepared', nutrients: nutrients(chain[7]),
        source: { kind: 'canadian_chain', reference: source.data_url, retrievedAt: source.checked_on },
        notes: `${source.chain_name}, Canadian menu snapshot checked ${source.checked_on}. ${warning}${unit === 'serving' ? ` ${unknownWeight}` : ''}${chain[8] ? ` Published allergens: ${chain[8]}` : ' Allergen information not available.'}` },
      servings: [], provenance: { attribution: `${source.chain_name}: ${chain[9]}`, licenseUrl: null, publishedOn: source.published_as_of,
        updatedOn: source.checked_on, canadianMarketEvidence: 'official_canadian_menu' },
      warnings: unit === 'serving' ? [warning, unknownWeight] : [warning],
    };
  }
  function search(query: string, locale = 'en-CA'): FoodSearchResult {
    const tokens = fold(query.trim()).split(/\s+/).filter(Boolean);
    if (query.trim().length < 3 || query.length > 80 || tokens.length > 8) throw new Error('Search needs 3–80 characters and at most 8 words.');
    const matches = searchRows.filter(row => tokens.every(token => row.text.includes(token)));
    return { foods: matches.slice(0, 20).map(row => detail(row.id, locale).food!), total: matches.length, release: snapshot.source.release_id };
  }
  return { detail, search };
}
