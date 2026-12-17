// Sponsored recipes: the ads-in-recipes business model. A Toronto grocery store sponsors a recipe and
// features one product you can pick up there. A card only shows when its recipe uses at least 2 foods
// already in the fridge, so every ad targets what the household has, and a store the person picked in
// onboarding (Settings > Grocery stores) comes first.
//
// Demo content: these stores are not real sponsors. The recipes and products are our own examples,
// with no prices or store-brand product names. Logos are the team's files in assets/sponsorLogos.ts.
import type { SponsorLogoId } from '@/assets/sponsorLogos';
import type { QuestDef, QuestMatch } from '@/lib/gamification';
import type { FoodCategory } from '@/types/fridge';

// 'creator' (a creator's recipe made with a brand) is switched off for now; see SPONSORED_KINDS.
export type SponsorKind = 'store' | 'creator';

export interface Sponsor {
  kind: SponsorKind;
  brand: string;
  // Lowercase words that identify this sponsor among the stores someone picked, e.g. 'no frills'.
  storeKeywords?: string[];
  // Without a logo, the store name is shown in text.
  logo?: SponsorLogoId;
  creator?: { name: string; handle: string; platform: string; quote: string };
  // `art` picks the food picture by a plain food name.
  product: { name: string; category: FoodCategory; pitch: string; art?: string };
}

export interface SponsoredQuestDef extends QuestDef {
  sponsor: Sponsor;
}

// Card styles shown on the Recipes tab, one card per style. Add 'creator' to bring back creator recipes.
export const SPONSORED_KINDS: SponsorKind[] = ['store'];

export const SPONSORED_QUESTS: SponsoredQuestDef[] = [
  {
    id: 'sp-nofrills-shakshuka',
    title: 'SPINACH SHAKSHUKA',
    minutes: 20,
    difficulty: 'easy',
    tone: '',
    needs: [
      { label: 'Eggs', categories: ['egg'], keywords: ['egg'] },
      { label: 'Tomatoes', keywords: ['tomato'] },
      { label: 'Leafy greens', keywords: ['spinach', 'kale', 'greens', 'arugula', 'chard'] },
    ],
    pantry: ['olive oil', 'garlic', 'cumin', 'salt'],
    steps: [
      'Soften garlic in olive oil with a pinch of cumin, 2 min',
      'Add chopped tomatoes and simmer into a sauce, 8 min',
      'Stir in the greens, make wells and crack in the eggs',
      'Cover until the whites set, 6 min, then crumble the feta over the top',
    ],
    sponsor: {
      kind: 'store',
      brand: 'No Frills',
      storeKeywords: ['no frills', 'nofrills'],
      logo: 'nofrills',
      product: { name: 'Crumbled feta', category: 'cheese', art: 'Cheese', pitch: 'Crumble it over the top to finish' },
    },
  },
  {
    id: 'sp-loblaws-grilled-cheese',
    title: 'GARLIC GRILLED CHEESE',
    minutes: 10,
    difficulty: 'easy',
    tone: '',
    needs: [
      { label: 'Bread', categories: ['bread'] },
      { label: 'Cheese', categories: ['cheese'] },
      { label: 'Tomato or greens', keywords: ['tomato', 'spinach', 'arugula', 'kale'] },
    ],
    pantry: ['salt', 'pepper'],
    steps: [
      'Spread the garlic butter on the outside of two slices',
      'Fill with cheese and any tomato or greens',
      'Toast in a pan over medium heat, 3 min a side',
      'Rest a minute, then cut in half',
    ],
    sponsor: {
      kind: 'store',
      brand: 'Loblaws',
      storeKeywords: ['loblaws'],
      logo: 'loblaws',
      product: { name: 'Garlic butter', category: 'dairy', art: 'Butter', pitch: 'Spread it outside for a golden crust' },
    },
  },
  {
    id: 'sp-tt-fried-rice',
    title: 'FRIDGE FRIED RICE',
    minutes: 15,
    difficulty: 'easy',
    tone: '',
    needs: [
      { label: 'Eggs', categories: ['egg'], keywords: ['egg'] },
      { label: 'Vegetables', categories: ['produce'] },
      { label: 'Leftovers or meat', categories: ['leftovers', 'meat'] },
    ],
    pantry: ['cooked rice', 'soy sauce', 'oil'],
    steps: [
      'Fry the chopped vegetables and leftovers in a hot pan, 4 min',
      'Push to one side and scramble the eggs',
      'Add the rice and soy sauce, fry until hot all through, 5 min',
      'Spoon the chili crisp over the top',
    ],
    sponsor: {
      kind: 'store',
      brand: 'T&T Supermarket',
      storeKeywords: ['t&t', 't & t'],
      logo: 'tt',
      product: { name: 'Chili crisp', category: 'condiment', pitch: 'A spoonful on top before serving' },
    },
  },
  {
    id: 'sp-farmboy-banana-pancakes',
    title: 'BANANA PANCAKES',
    minutes: 15,
    difficulty: 'easy',
    tone: '',
    needs: [
      { label: 'Ripe bananas', keywords: ['banana'] },
      { label: 'Eggs', categories: ['egg'], keywords: ['egg'] },
      { label: 'Milk', keywords: ['milk'] },
    ],
    pantry: ['flour', 'baking powder', 'oil'],
    steps: [
      'Mash the bananas and whisk in the eggs and a splash of milk',
      'Stir in a cup of flour and a teaspoon of baking powder',
      'Cook small pancakes in an oiled pan, 2 min a side',
      'Stack them up and pour the maple syrup over',
    ],
    sponsor: {
      kind: 'store',
      brand: 'Farm Boy',
      storeKeywords: ['farm boy', 'farmboy'],
      product: { name: 'Maple syrup', category: 'condiment', pitch: 'Pour it over while they are warm' },
    },
  },
  {
    // Switched off with the 'creator' style. The creator is made up.
    id: 'sp-creator-fried-rice',
    title: 'FRIDGE FRIED RICE',
    minutes: 15,
    difficulty: 'easy',
    tone: '',
    needs: [
      { label: 'Eggs', categories: ['egg'], keywords: ['egg'] },
      { label: 'Vegetables', categories: ['produce'] },
      { label: 'Leftovers or meat', categories: ['leftovers', 'meat'] },
    ],
    pantry: ['cooked rice', 'soy sauce', 'oil'],
    steps: [
      'Fry the chopped vegetables and leftovers in a hot pan, 4 min',
      'Push to one side and scramble the eggs',
      'Add the rice and soy sauce, fry until hot all through, 5 min',
      'Spoon the chili crisp over the top',
    ],
    sponsor: {
      kind: 'creator',
      brand: 'T&T Supermarket',
      creator: { name: 'Nina Okafor', handle: '@nowastenina', platform: 'YouTube', quote: 'My go-to for the last bits in the fridge.' },
      product: { name: 'Chili crisp', category: 'condiment', pitch: 'A spoonful on top before serving' },
    },
  },
];

