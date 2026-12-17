import identities from '../../../data/meals/recipe-identities.json';
import atlas from '../../assets/forme/meal-atlas-provenance.json';

const normalize = (name: string) => name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
const names = new Map(identities.items.map(item => [normalize(item.name), item.id]));
const cells = new Map(atlas.images.map(item => [item.id, {atlas: item.atlas, row: item.row, column: item.column}]));
const ids = new Set(identities.items.map(item => item.id));
export const legacyMealImageIds = new Set(identities.items.slice(0, 19).map(item => item.id));
/** Exact canonical identity only. A photograph never grants nutrient or allergy facts. */
export function mealImageId(name: string) { return names.get(normalize(name)) ?? null; }
/** The persisted marker selects appearance only; recipe nutrition separately verifies full content. */
export function recipeImageId(recipe?: {notes: string} | null) {
  const prefix = `Forme library: ${identities.catalogVersion}/`;
  const lines = recipe?.notes.split('\n').map(line => line.trim()).filter(line => line.startsWith(prefix)) ?? [];
  if (lines.length !== 1 || !lines[0].endsWith('.')) return null;
  const id = lines[0].slice(prefix.length, -1);
  return ids.has(id) ? id : null;
}
export function mealImageCell(id: string) { return cells.get(id) ?? null; }
/** Square source cells are clipped in the view; original image bytes stay untouched. */
export function mealAtlasFrame(width: number, height: number, row: number, column: number) {
  const side = Math.max(width, height);
  return {width: side * 4, height: side * 4, left: (width - side) / 2 - column * side, top: (height - side) / 2 - row * side};
}
