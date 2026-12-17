// Which Paper / Play picture a food gets. Those themes have a small set of drawings (see
// scripts/theme-art/build.mjs), so foods share them by kind: any leafy green gets the spinach leaves.
import { matchEnd } from '@/lib/foodMatch';
import type { FoodCategory } from '@/types/fridge';

export type ThemeArtKey =
  | 'cheese' | 'carton' | 'banana' | 'orange' | 'tub' | 'spinach' | 'chicken'
  | 'apple' | 'egg' | 'bread' | 'bowl' | 'jar' | 'bottle';

const KEYWORDS: { key: ThemeArtKey; words: string[] }[] = [
  { key: 'tub', words: ['cottage', 'cottage cheese', 'yogurt', 'yoghurt', 'skyr', 'hummus', 'cream cheese', 'sour cream', 'ricotta', 'tub'] },
  { key: 'bowl', words: ['leftover*', 'soup', 'stew', 'curry', 'pasta', 'rice', 'noodle', 'chili', 'salad', 'meal prep', 'dumpling'] },
  { key: 'orange', words: ['orange', 'orange juice', 'clementine', 'mandarin', 'tangerine', 'oj', 'grapefruit', 'lemon', 'lime'] },
  { key: 'banana', words: ['banana', 'plantain'] },
  { key: 'spinach', words: ['spinach', 'lettuce', 'kale', 'greens', 'arugula', 'rocket', 'herb', 'basil', 'cabbage', 'chard', 'broccoli', 'celery', 'cucumber', 'asparagus', 'green bean', 'pea'] },
  { key: 'carton', words: ['milk', 'half & half', 'half and half', 'cream', 'buttermilk', 'kefir', 'eggnog'] },
  { key: 'cheese', words: ['cheese', 'cheddar', 'mozzarella', 'parmesan', 'brie', 'feta', 'gouda', 'halloumi', 'butter'] },
  { key: 'egg', words: ['egg'] },
  { key: 'bread', words: ['bread', 'bagel', 'loaf', 'sourdough', 'bun', 'roll', 'tortilla', 'wrap', 'croissant', 'muffin', 'baguette', 'pita', 'cake', 'pie'] },
  { key: 'jar', words: ['ketchup', 'mustard', 'mayo*', 'sauce', 'jam', 'honey', 'dressing', 'salsa', 'pickle', 'pesto', 'jar', 'syrup', 'peanut butter', 'olive'] },
  { key: 'bottle', words: ['juice', 'beer', 'soda', 'wine', 'kombucha', 'water', 'coffee', 'tea', 'lemonade', 'drink', 'smoothie'] },
  { key: 'chicken', words: ['chicken', 'turkey', 'drumstick', 'beef', 'pork', 'bacon', 'ham', 'sausage', 'steak', 'mince', 'lamb', 'fish', 'salmon', 'tuna', 'shrimp', 'meatball', 'tofu'] },
  { key: 'apple', words: ['apple', 'pear', 'peach', 'plum', 'tomato', 'berry', 'berries', 'grape', 'cherry', 'mango', 'avocado', 'pepper', 'carrot', 'onion', 'potato', 'mushroom', 'kiwi', 'melon'] },
];

const BY_CATEGORY: Record<FoodCategory, ThemeArtKey> = {
  dairy: 'carton',
  cheese: 'cheese',
  produce: 'apple',
  meat: 'chicken',
  bread: 'bread',
  egg: 'egg',
  beverage: 'bottle',
  condiment: 'jar',
  leftovers: 'bowl',
  other: 'jar',
};

// The main noun usually comes last ("orange juice" is juice, "chicken soup" is soup), so the match
// that ends latest wins; ties go to the longer keyword.
export function themeArtKey(category: FoodCategory, name?: string): ThemeArtKey {
  if (name) {
    const lower = name.toLowerCase();
    let best: { end: number; length: number; key: ThemeArtKey } | null = null;
    for (const { key, words } of KEYWORDS) {
      for (const word of words) {
        const end = matchEnd(lower, word);
        if (end < 0) continue;
        const length = word.replace('*', '').length;
        if (!best || end > best.end || (end === best.end && length > best.length)) best = { end, length, key };
      }
    }
    if (best) return best.key;
  }
  return BY_CATEGORY[category] ?? 'jar';
}