export function isSponsoredId(id: string): boolean {
  return id.startsWith('sp-');
}

export function sponsorFor(id: string): Sponsor | undefined {
  return SPONSORED_QUESTS.find((q) => q.id === id)?.sponsor;
}

// Whether a sponsor is one of the grocery stores this person picked (store names as Maps lists them).
export function isMyStore(sponsor: Sponsor, myStores: string[]): boolean {
  const names = myStores.map((name) => name.toLowerCase());
  return !!sponsor.storeKeywords?.some((keyword) => names.some((name) => name.includes(keyword)));
}

export interface SponsoredMatch {
  match: QuestMatch;
  sponsor: Sponsor;
  myStore: boolean;
}

// One card per style, in the order of `kinds`. `matches` come from matchQuests(items, SPONSORED_QUESTS):
// already limited to recipes with 2+ fridge foods and sorted by how much food they save. A recipe from
// one of the person's own stores wins; otherwise the one that saves the most food.
export function pickSponsored(matches: QuestMatch[], myStores: string[] = [], kinds: SponsorKind[] = SPONSORED_KINDS): SponsoredMatch[] {
  const picked: SponsoredMatch[] = [];
  for (const kind of kinds) {
    const ofKind = matches.filter((m) => sponsorFor(m.quest.id)?.kind === kind);
    const match = ofKind.find((m) => isMyStore(sponsorFor(m.quest.id)!, myStores)) ?? ofKind[0];
    if (match) {
      const sponsor = sponsorFor(match.quest.id)!;
      picked.push({ match, sponsor, myStore: isMyStore(sponsor, myStores) });
    }
  }
  return picked;
}

// An impression counts once per card per app session, however often the Recipes tab is opened.
const shown = new Set<string>();
export function firstImpression(id: string): boolean {
  if (shown.has(id)) return false;
  shown.add(id);
  return true;
}

export function sponsorProps(m: SponsoredMatch) {
  return { recipe_id: m.match.quest.id, kind: m.sponsor.kind, brand: m.sponsor.brand, my_store: m.myStore, items: m.match.items.length };
}
