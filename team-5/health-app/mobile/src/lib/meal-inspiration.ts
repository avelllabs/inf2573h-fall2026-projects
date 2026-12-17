export type InspirationItem = {
  id: string;
  baseDishId: string;
  titleEn: string;
  titleZh: string;
  cuisineTags: string[];
  illustrationKind: 'bowl' | 'soup' | 'roast' | 'noodles';
  sourceUrl: string;
  reviewStatus: string;
};

const knownDiets = new Set(['no particular dietary preference', 'flexible / no preference', '灵活安排，无特别偏好', 'vegetarian', '素食', 'vegan', '纯植物饮食', 'pescatarian', '鱼素']);
const noAllergy = new Set(['no known food allergies', 'none known', '没有已知过敏']);
const cuisineAliases: Record<string, string> = {'western / simple meals': 'western', '中餐': 'chinese', '日式': 'japanese', '韩式': 'korean', '地中海': 'mediterranean', '南亚': 'south asian', '西式与简餐': 'western'};

/** Only editorial variants enter inspiration. Raw source candidates never become dietary advice. */
export function selectMealIdeas(items: InspirationItem[], cuisines: string, diet: string, allergies: string): InspirationItem[] {
  if (!noAllergy.has(allergies.trim().toLowerCase()) || !knownDiets.has(diet.trim().toLowerCase())) return [];
  const selected = [...new Set(cuisines.split('\n').map(value => {
    const normalized = value.trim().toLowerCase();
    return cuisineAliases[normalized] ?? normalized;
  }).filter(Boolean))];
  const reviewed = items.filter(item => item.reviewStatus === 'editorial_reviewed');
  const matches = selected.flatMap(cuisine => reviewed.filter(item => item.cuisineTags.includes(cuisine)).slice(0, 2));
  // With several cuisines, give each a turn before repeating one cuisine.
  const balanced = selected.length > 1
    ? [...selected.flatMap(cuisine => reviewed.find(item => item.cuisineTags.includes(cuisine)) ?? []), ...matches]
    : matches;
  const candidates = [...balanced, ...reviewed];
  const unique = new Map<string, InspirationItem>();
  for (const item of candidates) if (!unique.has(item.baseDishId)) unique.set(item.baseDishId, item);
  return [...unique.values()].slice(0, 2);
}

