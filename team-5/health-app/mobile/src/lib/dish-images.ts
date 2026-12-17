import inspiration from '../data/meal-inspiration.json';

export type DishImageEntry = {
  id: string;
  titleEn: string;
  titleZh: string;
  cuisineTags: readonly string[];
};

/** The reviewed mobile inspiration concepts, not the bulk candidate or nutrition catalogues. */
export const dishImageCatalog: readonly DishImageEntry[] = inspiration.items.map(({ id, titleEn, titleZh, cuisineTags }) => ({ id, titleEn, titleZh, cuisineTags }));

const normalizeName = (name: string) => name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
const exactNames = new Map(dishImageCatalog.flatMap(dish => [
  [normalizeName(dish.titleEn), dish.id],
  [normalizeName(dish.titleZh), dish.id],
] as [string, string][]));

/** Deliberately no substring, ingredient, cuisine, or generic base-dish matching. */
export function getDishImageId(name: string): string | null {
  return exactNames.get(normalizeName(name)) ?? null;
}
