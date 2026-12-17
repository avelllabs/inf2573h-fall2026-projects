import { FoodCategory } from '@/types/fridge';

// Small on-device catalogue derived from the app's quick foods, demo inventory,
// onboarding foods and named food illustrations. Exact aliases only: "apple juice"
// must not become Produce just because an apple illustration exists.
export const QUICK_FOODS: { name: string; category: FoodCategory }[] = [
  { name: 'Milk', category: 'dairy' },
  { name: 'Eggs', category: 'egg' },
  { name: 'Spinach', category: 'produce' },
  { name: 'Chicken', category: 'meat' },
  { name: 'Bread', category: 'bread' },
  { name: 'Berries', category: 'produce' },
  { name: 'Cheese', category: 'cheese' },
  { name: 'Leftovers', category: 'leftovers' },
];

const ALIASES: Partial<Record<FoodCategory, string[]>> = {
  produce: [
    'apple',
    'apples',
    'banana',
    'bananas',
    'grape',
    'grapes',
    'carrot',
    'carrots',
    'tomato',
    'tomatoes',
    'avocado',
    'avocados',
    'spinach',
    'berries',
    'raspberries',
    'strawberries',
    'blueberries',
  ],
  dairy: [
    'milk',
    'whole milk',
    'cream',
    'half and half',
    'half half',
    'yogurt',
    'yoghurt',
    'greek yogurt',
    'butter',
    'cottage cheese',
  ],
  cheese: ['cheese', 'cheddar', 'block cheddar', 'mozzarella'],
  egg: ['egg', 'eggs'],
  meat: [
    'chicken',
    'chicken breast',
    'raw chicken',
    'rotisserie chicken',
    'beef',
    'ground beef',
    'bacon',
  ],
  bread: ['bread', 'sourdough', 'bagel', 'bagels'],
  beverage: ['orange juice'],
  condiment: ['ketchup'],
  leftovers: ['leftover', 'leftovers', 'leftover soup', 'leftover pasta'],
};

export function suggestCategory(name: string): FoodCategory {
  const normalized = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return (
    (Object.entries(ALIASES) as [FoodCategory, string[]][]).find(
      ([, aliases]) => aliases.includes(normalized),
    )?.[0] ?? 'other'
  );
}
